from datetime import datetime, timezone
import math
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.claim import ClaimRead, ReportType


class ReportCreate(BaseModel):
    """Input payload for submitting an emergency report."""

    client_id: str = Field(min_length=1, max_length=128)
    description: str = Field(min_length=1)
    type: ReportType
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    people_affected: int = Field(default=0, ge=0)
    life_danger: bool = Field(default=False)
    captured_at: datetime | None = Field(default=None)

    @field_validator("client_id")
    @classmethod
    def validate_client_id(cls, value: str) -> str:
        """Trim surrounding whitespace on client_id and reject blank values."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("client_id must not be blank")
        return cleaned

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        """Ensure description is non-empty while preserving original text unchanged."""
        if not value.strip():
            raise ValueError("description must not be blank")
        return value

    @field_validator("latitude", "longitude")
    @classmethod
    def validate_finite_coord(cls, value: float) -> float:
        """Reject NaN and infinity coordinates."""
        if not math.isfinite(value):
            raise ValueError("coordinate must be a finite number")
        return value

    @field_validator("captured_at")
    @classmethod
    def normalize_captured_at(cls, value: datetime | None) -> datetime | None:
        """Ensure captured_at is timezone-aware UTC if provided without offset."""
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class ReportRead(BaseModel):
    """Serialized report returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    client_id: str
    incident_id: uuid.UUID | None = None
    description: str
    type: str
    latitude: float
    longitude: float
    location_precision: Literal["exact", "approximate_grid"] = "exact"
    people_affected: int
    life_danger: bool
    captured_at: datetime
    received_at: datetime
    extraction_status: str = "pending_manual"
    extraction_error: str | None = None
    review_status: str = "normal"
    spam_reason: str | None = None
    claims: list[ClaimRead] = []


class ReportReviewRequest(BaseModel):
    """Operator review decision for a suspected-spam report."""

    review_status: Literal["reviewed_valid", "confirmed_spam"]
    note: str | None = Field(default=None, max_length=300)
