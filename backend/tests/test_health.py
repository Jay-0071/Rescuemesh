from collections.abc import Generator

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.db.session import get_db
from app.main import app


class _ScalarResult:
    def __init__(self, value: str) -> None:
        self._value = value

    def scalar_one(self) -> str:
        return self._value


class _HealthySession:
    def execute(self, statement: object) -> _ScalarResult:
        sql = str(statement)
        if "PostGIS_Version" in sql:
            return _ScalarResult("3.4 USE_GEOS=1")
        return _ScalarResult("1")


class _BrokenSession:
    def execute(self, statement: object) -> None:
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))


def _make_db_override(session: object):
    def _override() -> Generator[object, None, None]:
        yield session

    return _override


def test_health_returns_ok_when_database_is_reachable() -> None:
    """Verify /health returns 200 and PostGIS metadata when DB succeeds."""
    app.dependency_overrides[get_db] = _make_db_override(_HealthySession())
    try:
        with TestClient(app) as client:
            response = client.get("/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "rescuemesh-api",
        "database": "ok",
        "postgis_version": "3.4 USE_GEOS=1",
    }


def test_health_returns_503_when_database_is_unavailable() -> None:
    """Verify /health returns 503 degraded status when DB fails."""
    app.dependency_overrides[get_db] = _make_db_override(_BrokenSession())
    try:
        with TestClient(app) as client:
            response = client.get("/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "service": "rescuemesh-api",
        "database": "unavailable",
        "postgis_version": None,
    }
