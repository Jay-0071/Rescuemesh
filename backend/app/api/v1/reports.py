from datetime import datetime, timezone
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_optional_operator, require_operator
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.claim import Claim
from app.models.incident import Incident
from app.models.report import Report
from app.models.user import User
from app.schemas.claim import ExtractedReportData
from app.schemas.report import ReportCreate, ReportRead, ReportReviewRequest
from app.services.audit_service import record_audit_log
from app.services.extraction import extract_with_llm
from app.services.incident_service import assign_report_to_incident, refresh_incident_summary
from app.services.privacy import serialize_report
from app.services.rate_limit import check_rate_limit, detect_spam_signals

router = APIRouter(prefix="/api/v1", tags=["reports"])


@router.post("/reports", response_model=ReportRead, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreate,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ReportRead:
    """Store a report unchanged, apply rate limits/spam flags, extract claims, and correlate."""
    count_in_window = 0
    if settings.rate_limit_enabled:
        client_ip = request.client.host if request.client else "unknown"
        allowed, retry_after, count_in_window = check_rate_limit(
            "reports", client_ip, settings.rate_limit_reports_per_minute
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Report submission rate limit exceeded; please retry shortly.",
                headers={"Retry-After": str(retry_after)},
            )

    existing = db.scalar(
        select(Report)
        .options(selectinload(Report.claims))
        .where(Report.client_id == payload.client_id)
    )
    if existing is not None:
        response.status_code = status.HTTP_200_OK
        return serialize_report(existing, is_operator=True)

    spam_reason = (
        detect_spam_signals(
            payload.description,
            count_in_window=count_in_window,
            burst_threshold=settings.spam_burst_threshold,
        )
        if settings.rate_limit_enabled
        else None
    )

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
        extraction_status="pending_manual",
        review_status="flagged_spam" if spam_reason else "normal",
        spam_reason=spam_reason,
    )
    db.add(report)
    try:
        db.commit()
        db.refresh(report)
    except IntegrityError:
        db.rollback()
        existing = db.scalar(
            select(Report)
            .options(selectinload(Report.claims))
            .where(Report.client_id == payload.client_id)
        )
        if existing is None:
            raise
        response.status_code = status.HTTP_200_OK
        return serialize_report(existing, is_operator=True)

    outcome = extract_with_llm(report.description, settings)
    if outcome.status == "extracted" and outcome.data is not None:
        db.add(
            Claim(
                report_id=report.id,
                source="llm",
                model_name=outcome.model_name,
                incident_type=outcome.data.incident_type,
                language=outcome.data.language,
                life_threat_signal=outcome.data.life_threat_signal,
                people_affected_estimate=outcome.data.people_affected_estimate,
                location_landmark=outcome.data.location_landmark,
                summary=outcome.data.summary,
                vulnerability_flags=list(outcome.data.vulnerability_flags),
                needs=list(outcome.data.needs),
            )
        )
        report.extraction_status = "extracted"
        report.extraction_error = None
    else:
        report.extraction_status = "pending_manual"
        report.extraction_error = outcome.error[:300] if outcome.error else None
    db.commit()

    assign_report_to_incident(db, report)
    reloaded = db.scalar(
        select(Report).options(selectinload(Report.claims)).where(Report.id == report.id)
    )
    return serialize_report(reloaded or report, is_operator=True)


@router.get("/reports", response_model=list[ReportRead])
def list_reports(
    db: Session = Depends(get_db),
    operator: User | None = Depends(get_optional_operator),
) -> list[ReportRead]:
    """List reports (redacting identities and exact coordinates on public views)."""
    stmt = (
        select(Report)
        .options(selectinload(Report.claims))
        .order_by(Report.life_danger.desc(), Report.received_at.desc())
    )
    reports = list(db.scalars(stmt).all())
    is_op = operator is not None
    return [serialize_report(r, is_operator=is_op) for r in reports]


@router.get("/reports/manual-queue", response_model=list[ReportRead])
def list_manual_extraction_queue(
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
) -> list[ReportRead]:
    """List reports queued for manual structured claim entry (operator only)."""
    stmt = (
        select(Report)
        .options(selectinload(Report.claims))
        .where(Report.extraction_status == "pending_manual")
        .order_by(Report.life_danger.desc(), Report.received_at.desc())
    )
    return [serialize_report(r, is_operator=True) for r in db.scalars(stmt).all()]


@router.get("/reports/review-queue", response_model=list[ReportRead])
def list_spam_review_queue(
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
) -> list[ReportRead]:
    """List suspected-spam reports held for operator review (never silently deleted)."""
    stmt = (
        select(Report)
        .options(selectinload(Report.claims))
        .where(Report.review_status == "flagged_spam")
        .order_by(Report.life_danger.desc(), Report.received_at.desc())
    )
    return [serialize_report(r, is_operator=True) for r in db.scalars(stmt).all()]


@router.post("/reports/{report_id}/review", response_model=ReportRead)
def review_flagged_report(
    report_id: uuid.UUID,
    payload: ReportReviewRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> ReportRead:
    """Record operator review decision on a flagged report."""
    report = db.scalar(
        select(Report).options(selectinload(Report.claims)).where(Report.id == report_id)
    )
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")

    report.review_status = payload.review_status
    record_audit_log(
        db,
        actor=actor,
        action="report_reviewed",
        entity_type="report",
        entity_id=str(report.id),
        details={"review_status": payload.review_status, "note": payload.note},
    )
    db.commit()
    db.refresh(report)
    return serialize_report(report, is_operator=True)


@router.post("/reports/{report_id}/manual-claim", response_model=ReportRead)
def submit_manual_claim(
    report_id: uuid.UUID,
    payload: ExtractedReportData,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> ReportRead:
    """Record operator-entered claim facts for a report queued for manual entry."""
    report = db.scalar(
        select(Report).options(selectinload(Report.claims)).where(Report.id == report_id)
    )
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")

    db.add(
        Claim(
            report_id=report.id,
            source="manual",
            model_name=None,
            incident_type=payload.incident_type,
            language=payload.language,
            life_threat_signal=payload.life_threat_signal,
            people_affected_estimate=payload.people_affected_estimate,
            location_landmark=payload.location_landmark,
            summary=payload.summary,
            vulnerability_flags=list(payload.vulnerability_flags),
            needs=list(payload.needs),
        )
    )
    report.extraction_status = "manual_entered"
    report.extraction_error = None
    db.flush()

    if report.incident_id is not None:
        incident = db.get(Incident, report.incident_id)
        if incident is not None:
            refresh_incident_summary(db, incident, trigger="manual_claim_entered")

    record_audit_log(
        db,
        actor=actor,
        action="manual_claim_entered",
        entity_type="report",
        entity_id=str(report.id),
        details={"incident_type": payload.incident_type, "life_threat_signal": payload.life_threat_signal},
    )
    db.commit()
    reloaded = db.scalar(
        select(Report).options(selectinload(Report.claims)).where(Report.id == report.id)
    )
    return serialize_report(reloaded or report, is_operator=True)
