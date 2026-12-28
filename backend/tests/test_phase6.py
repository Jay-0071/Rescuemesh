from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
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
    """Provide a real un-bypassed TestClient with test auth secret and rolled-back DB."""
    reset_rate_limiter()
    test_settings = Settings(
        auth_secret_key="phase6-test-signing-secret",
        llm_enabled=False,
    )

    def _override_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: test_settings
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def _create_user(db_session: Session, *, username: str, role: str, password: str) -> User:
    user = User(
        username=username,
        full_name=f"Test {username}",
        role=role,
        password_hash=hash_password(password),
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def _login_headers(client: TestClient, username: str, password: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_operator_login_and_role_guards(
    client: TestClient, db_session: Session
) -> None:
    """Verify login, 401 unauthenticated blocking, 403 viewer guard, and open anonymous POST /reports."""
    _create_user(db_session, username="op_user", role="operator", password="op-password")
    _create_user(db_session, username="view_user", role="viewer", password="view-password")

    # Wrong password rejected
    bad = client.post(
        "/api/v1/auth/login",
        json={"username": "op_user", "password": "wrong"},
    )
    assert bad.status_code == 401

    # Anonymous report intake remains open
    anon_report = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"anon-{uuid.uuid4()}",
            "description": "Family trapped near Chalai",
            "type": "trapped",
            "latitude": 8.4848,
            "longitude": 76.9495,
            "people_affected": 3,
            "life_danger": True,
        },
    )
    assert anon_report.status_code == 201
    inc_id = anon_report.json()["incident_id"]

    # Unauthenticated operator endpoints return 401
    assert client.get("/api/v1/resources").status_code == 401
    assert client.post("/api/v1/allocations/recommend", json={"incident_id": inc_id}).status_code == 401
    assert client.get("/api/v1/audit-logs").status_code == 401

    # Viewer role can sign in (/auth/me -> 200) but is forbidden (403) on operator endpoints
    viewer_headers = _login_headers(client, "view_user", "view-password")
    assert client.get("/api/v1/auth/me", headers=viewer_headers).status_code == 200
    assert (
        client.post(
            "/api/v1/allocations/recommend",
            json={"incident_id": inc_id},
            headers=viewer_headers,
        ).status_code
        == 403
    )

    # Operator role succeeds
    op_headers = _login_headers(client, "op_user", "op-password")
    me = client.get("/api/v1/auth/me", headers=op_headers)
    assert me.status_code == 200
    assert me.json()["username"] == "op_user"
    assert me.json()["role"] == "operator"


def test_distance_recommendations_approval_and_audit_log(
    client: TestClient, db_session: Session
) -> None:
    """Verify filtering, distance ranking, mandatory access confirmation, and audit trail."""
    _create_user(db_session, username="lead_op", role="operator", password="secret-op")
    headers = _login_headers(client, "lead_op", "secret-op")

    # Register 4 teams: near capable, far capable, unavailable capable, and closest wrong-capability.
    near_team = client.post(
        "/api/v1/resources",
        json={
            "name": f"Boat Unit Near {uuid.uuid4().hex[:4]}",
            "team_type": "boat_rescue",
            "capabilities": ["trapped", "flood"],
            "latitude": 8.4860,
            "longitude": 76.9510,
            "is_available": True,
        },
        headers=headers,
    ).json()
    far_team = client.post(
        "/api/v1/resources",
        json={
            "name": f"Boat Unit Far {uuid.uuid4().hex[:4]}",
            "team_type": "boat_rescue",
            "capabilities": ["trapped"],
            "latitude": 8.5675,
            "longitude": 76.8732,
            "is_available": True,
        },
        headers=headers,
    ).json()
    busy_team = client.post(
        "/api/v1/resources",
        json={
            "name": f"Boat Unit Busy {uuid.uuid4().hex[:4]}",
            "team_type": "boat_rescue",
            "capabilities": ["trapped"],
            "latitude": 8.4849,
            "longitude": 76.9496,
            "is_available": False,
        },
        headers=headers,
    ).json()
    wrong_cap_team = client.post(
        "/api/v1/resources",
        json={
            "name": f"Power Crew {uuid.uuid4().hex[:4]}",
            "team_type": "power_line",
            "capabilities": ["infrastructure"],
            "latitude": 8.4848,
            "longitude": 76.9495,
            "is_available": True,
        },
        headers=headers,
    ).json()

    report = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"alloc-{uuid.uuid4()}",
            "description": "Four people trapped upstairs near Chalai market",
            "type": "trapped",
            "latitude": 8.4848,
            "longitude": 76.9495,
            "people_affected": 4,
            "life_danger": True,
        },
    ).json()
    incident_id = report["incident_id"]

    rec_resp = client.post(
        "/api/v1/allocations/recommend",
        json={"incident_id": incident_id, "limit": 5},
        headers=headers,
    )
    assert rec_resp.status_code == 200
    recs = rec_resp.json()
    rec_team_ids = [item["resource_id"] for item in recs]

    # Only available matching teams recommended, ranked nearest first.
    assert near_team["id"] in rec_team_ids
    assert far_team["id"] in rec_team_ids
    assert busy_team["id"] not in rec_team_ids
    assert wrong_cap_team["id"] not in rec_team_ids
    assert rec_team_ids.index(near_team["id"]) < rec_team_ids.index(far_team["id"])
    assert recs[0]["status"] == "recommended"
    assert "operator confirmation required" in recs[0]["reason"].lower()

    nearest_assignment_id = recs[rec_team_ids.index(near_team["id"])]["id"]

    # Approval without confirming access is rejected.
    unconfirmed = client.post(
        f"/api/v1/allocations/{nearest_assignment_id}/approve",
        json={"access_confirmed": False, "note": "Unverified road"},
        headers=headers,
    )
    assert unconfirmed.status_code == 400

    # Approval with access confirmed succeeds and marks team assigned/unavailable.
    approved = client.post(
        f"/api/v1/allocations/{nearest_assignment_id}/approve",
        json={"access_confirmed": True, "note": "Confirmed boat launch via East Fort"},
        headers=headers,
    )
    assert approved.status_code == 200
    approved_data = approved.json()
    assert approved_data["status"] == "approved"
    assert approved_data["access_confirmed"] is True
    assert approved_data["approved_by_user_id"] is not None

    resources_after = client.get("/api/v1/resources", headers=headers).json()
    near_after = next(r for r in resources_after if r["id"] == near_team["id"])
    assert near_after["is_available"] is False
    assert near_after["status"] == "assigned"

    # Audit log contains login, resource_created, allocation_recommended, and allocation_approved.
    logs = client.get("/api/v1/audit-logs", headers=headers).json()
    actions = {entry["action"] for entry in logs}
    assert {
        "operator_login",
        "resource_created",
        "allocation_recommended",
        "allocation_approved",
    }.issubset(actions)


def test_offline_reconnect_sync_preserves_capture_time_and_saves_once(
    client: TestClient, db_session: Session
) -> None:
    """Verify replaying an offline-captured report with same client_id saves strictly one row."""
    offline_cid = f"offline-{uuid.uuid4()}"
    captured_at = (datetime.now(timezone.utc) - timedelta(minutes=25)).isoformat()
    payload = {
        "client_id": offline_cid,
        "description": "Offline report: two residents trapped on ground floor in Karamana",
        "type": "trapped",
        "latitude": 8.4782,
        "longitude": 76.9685,
        "people_affected": 2,
        "life_danger": True,
        "captured_at": captured_at,
    }

    first_sync = client.post("/api/v1/reports", json=payload)
    retry_sync = client.post("/api/v1/reports", json=payload)

    assert first_sync.status_code == 201
    assert retry_sync.status_code == 200
    assert first_sync.json()["id"] == retry_sync.json()["id"]
    assert first_sync.json()["received_at"] != first_sync.json()["captured_at"]

    count = db_session.scalar(
        select(func.count(Report.id)).where(Report.client_id == offline_cid)
    )
    assert count == 1


def test_complete_allocation_and_update_incident_status(
    client: TestClient, db_session: Session
) -> None:
    """Operators can complete an active dispatch (releasing the team) and resolve/reopen incidents."""
    _create_user(db_session, username="op_lifecycle", role="operator", password="op-password")
    headers = _login_headers(client, "op_lifecycle", "op-password")
    team = client.post(
        "/api/v1/resources",
        json={
            "name": f"Release Boat {uuid.uuid4().hex[:6]}",
            "team_type": "boat_rescue",
            "capabilities": ["trapped", "flood"],
            "latitude": 8.485,
            "longitude": 76.950,
            "is_available": True,
        },
        headers=headers,
    ).json()

    report = client.post(
        "/api/v1/reports",
        json={
            "client_id": f"lifecycle-{uuid.uuid4()}",
            "description": "Two stranded residents near flooded canal",
            "type": "trapped",
            "latitude": 8.485,
            "longitude": 76.950,
            "people_affected": 2,
            "life_danger": True,
        },
    ).json()
    incident_id = report["incident_id"]

    recs = client.post(
        "/api/v1/allocations/recommend",
        json={"incident_id": incident_id, "limit": 5},
        headers=headers,
    ).json()
    assignment_id = next(r["id"] for r in recs if r["resource_id"] == team["id"])

    approved = client.post(
        f"/api/v1/allocations/{assignment_id}/approve",
        json={"access_confirmed": True, "note": "Clear canal access"},
        headers=headers,
    )
    assert approved.status_code == 200

    completed = client.post(
        f"/api/v1/allocations/{assignment_id}/complete",
        json={"note": "Residents evacuated safely"},
        headers=headers,
    )
    assert completed.status_code == 200
    assert completed.json()["status"] == "completed"

    teams_after = client.get("/api/v1/resources", headers=headers).json()
    released_team = next(t for t in teams_after if t["id"] == team["id"])
    assert released_team["is_available"] is True
    assert released_team["status"] == "available"

    status_resp = client.patch(
        f"/api/v1/incidents/{incident_id}/status",
        json={"status": "resolved", "note": "Evacuation finished"},
        headers=headers,
    )
    assert status_resp.status_code == 200
    assert status_resp.json()["status"] == "resolved"

    logs = client.get("/api/v1/audit-logs", headers=headers).json()
    actions = {entry["action"] for entry in logs}
    assert {"allocation_completed", "incident_status_updated"}.issubset(actions)
