from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.report import ReportRead


class ReportLinkRead(BaseModel):
    """Serialized relationship link explaining why reports were grouped or split."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source_report_id: uuid.UUID
    target_report_id: uuid.UUID
    incident_id: uuid.UUID | None
    link_type: str
    method: str
    distance_meters: float | None = None
    time_diff_seconds: float | None = None
    semantic_similarity: float | None = None
    reason: str
    created_at: datetime


class ScoreHistoryRead(BaseModel):
    """Stored inputs, formula version, and outputs for a score calculation."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    incident_id: uuid.UUID
    formula_version: str
    trigger: str
    confidence_inputs: dict[str, object]
    confidence_base: float
    confidence_score: float
    confidence_reason: str
    priority_inputs: dict[str, object]
    priority_tier: int
    priority_score: float
    priority_reason: str
    created_at: datetime


class IncidentRead(BaseModel):
    """Unified incident view with constituent reports, links, and score history."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    primary_type: str
    tier: int
    status: str
    centroid_latitude: float
    centroid_longitude: float
    location_precision: Literal["exact", "approximate_grid"] = "exact"
    estimated_people_affected: int
    confidence_score: float
    priority_score: float
    confidence_reason: str
    priority_reason: str
    created_at: datetime
    updated_at: datetime
    reports: list[ReportRead] = []
    links: list[ReportLinkRead] = []
    score_history: list[ScoreHistoryRead] = []


class IncidentMergeRequest(BaseModel):
    """Request body to merge one or more source incidents into a target incident."""

    source_incident_ids: list[uuid.UUID] = Field(min_length=1)
    reason: str | None = Field(default=None, max_length=500)


class IncidentSplitRequest(BaseModel):
    """Request body to split selected reports out into a new incident."""

    report_ids: list[uuid.UUID] = Field(min_length=1)
    reason: str | None = Field(default=None, max_length=500)


class IncidentSplitResponse(BaseModel):
    """Response containing both resulting incidents after a split."""

    original_incident: IncidentRead
    new_incident: IncidentRead


class IncidentStatusUpdateRequest(BaseModel):
    """Operator request to transition an incident lifecycle status."""

    status: Literal["open", "in_progress", "resolved"]
    note: str | None = Field(default=None, max_length=400)
