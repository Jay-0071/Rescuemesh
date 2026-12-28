"""Rule-based distance team recommendations and human-approved dispatch."""

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.assignment import Assignment
from app.models.incident import Incident
from app.models.resource import Resource
from app.models.user import User
from app.services.audit_service import record_audit_log
from app.services.grouping import haversine_meters


class AllocationConflictError(Exception):
    """Raised when an assignment or resource cannot transition to the requested state."""


def _capability_matches(resource: Resource, incident_type: str) -> bool:
    caps = {str(item).strip().lower() for item in (resource.capabilities or [])}
    return incident_type.lower() in caps or "general" in caps


def recommend_teams_for_incident(
    db: Session,
    incident: Incident,
    *,
    actor: User,
    limit: int = 3,
) -> list[Assignment]:
    """Filter available teams by capability, rank by distance, and await approval."""
    available_teams = list(
        db.scalars(
            select(Resource).where(Resource.is_available.is_(True))
        ).all()
    )
    matching = [team for team in available_teams if _capability_matches(team, incident.primary_type)]
    ranked = sorted(
        matching,
        key=lambda team: haversine_meters(
            incident.centroid_latitude,
            incident.centroid_longitude,
            team.latitude,
            team.longitude,
        ),
    )[:limit]

    created_or_existing: list[Assignment] = []
    for team in ranked:
        distance_m = round(
            haversine_meters(
                incident.centroid_latitude,
                incident.centroid_longitude,
                team.latitude,
                team.longitude,
            ),
            1,
        )
        reason = (
            f"Available {team.team_type} team '{team.name}' matches '{incident.primary_type}', "
            f"straight-line distance {distance_m / 1000:.2f} km ({distance_m:.0f} m). "
            "Road/boat access is unverified; operator confirmation required before dispatch."
        )
        existing_pending = db.scalar(
            select(Assignment).where(
                Assignment.incident_id == incident.id,
                Assignment.resource_id == team.id,
                Assignment.status == "recommended",
            )
        )
        if existing_pending is not None:
            existing_pending.distance_meters = distance_m
            existing_pending.reason = reason
            created_or_existing.append(existing_pending)
            continue

        assignment = Assignment(
            incident_id=incident.id,
            resource_id=team.id,
            status="recommended",
            distance_meters=distance_m,
            reason=reason,
            access_confirmed=False,
            recommended_by="rule_distance_ranker",
        )
        db.add(assignment)
        db.flush()
        record_audit_log(
            db,
            actor=actor,
            action="allocation_recommended",
            entity_type="assignment",
            entity_id=str(assignment.id),
            details={
                "incident_id": str(incident.id),
                "resource_id": str(team.id),
                "resource_name": team.name,
                "distance_meters": distance_m,
            },
        )
        created_or_existing.append(assignment)

    db.commit()
    for item in created_or_existing:
        db.refresh(item)
    return created_or_existing


def approve_assignment(
    db: Session,
    assignment: Assignment,
    *,
    actor: User,
    access_confirmed: bool,
    note: str | None = None,
) -> Assignment:
    """Approve a recommended team assignment after explicit road/access confirmation."""
    if not access_confirmed:
        raise ValueError("Operator must confirm road or boat access before approving dispatch.")
    if assignment.status != "recommended":
        raise AllocationConflictError(f"Assignment is already '{assignment.status}'.")

    resource = db.get(Resource, assignment.resource_id)
    if resource is None or not resource.is_available:
        raise AllocationConflictError("Resource is no longer available for assignment.")

    now_utc = datetime.now(timezone.utc)
    assignment.status = "approved"
    assignment.access_confirmed = True
    assignment.approved_by_user_id = actor.id
    assignment.decision_note = (note or "").strip() or None
    assignment.decided_at = now_utc

    resource.is_available = False
    resource.status = "assigned"
    resource.updated_at = now_utc

    db.flush()
    record_audit_log(
        db,
        actor=actor,
        action="allocation_approved",
        entity_type="assignment",
        entity_id=str(assignment.id),
        details={
            "incident_id": str(assignment.incident_id),
            "resource_id": str(resource.id),
            "resource_name": resource.name,
            "access_confirmed": True,
            "decision_note": assignment.decision_note,
        },
    )
    db.commit()
    db.refresh(assignment)
    return assignment


def reject_assignment(
    db: Session,
    assignment: Assignment,
    *,
    actor: User,
    note: str | None = None,
) -> Assignment:
    """Reject a recommended team assignment and record the decision."""
    if assignment.status != "recommended":
        raise AllocationConflictError(f"Assignment is already '{assignment.status}'.")

    assignment.status = "rejected"
    assignment.approved_by_user_id = actor.id
    assignment.decision_note = (note or "").strip() or None
    assignment.decided_at = datetime.now(timezone.utc)

    db.flush()
    record_audit_log(
        db,
        actor=actor,
        action="allocation_rejected",
        entity_type="assignment",
        entity_id=str(assignment.id),
        details={
            "incident_id": str(assignment.incident_id),
            "resource_id": str(assignment.resource_id),
            "decision_note": assignment.decision_note,
        },
    )
    db.commit()
    db.refresh(assignment)
    return assignment


def complete_assignment(
    db: Session,
    assignment: Assignment,
    *,
    actor: User,
    note: str | None = None,
) -> Assignment:
    """Mark an approved dispatch complete and release its team back to available."""
    if assignment.status != "approved":
        raise AllocationConflictError(
            f"Only approved assignments can be completed (current status: '{assignment.status}')."
        )

    now_utc = datetime.now(timezone.utc)
    assignment.status = "completed"
    cleaned_note = (note or "").strip()
    if cleaned_note:
        assignment.decision_note = cleaned_note
    assignment.decided_at = now_utc

    resource = db.get(Resource, assignment.resource_id)
    if resource is not None:
        resource.is_available = True
        resource.status = "available"
        resource.updated_at = now_utc

    db.flush()
    record_audit_log(
        db,
        actor=actor,
        action="allocation_completed",
        entity_type="assignment",
        entity_id=str(assignment.id),
        details={
            "incident_id": str(assignment.incident_id),
            "resource_id": str(assignment.resource_id),
            "resource_name": resource.name if resource is not None else "Unknown team",
            "completion_note": cleaned_note or None,
        },
    )
    db.commit()
    db.refresh(assignment)
    return assignment
