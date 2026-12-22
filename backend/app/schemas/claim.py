from datetime import datetime
import re
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

ReportType = Literal[
    "flood",
    "trapped",
    "medical",
    "landslide",
    "infrastructure",
    "supply",
    "other",
]
ExtractionLanguage = Literal["en", "ml", "mixed", "unknown"]
VulnerabilityFlag = Literal["elderly", "infant", "medical", "pregnant", "disabled", "student"]
NeedTag = Literal[
    "boat_rescue",
    "medical_evacuation",
    "oxygen",
    "food_water",
    "shelter",
    "road_clearance",
    "power_repair",
]

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")


class ExtractedReportData(BaseModel):
    """Strict validated schema for extracted claims; extra keys (e.g. scores) are forbidden."""

    model_config = ConfigDict(extra="forbid")

    incident_type: ReportType
    language: ExtractionLanguage
    life_threat_signal: bool
    people_affected_estimate: int | None = Field(default=None, ge=0, le=100000)
    location_landmark: str | None = Field(default=None, max_length=200)
    summary: str = Field(min_length=1, max_length=300)
    vulnerability_flags: list[VulnerabilityFlag] = Field(default_factory=list)
    needs: list[NeedTag] = Field(default_factory=list)

    @field_validator("summary")
    @classmethod
    def sanitize_summary(cls, value: str) -> str:
        """Remove control characters and enforce non-empty summary."""
        cleaned = _CONTROL_CHARS_RE.sub(" ", value).strip()
        if not cleaned:
            raise ValueError("summary must not be blank")
        return cleaned[:300]

    @field_validator("location_landmark")
    @classmethod
    def sanitize_landmark(cls, value: str | None) -> str | None:
        """Remove control characters from optional landmark text."""
        if value is None:
            return None
        cleaned = _CONTROL_CHARS_RE.sub(" ", value).strip()
        return cleaned[:200] if cleaned else None


class ClaimRead(BaseModel):
    """Serialized extracted or manually entered claim attached to a report."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    report_id: uuid.UUID
    source: str
    model_name: str | None = None
    incident_type: str
    language: str
    life_threat_signal: bool
    people_affected_estimate: int | None = None
    location_landmark: str | None = None
    summary: str
    vulnerability_flags: list[str] = []
    needs: list[str] = []
    created_at: datetime
