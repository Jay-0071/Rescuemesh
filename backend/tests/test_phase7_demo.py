from collections.abc import Generator
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import engine, get_db
from app.main import app
from app.models.report import Report
from app.models.resource import Resource
from app.models.user import User
from app.services.auth import hash_password
from app.services.demo_seed import DEMO_TEAMS, STARTER_CLIENT_IDS, seed_demo_data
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


def _make_demo_client(
    db_session: Session, settings: Settings
) -> Generator[TestClient, None, None]:
    reset_rate_limiter()

    def _override_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()


def test_public_views_hide_exact_locations_and_identities(
    db_session: Session,
) -> None:
    """Verify public endpoints coarsen coordinates and mask PII while operators see exact data."""
    settings = Settings(
        auth_secret_key="phase7-privacy-secret",
        llm_enabled=False,
        rate_limit_enabled=False,
    )
    op = User(
        username=f"op-p7-{uuid.uuid4().hex[:6]}",
        full_name="Phase 7 Operator",
        role="operator",
        password_hash=hash_password("op-secret"),
        is_active=True,
    )
    db_session.add(op)
    db_session.commit()

    cid = f"p7-priv-{uuid.uuid4()}"
    for client in _make_demo_client(db_session, settings):
        created = client.post(
            "/api/v1/reports",
            json={
                "client_id": cid,
                "description": "Name: Arun Nair, Phone: +91 9876543210, Email: arun@example.com trapped on 2nd floor",
                "type": "trapped",
                "latitude": 8.484812,
                "longitude": 76.949543,
                "people_affected": 3,
                "life_danger": True,
            },
        )
        assert created.status_code == 201
        created_data = created.json()

        # Public reports view hides client_id, exact coordinates, and phone/email/name.
        pub_reports = client.get("/api/v1/reports").json()
        pub_match = next(r for r in pub_reports if r["id"] == created_data["id"])
        assert pub_match["client_id"] == "redacted-public"
        assert pub_match["location_precision"] == "approximate_grid"
        assert pub_match["latitude"] == 8.48
        assert pub_match["longitude"] == 76.95
        assert "9876543210" not in pub_match["description"]
        assert "arun@example.com" not in pub_match["description"]
        assert "Arun Nair" not in pub_match["description"]

        # Public incident view coarsens centroid and masks nested reports.
        pub_inc = client.get(f"/api/v1/incidents/{created_data['incident_id']}").json()
        assert pub_inc["location_precision"] == "approximate_grid"
        assert pub_inc["centroid_latitude"] == 8.48
        assert pub_inc["centroid_longitude"] == 76.95
        assert pub_inc["reports"][0]["client_id"] == "redacted-public"

        # Unauthenticated manual-queue is blocked.
        assert client.get("/api/v1/reports/manual-queue").status_code == 401

        # Authenticated operator receives exact coordinates and unredacted original report.
        token = client.post(
            "/api/v1/auth/login",
            json={"username": op.username, "password": "op-secret"},
        ).json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        op_reports = client.get("/api/v1/reports", headers=headers).json()
        op_match = next(r for r in op_reports if r["id"] == created_data["id"])
        assert op_match["client_id"] == cid
        assert op_match["location_precision"] == "exact"
        assert op_match["latitude"] == 8.484812
        assert op_match["longitude"] == 76.949543
        assert "9876543210" in op_match["description"]


def test_rate_limits_and_spam_flagging_without_silent_deletion(
    db_session: Session,
) -> None:
    """Verify burst requests flag suspected spam for review without deleting, and overflow hits 429."""
    settings = Settings(
        auth_secret_key="phase7-rl-secret",
        llm_enabled=False,
        rate_limit_enabled=True,
        rate_limit_reports_per_minute=4,
        rate_limit_login_per_minute=2,
        spam_burst_threshold=3,
    )
    op = User(
        username=f"op-rl-{uuid.uuid4().hex[:6]}",
        full_name="Rate Limit Operator",
        role="operator",
        password_hash=hash_password("op-secret"),
        is_active=True,
    )
    db_session.add(op)
    db_session.commit()

    for client in _make_demo_client(db_session, settings):
        cids: list[str] = []
        for idx in range(4):
            cid = f"rl-{idx}-{uuid.uuid4()}"
            cids.append(cid)
            resp = client.post(
                "/api/v1/reports",
                json={
                    "client_id": cid,
                    "description": f"Synthetic flood report #{idx} near Chalai",
                    "type": "flood",
                    "latitude": 8.485,
                    "longitude": 76.950,
                    "people_affected": 1,
                    "life_danger": idx == 2,
                },
            )
            assert resp.status_code == 201
            if idx >= 2:
                # 3rd and 4th rapid reports are flagged for review, never silently deleted.
                assert resp.json()["review_status"] == "flagged_spam"
                assert resp.json()["spam_reason"] is not None

        # 5th report in the window triggers HTTP 429 rate limit.
        overflow = client.post(
            "/api/v1/reports",
            json={
                "client_id": f"rl-overflow-{uuid.uuid4()}",
                "description": "Overflow request",
                "type": "flood",
                "latitude": 8.485,
                "longitude": 76.950,
            },
        )
        assert overflow.status_code == 429
        assert "Retry-After" in overflow.headers

        # Login rate limit triggers 429 on 3rd attempt.
        assert (
            client.post(
                "/api/v1/auth/login",
                json={"username": op.username, "password": "op-secret"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/auth/login",
                json={"username": op.username, "password": "wrong"},
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/v1/auth/login",
                json={"username": op.username, "password": "op-secret"},
            ).status_code
            == 429
        )

        # Flagged reports remain persisted in DB and reviewable by operator.
        saved_count = db_session.scalar(
            select(func.count(Report.id)).where(Report.client_id.in_(cids))
        )
        assert saved_count == 4


def test_demo_seed_is_idempotent(db_session: Session) -> None:
    """Verify demo seed populates operator, 5 teams, and 8 starter reports idempotently."""
    settings = Settings(
        dev_operator_username=f"demo-op-{uuid.uuid4().hex[:6]}",
        dev_operator_password="demo-password",
    )
    first = seed_demo_data(db_session, settings, include_all_50=False)
    assert first["operators_created"] == 1

    second = seed_demo_data(db_session, settings, include_all_50=False)
    assert second == {"operators_created": 0, "teams_created": 0, "reports_created": 0}

    team_names = {team["name"] for team in DEMO_TEAMS}
    present_teams = db_session.scalar(
        select(func.count(Resource.id)).where(Resource.name.in_(team_names))
    )
    present_reports = db_session.scalar(
        select(func.count(Report.id)).where(Report.client_id.in_(STARTER_CLIENT_IDS))
    )
    assert present_teams == len(DEMO_TEAMS)
    assert present_reports == len(STARTER_CLIENT_IDS)
