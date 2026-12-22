import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_operator
from app.db.session import get_db
from app.models.incident import Incident
from app.models.report import Report
from app.models.report_link import ReportLink
from app.models.score_history import ScoreHistory
from app.models.user import User
from app.schemas.incident import (
    IncidentMergeRequest,
    IncidentRead,
    IncidentSplitRequest,
    IncidentSplitResponse,
)
from app.schemas.report import ReportRead
from app.services.audit_service import record_audit_log
from app.services.incident_service import merge_incidents, split_incident

router = APIRouter(prefix="/api/v1/incidents", tags=["incidents"])


def _serialize_incident(db: Session, incident: Incident) -> IncidentRead:
    reports = list(
        db.scalars(
            select(Report)
            .options(selectinload(Report.claims))
            .where(Report.incident_id == incident.id)
            .order_by(Report.life_danger.desc(), Report.received_at.desc())
        ).all()
    )
    links = list(
        db.scalars(
            select(ReportLink)
            .where(ReportLink.incident_id == incident.id)
            .order_by(ReportLink.created_at.desc())
        ).all()
    )
    history = list(
        db.scalars(
            select(ScoreHistory)
            .where(ScoreHistory.incident_id == incident.id)
            .order_by(ScoreHistory.created_at.desc())
        ).all()
    )
    return IncidentRead(
        id=incident.id,
        title=incident.title,
        primary_type=incident.primary_type,
        tier=incident.tier,
        status=incident.status,
        centroid_latitude=incident.centroid_latitude,
        centroid_longitude=incident.centroid_longitude,
        estimated_people_affected=incident.estimated_people_affected,
        confidence_score=incident.confidence_score,
        priority_score=incident.priority_score,
        confidence_reason=incident.confidence_reason,
        priority_reason=incident.priority_reason,
        created_at=incident.created_at,
        updated_at=incident.updated_at,
        reports=[ReportRead.model_validate(r) for r in reports],
        links=links,
        score_history=history,
    )


@router.get("", response_model=list[IncidentRead])
def list_incidents(db: Session = Depends(get_db)) -> list[IncidentRead]:
    """List active incidents ranked Tier 1 first, then priority score, then newest."""
    incidents = list(
        db.scalars(
            select(Incident)
            .where(Incident.status != "merged")
            .order_by(
                Incident.tier.asc(),
                Incident.priority_score.desc(),
                Incident.updated_at.desc(),
            )
        ).all()
    )
    return [_serialize_incident(db, inc) for inc in incidents]


@router.get("/{incident_id}", response_model=IncidentRead)
def get_incident(incident_id: uuid.UUID, db: Session = Depends(get_db)) -> IncidentRead:
    """Return a single incident with its constituent reports and link reasons."""
    incident = db.get(Incident, incident_id)
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    return _serialize_incident(db, incident)


@router.post("/{incident_id}/merge", response_model=IncidentRead)
def merge_incident_endpoint(
    incident_id: uuid.UUID,
    payload: IncidentMergeRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> IncidentRead:
    """Merge one or more source incidents into the target incident."""
    target = db.get(Incident, incident_id)
    if target is None or target.status == "merged":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Target incident not found"
        )

    unique_sources = list(dict.fromkeys(payload.source_incident_ids))
    if incident_id in unique_sources:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot merge an incident into itself",
        )

    sources: list[Incident] = []
    for src_id in unique_sources:
        src = db.get(Incident, src_id)
        if src is None or src.status == "merged":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Source incident {src_id} not found",
            )
        sources.append(src)

    updated = merge_incidents(db, target, sources, reason=payload.reason)
    record_audit_log(
        db,
        actor=actor,
        action="incident_merged",
        entity_type="incident",
        entity_id=str(updated.id),
        details={"source_incident_ids": [str(s.id) for s in sources], "reason": payload.reason},
    )
    db.commit()
    return _serialize_incident(db, updated)


@router.post("/{incident_id}/split", response_model=IncidentSplitResponse)
def split_incident_endpoint(
    incident_id: uuid.UUID,
    payload: IncidentSplitRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> IncidentSplitResponse:
    """Split selected reports out of an incident into a new incident."""
    source = db.get(Incident, incident_id)
    if source is None or source.status == "merged":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found"
        )

    all_reports = list(
        db.scalars(select(Report).where(Report.incident_id == incident_id)).all()
    )
    requested_ids = set(payload.report_ids)
    split_reports = [r for r in all_reports if r.id in requested_ids]
    remaining_reports = [r for r in all_reports if r.id not in requested_ids]

    if len(split_reports) != len(requested_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="All report_ids must belong to the source incident",
        )
    if not remaining_reports:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one report must remain in the original incident",
        )

    original, new_incident = split_incident(
        db, source, split_reports, remaining_reports, reason=payload.reason
    )
    record_audit_log(
        db,
        actor=actor,
        action="incident_split",
        entity_type="incident",
        entity_id=str(original.id),
        details={
            "new_incident_id": str(new_incident.id),
            "report_ids": [str(r.id) for r in split_reports],
            "reason": payload.reason,
        },
    )
    db.commit()
    return IncidentSplitResponse(
        original_incident=_serialize_incident(db, original),
        new_incident=_serialize_incident(db, new_incident),
    )
