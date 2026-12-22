"""Privacy helpers for hiding identities and exact personal locations on public views."""

import re

from app.models.incident import Incident
from app.models.report import Report
from app.models.report_link import ReportLink
from app.models.score_history import ScoreHistory
from app.schemas.claim import ClaimRead
from app.schemas.incident import IncidentRead
from app.schemas.report import ReportRead

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?\d[\d\s\-]{6,}\d)(?!\d)")
_IDENTITY_LINE_RE = re.compile(
    r"(?i)\b(name|caller|reporter|contact)\s*:\s*[^\n,;]+"
)


def coarsen_coordinate(value: float) -> float:
    """Round coordinates to 2 decimal places (~1.1 km grid) for public views."""
    return round(float(value), 2)


def redact_public_text(text: str) -> str:
    """Mask email addresses, phone numbers, and explicit caller identity tags."""
    redacted = _EMAIL_RE.sub("[redacted-email]", text)
    redacted = _PHONE_RE.sub("[redacted-phone]", redacted)
    redacted = _IDENTITY_LINE_RE.sub(lambda m: f"{m.group(1)}: [redacted]", redacted)
    return redacted


def serialize_report(report: Report, *, is_operator: bool) -> ReportRead:
    """Serialize a report with full detail for operators or redacted detail for public view."""
    claims = []
    for claim in report.claims:
        claim_model = ClaimRead.model_validate(claim)
        if not is_operator:
            claim_model = claim_model.model_copy(
                update={
                    "location_landmark": None,
                    "summary": redact_public_text(claim_model.summary),
                }
            )
        claims.append(claim_model)

    if is_operator:
        return ReportRead(
            id=report.id,
            client_id=report.client_id,
            incident_id=report.incident_id,
            description=report.description,
            type=report.type,
            latitude=report.latitude,
            longitude=report.longitude,
            location_precision="exact",
            people_affected=report.people_affected,
            life_danger=report.life_danger,
            captured_at=report.captured_at,
            received_at=report.received_at,
            extraction_status=report.extraction_status,
            extraction_error=report.extraction_error,
            review_status=report.review_status,
            spam_reason=report.spam_reason,
            claims=claims,
        )

    return ReportRead(
        id=report.id,
        client_id="redacted-public",
        incident_id=report.incident_id,
        description=redact_public_text(report.description),
        type=report.type,
        latitude=coarsen_coordinate(report.latitude),
        longitude=coarsen_coordinate(report.longitude),
        location_precision="approximate_grid",
        people_affected=report.people_affected,
        life_danger=report.life_danger,
        captured_at=report.captured_at,
        received_at=report.received_at,
        extraction_status=report.extraction_status,
        extraction_error=None,
        review_status=report.review_status,
        spam_reason=None,
        claims=claims,
    )


def serialize_incident(
    incident: Incident,
    reports: list[Report],
    links: list[ReportLink],
    history: list[ScoreHistory],
    *,
    is_operator: bool,
) -> IncidentRead:
    """Serialize an incident with exact details for operators or coarsened view publicly."""
    serialized_reports = [serialize_report(r, is_operator=is_operator) for r in reports]

    if is_operator:
        return IncidentRead(
            id=incident.id,
            title=incident.title,
            primary_type=incident.primary_type,
            tier=incident.tier,
            status=incident.status,
            centroid_latitude=incident.centroid_latitude,
            centroid_longitude=incident.centroid_longitude,
            location_precision="exact",
            estimated_people_affected=incident.estimated_people_affected,
            confidence_score=incident.confidence_score,
            priority_score=incident.priority_score,
            confidence_reason=incident.confidence_reason,
            priority_reason=incident.priority_reason,
            created_at=incident.created_at,
            updated_at=incident.updated_at,
            reports=serialized_reports,
            links=links,
            score_history=history,
        )

    return IncidentRead(
        id=incident.id,
        title=redact_public_text(incident.title),
        primary_type=incident.primary_type,
        tier=incident.tier,
        status=incident.status,
        centroid_latitude=coarsen_coordinate(incident.centroid_latitude),
        centroid_longitude=coarsen_coordinate(incident.centroid_longitude),
        location_precision="approximate_grid",
        estimated_people_affected=incident.estimated_people_affected,
        confidence_score=incident.confidence_score,
        priority_score=incident.priority_score,
        confidence_reason=incident.confidence_reason,
        priority_reason=incident.priority_reason,
        created_at=incident.created_at,
        updated_at=incident.updated_at,
        reports=serialized_reports,
        links=links,
        score_history=history,
    )
