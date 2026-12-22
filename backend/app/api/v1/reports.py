from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.report import Report
from app.schemas.report import ReportCreate, ReportRead
from app.services.incident_service import assign_report_to_incident

router = APIRouter(prefix="/api/v1", tags=["reports"])


@router.post("/reports", response_model=ReportRead, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreate,
    response: Response,
    db: Session = Depends(get_db),
) -> Report:
    """Store a report unchanged, enforcing idempotency by client_id."""
    existing = db.scalar(select(Report).where(Report.client_id == payload.client_id))
    if existing is not None:
        response.status_code = status.HTTP_200_OK
        return existing

    now_utc = datetime.now(timezone.utc)
    report = Report(
        client_id=payload.client_id,
        description=payload.description,
        type=payload.type,
        latitude=payload.latitude,
        longitude=payload.longitude,
        people_affected=payload.people_affected,
        life_danger=payload.life_danger,
        captured_at=payload.captured_at or now_utc,
        received_at=now_utc,
    )
    db.add(report)
    try:
        db.commit()
        db.refresh(report)
    except IntegrityError:
        db.rollback()
        existing = db.scalar(select(Report).where(Report.client_id == payload.client_id))
        if existing is None:
            raise
        response.status_code = status.HTTP_200_OK
        return existing

    assign_report_to_incident(db, report)
    db.refresh(report)
    return report


@router.get("/reports", response_model=list[ReportRead])
def list_reports(db: Session = Depends(get_db)) -> list[Report]:
    """List reports with life-danger items ranked above all others."""
    stmt = select(Report).order_by(Report.life_danger.desc(), Report.received_at.desc())
    return list(db.scalars(stmt).all())
