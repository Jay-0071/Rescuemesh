import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_operator
from app.db.session import get_db
from app.models.assignment import Assignment
from app.models.audit_log import AuditLog
from app.models.incident import Incident
from app.models.resource import Resource
from app.models.user import User
from app.schemas.allocations import (
    ApproveRequest,
    AssignmentRead,
    AuditLogRead,
    CompleteRequest,
    RecommendRequest,
    RejectRequest,
    ResourceCreate,
    ResourceRead,
)
from app.services.allocation_service import (
    AllocationConflictError,
    approve_assignment,
    complete_assignment,
    recommend_teams_for_incident,
    reject_assignment,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/api/v1", tags=["allocations"])


def _serialize_assignment(db: Session, assignment: Assignment) -> AssignmentRead:
    resource = db.get(Resource, assignment.resource_id)
    return AssignmentRead(
        id=assignment.id,
        incident_id=assignment.incident_id,
        resource_id=assignment.resource_id,
        resource_name=resource.name if resource is not None else "Unknown team",
        team_type=resource.team_type if resource is not None else "unknown",
        status=assignment.status,
        distance_meters=assignment.distance_meters,
        reason=assignment.reason,
        access_confirmed=assignment.access_confirmed,
        recommended_by=assignment.recommended_by,
        approved_by_user_id=assignment.approved_by_user_id,
        decision_note=assignment.decision_note,
        created_at=assignment.created_at,
        decided_at=assignment.decided_at,
    )


@router.get("/resources", response_model=list[ResourceRead])
def list_resources(
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
) -> list[Resource]:
    """List rescue and relief teams with capabilities and availability."""
    return list(
        db.scalars(
            select(Resource).order_by(Resource.is_available.desc(), Resource.name.asc())
        ).all()
    )


@router.post("/resources", response_model=ResourceRead, status_code=status.HTTP_201_CREATED)
def create_resource(
    payload: ResourceCreate,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> Resource:
    """Register a synthetic rescue or relief team."""
    resource = Resource(
        name=payload.name.strip(),
        team_type=payload.team_type.strip(),
        capabilities=[str(cap).strip().lower() for cap in payload.capabilities],
        latitude=payload.latitude,
        longitude=payload.longitude,
        is_available=payload.is_available,
        status="available" if payload.is_available else "unavailable",
        notes=payload.notes,
    )
    db.add(resource)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A team with this name already exists",
        ) from exc

    record_audit_log(
        db,
        actor=actor,
        action="resource_created",
        entity_type="resource",
        entity_id=str(resource.id),
        details={"name": resource.name, "capabilities": resource.capabilities},
    )
    db.commit()
    db.refresh(resource)
    return resource


@router.get("/allocations", response_model=list[AssignmentRead])
def list_allocations(
    incident_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
) -> list[AssignmentRead]:
    """List team recommendations and operator approvals."""
    stmt = select(Assignment).order_by(Assignment.created_at.desc())
    if incident_id is not None:
        stmt = stmt.where(Assignment.incident_id == incident_id)
    assignments = list(db.scalars(stmt).all())
    return [_serialize_assignment(db, item) for item in assignments]


@router.post("/allocations/recommend", response_model=list[AssignmentRead])
def recommend_allocations(
    payload: RecommendRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> list[AssignmentRead]:
    """Suggest available, capable teams ranked by distance to the incident."""
    incident = db.get(Incident, payload.incident_id)
    if incident is None or incident.status == "merged":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")

    assignments = recommend_teams_for_incident(
        db, incident, actor=actor, limit=payload.limit
    )
    return [_serialize_assignment(db, item) for item in assignments]


@router.post("/allocations/{assignment_id}/approve", response_model=AssignmentRead)
def approve_allocation_endpoint(
    assignment_id: uuid.UUID,
    payload: ApproveRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> AssignmentRead:
    """Approve a suggested team after operator confirmation of road/boat access."""
    assignment = db.get(Assignment, assignment_id)
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found"
        )
    try:
        updated = approve_assignment(
            db,
            assignment,
            actor=actor,
            access_confirmed=payload.access_confirmed,
            note=payload.note,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except AllocationConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return _serialize_assignment(db, updated)


@router.post("/allocations/{assignment_id}/complete", response_model=AssignmentRead)
def complete_allocation_endpoint(
    assignment_id: uuid.UUID,
    payload: CompleteRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> AssignmentRead:
    """Mark an approved dispatch mission complete and release the team."""
    assignment = db.get(Assignment, assignment_id)
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found"
        )
    try:
        updated = complete_assignment(db, assignment, actor=actor, note=payload.note)
    except AllocationConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return _serialize_assignment(db, updated)


@router.post("/allocations/{assignment_id}/reject", response_model=AssignmentRead)
def reject_allocation_endpoint(
    assignment_id: uuid.UUID,
    payload: RejectRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> AssignmentRead:
    """Decline a suggested team recommendation."""
    assignment = db.get(Assignment, assignment_id)
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found"
        )
    try:
        updated = reject_assignment(db, assignment, actor=actor, note=payload.note)
    except AllocationConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return _serialize_assignment(db, updated)


@router.post("/allocations/{assignment_id}/complete", response_model=AssignmentRead)
def complete_allocation_endpoint(
    assignment_id: uuid.UUID,
    payload: CompleteRequest,
    db: Session = Depends(get_db),
    actor: User = Depends(require_operator),
) -> AssignmentRead:
    """Mark an approved dispatch mission complete and release the team."""
    assignment = db.get(Assignment, assignment_id)
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found"
        )
    try:
        updated = complete_assignment(db, assignment, actor=actor, note=payload.note)
    except AllocationConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return _serialize_assignment(db, updated)


@router.get("/audit-logs", response_model=list[AuditLogRead])
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(require_operator),
) -> list[AuditLog]:
    """Return recent operator and system audit trail entries."""
    return list(
        db.scalars(
            select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
        ).all()
    )
