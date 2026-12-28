from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.claim import ReportType


class LoginRequest(BaseModel):
    """Operator sign-in credentials."""

    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class UserRead(BaseModel):
    """Authenticated user profile."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str
    full_name: str
    role: str
    is_active: bool


class LoginResponse(BaseModel):
    """Token response returned on successful login."""

    access_token: str
    token_type: str = "bearer"
    user: UserRead


class ResourceCreate(BaseModel):
    """Payload to register a rescue/relief team."""

    name: str = Field(min_length=1, max_length=120)
    team_type: str = Field(min_length=1, max_length=64)
    capabilities: list[ReportType | str] = Field(min_length=1)
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    is_available: bool = True
    notes: str | None = Field(default=None, max_length=400)


class ResourceRead(BaseModel):
    """Serialized team/resource status."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    team_type: str
    capabilities: list[str]
    latitude: float
    longitude: float
    is_available: bool
    status: str
    notes: str | None = None
    created_at: datetime
    updated_at: datetime


class RecommendRequest(BaseModel):
    """Request to generate distance-based team suggestions for an incident."""

    incident_id: uuid.UUID
    limit: int = Field(default=3, ge=1, le=10)


class ApproveRequest(BaseModel):
    """Explicit human operator approval with mandatory access confirmation."""

    access_confirmed: bool
    note: str | None = Field(default=None, max_length=400)


class RejectRequest(BaseModel):
    """Optional rejection note when declining a suggested team."""

    note: str | None = Field(default=None, max_length=400)


class CompleteRequest(BaseModel):
    """Optional completion note when releasing a dispatched team."""

    note: str | None = Field(default=None, max_length=400)


class AssignmentRead(BaseModel):
    """Resource recommendation/approval with embedded team summary."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    incident_id: uuid.UUID
    resource_id: uuid.UUID
    resource_name: str
    team_type: str
    status: str
    distance_meters: float
    reason: str
    access_confirmed: bool
    recommended_by: str
    approved_by_user_id: uuid.UUID | None = None
    decision_note: str | None = None
    created_at: datetime
    decided_at: datetime | None = None


class AuditLogRead(BaseModel):
    """Audit trail entry showing who performed an action and when."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    actor_user_id: uuid.UUID | None = None
    actor_username: str
    action: str
    entity_type: str
    entity_id: str
    details: dict[str, object]
    created_at: datetime
