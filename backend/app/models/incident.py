from datetime import datetime
from typing import TYPE_CHECKING
import uuid

from sqlalchemy import CheckConstraint, DateTime, Float, Index, Integer, String, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.report import Report
    from app.models.score_history import ScoreHistory


class Incident(Base):
    """Unified disaster incident grouping one or more related reports."""

    __tablename__ = "incidents"
    __table_args__ = (
        CheckConstraint("tier IN (1, 2)", name="ck_incidents_tier_valid"),
        CheckConstraint("centroid_latitude >= -90 AND centroid_latitude <= 90", name="ck_incidents_lat_range"),
        CheckConstraint("centroid_longitude >= -180 AND centroid_longitude <= 180", name="ck_incidents_lon_range"),
        CheckConstraint("estimated_people_affected >= 0", name="ck_incidents_people_nonneg"),
        Index("ix_incidents_status_tier_updated", "status", "tier", "updated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    primary_type: Mapped[str] = mapped_column(String(64), nullable=False)
    tier: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="open")
    centroid_latitude: Mapped[float] = mapped_column(Float(precision=53), nullable=False)
    centroid_longitude: Mapped[float] = mapped_column(Float(precision=53), nullable=False)
    estimated_people_affected: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    confidence_score: Mapped[float] = mapped_column(Float(precision=53), nullable=False, default=0.0)
    priority_score: Mapped[float] = mapped_column(Float(precision=53), nullable=False, default=0.0)
    confidence_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    priority_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    reports: Mapped[list["Report"]] = relationship("Report", back_populates="incident")
    score_history: Mapped[list["ScoreHistory"]] = relationship("ScoreHistory", back_populates="incident")
