from contextlib import asynccontextmanager
import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.v1.allocations import router as allocations_router
from app.api.v1.auth import router as auth_router
from app.api.v1.incidents import router as incidents_router
from app.api.v1.reports import router as reports_router
from app.core.config import get_settings
from app.db.session import SessionLocal, check_database_health, get_db
from app.services.auth import ensure_dev_operator

logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ensure configured dev operator exists on startup if database is reachable."""
    db = SessionLocal()
    try:
        ensure_dev_operator(db, get_settings())
    except SQLAlchemyError as exc:
        logger.warning("Skipping dev operator startup check: %s", type(exc).__name__)
    finally:
        db.close()
    yield


class HealthResponse(BaseModel):
    """Response schema for the /health endpoint."""

    status: str
    service: str
    database: str
    postgis_version: str | None = None


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Disaster report triage prototype. Decision-support demo, not an emergency service.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(reports_router)
app.include_router(incidents_router)
app.include_router(allocations_router)


@app.get("/health", response_model=HealthResponse, tags=["system"])
def health(db: Session = Depends(get_db)) -> HealthResponse | JSONResponse:
    """Verify API and PostgreSQL/PostGIS database availability."""
    db_ok, postgis_version = check_database_health(db)
    if not db_ok:
        payload = HealthResponse(
            status="degraded",
            service="rescuemesh-api",
            database="unavailable",
            postgis_version=None,
        )
        return JSONResponse(status_code=503, content=payload.model_dump())

    return HealthResponse(
        status="ok",
        service="rescuemesh-api",
        database="ok",
        postgis_version=postgis_version,
    )
