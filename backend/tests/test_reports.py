from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_optional_operator
from app.db.session import engine, get_db
from app.main import app
from app.models.report import Report
from app.models.user import User
from app.services.auth import hash_password
from app.services.rate_limit import reset_rate_limiter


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
        username=f"op-rep-{uuid.uuid4().hex[:8]}",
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
    app.dependency_overrides[get_optional_operator] = lambda: op
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def test_create_and_list_report_preserves_original_text_and_times(
    client: TestClient,
) -> None:
    """Verify POST stores original description unchanged and GET returns it."""
    client_id = f"test-{uuid.uuid4()}"
    original_description = "  വെള്ളം കയറി! Family of 4 trapped on second floor  "
    captured_at = (datetime.now(timezone.utc) - timedelta(minutes=12)).isoformat()

    create_resp = client.post(
        "/api/v1/reports",
        json={
            "client_id": client_id,
            "description": original_description,
            "type": "trapped",
            "latitude": 8.5241,
            "longitude": 76.9366,
            "people_affected": 4,
            "life_danger": True,
            "captured_at": captured_at,
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["client_id"] == client_id
    assert created["description"] == original_description
    assert created["life_danger"] is True
    assert created["people_affected"] == 4
    assert created["received_at"] != created["captured_at"]

    list_resp = client.get("/api/v1/reports")
    assert list_resp.status_code == 200
    matching = [item for item in list_resp.json() if item["client_id"] == client_id]
    assert len(matching) == 1
    assert matching[0]["id"] == created["id"]
    assert matching[0]["description"] == original_description


def test_duplicate_client_id_saves_one_row(
    client: TestClient, db_session: Session
) -> None:
    """Verify sending the same client_id twice saves only one database row."""
    client_id = f"dup-{uuid.uuid4()}"
    payload = {
        "client_id": client_id,
        "description": "Water rising near Chalai market road",
        "type": "flood",
        "latitude": 8.4875,
        "longitude": 76.9525,
        "people_affected": 6,
        "life_danger": False,
        "captured_at": datetime.now(timezone.utc).isoformat(),
    }

    first = client.post("/api/v1/reports", json=payload)
    second = client.post(
        "/api/v1/reports",
        json={**payload, "description": "Modified text should not overwrite original"},
    )

    assert first.status_code == 201
    assert second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert second.json()["description"] == payload["description"]

    row_count = db_session.scalar(
        select(func.count(Report.id)).where(Report.client_id == client_id)
    )
    assert row_count == 1


def test_life_danger_reports_rank_above_non_life_danger(client: TestClient) -> None:
    """Verify life_danger=True reports appear ahead of newer non-life-danger reports."""
    life_client_id = f"life-{uuid.uuid4()}"
    normal_client_id = f"norm-{uuid.uuid4()}"

    r_life = client.post(
        "/api/v1/reports",
        json={
            "client_id": life_client_id,
            "description": "Elderly resident needs urgent evacuation",
            "type": "medical",
            "latitude": 8.51,
            "longitude": 76.94,
            "people_affected": 1,
            "life_danger": True,
        },
    )
    assert r_life.status_code == 201

    r_normal = client.post(
        "/api/v1/reports",
        json={
            "client_id": normal_client_id,
            "description": "Road blocked by fallen tree",
            "type": "infrastructure",
            "latitude": 8.52,
            "longitude": 76.95,
            "people_affected": 0,
            "life_danger": False,
        },
    )
    assert r_normal.status_code == 201

    items = client.get("/api/v1/reports").json()
    client_ids = [item["client_id"] for item in items]
    assert client_ids.index(life_client_id) < client_ids.index(normal_client_id)


def test_validation_rejects_invalid_coordinates_and_negative_people(
    client: TestClient,
) -> None:
    """Verify schema validation rejects invalid coordinates, negative counts, and blank fields."""
    bad_lat = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"bad-{uuid.uuid4()}",
            "description": "Test",
            "type": "flood",
            "latitude": 95.0,
            "longitude": 76.9,
            "people_affected": 1,
            "life_danger": False,
        },
    )
    assert bad_lat.status_code == 422

    bad_people = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"bad-{uuid.uuid4()}",
            "description": "Test",
            "type": "flood",
            "latitude": 8.5,
            "longitude": 76.9,
            "people_affected": -2,
            "life_danger": False,
        },
    )
    assert bad_people.status_code == 422

    blank_desc = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"bad-{uuid.uuid4()}",
            "description": "   ",
            "type": "flood",
            "latitude": 8.5,
            "longitude": 76.9,
        },
    )
    assert blank_desc.status_code == 422


def test_integrity_error_race_returns_existing_row(db_session: Session) -> None:
    """Verify concurrent IntegrityError during commit falls back to existing row."""
    client_id = f"race-{uuid.uuid4()}"
    existing_report = Report(
        client_id=client_id,
        description="Original concurrent report",
        type="trapped",
        latitude=8.5,
        longitude=76.9,
        people_affected=2,
        life_danger=True,
        captured_at=datetime.now(timezone.utc),
    )
    db_session.add(existing_report)
    db_session.commit()
    db_session.refresh(existing_report)

    class _RaceSession:
        def __init__(self, inner: Session) -> None:
            self._inner = inner
            self._select_calls = 0

        def scalar(self, stmt: object) -> Report | None:
            self._select_calls += 1
            if self._select_calls == 1:
                return None
            return self._inner.scalar(stmt)

        def add(self, obj: object) -> None:
            return None

        def commit(self) -> None:
            raise IntegrityError("INSERT INTO reports", {}, Exception("duplicate key"))

        def rollback(self) -> None:
            self._inner.rollback()

    race_session = _RaceSession(db_session)

    def _override() -> Generator[object, None, None]:
        yield race_session

    app.dependency_overrides[get_db] = _override
    try:
        with TestClient(app) as test_client:
            resp = test_client.post(
                "/api/v1/reports",
                json={
                    "client_id": client_id,
                    "description": "Duplicate concurrent payload",
                    "type": "trapped",
                    "latitude": 8.5,
                    "longitude": 76.9,
                    "people_affected": 2,
                    "life_danger": True,
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert resp.status_code == 200
    assert resp.json()["id"] == str(existing_report.id)
    assert resp.json()["description"] == "Original concurrent report"
