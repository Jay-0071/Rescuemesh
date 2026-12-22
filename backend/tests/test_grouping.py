from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session

from app.api.deps import get_optional_operator, require_operator
from app.db.session import engine, get_db
from app.main import app
from app.models.user import User
from app.services.auth import hash_password
from app.services.rate_limit import reset_rate_limiter
from app.services.grouping import (
    ReportPoint,
    cluster_reports,
    compute_pairwise_metrics,
    evaluate_pair_tdt,
    evaluate_pair_tdt_embedding,
)


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Provide a PostgreSQL session wrapped in a rolled-back transaction."""
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient backed by the rolled-back DB session."""
    reset_rate_limiter()
    op = User(
        username=f"op-grp-{uuid.uuid4().hex[:8]}",
        full_name="Test Operator",
        role="operator",
        password_hash=hash_password("test-pass"),
        is_active=True,
    )
    db_session.add(op)
    db_session.commit()
    db_session.refresh(op)

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[require_operator] = lambda: op
    app.dependency_overrides[get_optional_operator] = lambda: op
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def test_auto_grouping_links_matching_reports_and_separates_distant_ones(
    client: TestClient,
) -> None:
    """Verify POST /reports groups nearby same-type reports and separates unrelated ones."""
    now = datetime.now(timezone.utc)
    r1 = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"grp-a-{uuid.uuid4()}",
            "description": "Family trapped on upper floor near Chalai lane",
            "type": "trapped",
            "latitude": 8.4848,
            "longitude": 76.9495,
            "people_affected": 4,
            "life_danger": True,
            "captured_at": now.isoformat(),
        },
    )
    r2 = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"grp-b-{uuid.uuid4()}",
            "description": "Four people stuck upstairs behind Chalai market",
            "type": "trapped",
            "latitude": 8.4851,
            "longitude": 76.9498,
            "people_affected": 4,
            "life_danger": True,
            "captured_at": (now + timedelta(minutes=5)).isoformat(),
        },
    )
    r3 = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"grp-c-{uuid.uuid4()}",
            "description": "Power pole leaning near Kowdiar feeder",
            "type": "infrastructure",
            "latitude": 8.5322,
            "longitude": 76.9605,
            "people_affected": 0,
            "life_danger": False,
            "captured_at": now.isoformat(),
        },
    )

    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r3.status_code == 201

    inc_a = r1.json()["incident_id"]
    inc_b = r2.json()["incident_id"]
    inc_c = r3.json()["incident_id"]
    assert inc_a is not None
    assert inc_a == inc_b
    assert inc_c != inc_a

    incidents = client.get("/api/v1/incidents").json()
    inc_ids = [inc["id"] for inc in incidents]
    assert inc_ids.index(inc_a) < inc_ids.index(inc_c)

    detail = client.get(f"/api/v1/incidents/{inc_a}").json()
    assert detail["tier"] == 1
    assert len(detail["reports"]) == 2
    assert len(detail["links"]) == 1
    assert detail["links"][0]["link_type"] == "duplicate"


def test_manual_merge_and_split_incident_endpoints(client: TestClient) -> None:
    """Verify operator merge combines incidents and split creates a separate incident."""
    now = datetime.now(timezone.utc)
    r1 = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"ms-1-{uuid.uuid4()}",
            "description": "Hostel roof flooding, 5 students waiting",
            "type": "trapped",
            "latitude": 8.5675,
            "longitude": 76.8732,
            "people_affected": 5,
            "life_danger": True,
            "captured_at": now.isoformat(),
        },
    ).json()
    r2 = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"ms-2-{uuid.uuid4()}",
            "description": "Water rising outside hostel near bypass canal",
            "type": "flood",
            "latitude": 8.5677,
            "longitude": 76.8734,
            "people_affected": 5,
            "life_danger": False,
            "captured_at": (now + timedelta(minutes=4)).isoformat(),
        },
    ).json()

    assert r1["incident_id"] != r2["incident_id"]

    merged = client.post(
        f"/api/v1/incidents/{r1['incident_id']}/merge",
        json={"source_incident_ids": [r2["incident_id"]], "reason": "Same hostel incident"},
    )
    assert merged.status_code == 200
    merged_data = merged.json()
    assert merged_data["tier"] == 1
    assert len(merged_data["reports"]) == 2
    assert any(link["link_type"] == "manual_merge" for link in merged_data["links"])

    active_ids = {inc["id"] for inc in client.get("/api/v1/incidents").json()}
    assert r1["incident_id"] in active_ids
    assert r2["incident_id"] not in active_ids

    bad_split = client.post(
        f"/api/v1/incidents/{r1['incident_id']}/split",
        json={"report_ids": [r1["id"], r2["id"]]},
    )
    assert bad_split.status_code == 400

    split_resp = client.post(
        f"/api/v1/incidents/{r1['incident_id']}/split",
        json={"report_ids": [r2["id"]], "reason": "Separate street waterlogging"},
    )
    assert split_resp.status_code == 200
    split_data = split_resp.json()
    assert len(split_data["original_incident"]["reports"]) == 1
    assert len(split_data["new_incident"]["reports"]) == 1
    assert split_data["new_incident"]["tier"] == 2
    assert any(
        link["link_type"] == "split_apart" for link in split_data["new_incident"]["links"]
    )


def test_pairwise_grouping_metrics_and_embedding_comparison_logic() -> None:
    """Verify pairwise grouping metrics calculation and embedding decision helper."""
    now = datetime.now(timezone.utc)
    points = [
        ReportPoint("r1", "trapped", 8.5000, 76.9500, now, "family trapped", True, 4, [1.0, 0.0]),
        ReportPoint(
            "r2",
            "flood",
            8.5002,
            76.9502,
            now + timedelta(minutes=5),
            "family stuck in flood",
            True,
            4,
            [0.95, 0.05],
        ),
        ReportPoint(
            "r3",
            "infrastructure",
            8.5015,
            76.9510,
            now + timedelta(minutes=6),
            "transformer sparking",
            False,
            0,
            [0.0, 1.0],
        ),
    ]
    truth = {"r1": "INC-A", "r2": "INC-A", "r3": "INC-B"}

    tdt_clusters, _ = cluster_reports(points, evaluate_pair_tdt)
    tdt_metrics = compute_pairwise_metrics(tdt_clusters, truth)
    assert tdt_metrics.wrong_merges == 0
    assert tdt_metrics.missed_merges == 1

    emb_clusters, _ = cluster_reports(points, evaluate_pair_tdt_embedding)
    emb_metrics = compute_pairwise_metrics(emb_clusters, truth)
    assert emb_metrics.precision == 1.0
    assert emb_metrics.recall == 1.0
    assert emb_metrics.wrong_merges == 0
