from datetime import datetime
from typing import TYPE_CHECKING
import uuid

from sqlalchemy import Boolean, CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.claim import Claim
    from app.models.incident import Incident


class Report(Base):
    """Original incoming emergency report stored unchanged for triage."""

    __tablename__ = "reports"
    __table_args__ = (
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_reports_latitude_range"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_reports_longitude_range"),
        CheckConstraint("people_affected >= 0", name="ck_reports_people_affected_nonneg"),
        Index("ix_reports_life_danger_received_at", "life_danger", "received_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    client_id: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    incident_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True, index=True
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    type: Mapped[str] = mapped_column(String(64), nullable=False)
    latitude: Mapped[float] = mapped_column(Float(precision=53), nullable=False)
    longitude: Mapped[float] = mapped_column(Float(precision=53), nullable=False)
    people_affected: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    life_danger: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    extraction_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending_manual", index=True
    )
    extraction_error: Mapped[str | None] = mapped_column(String(300), nullable=True)
    review_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="normal", index=True
    )
    spam_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)

    incident: Mapped["Incident | None"] = relationship("Incident", back_populates="reports")
    claims: Mapped[list["Claim"]] = relationship(
        "Claim", back_populates="report", order_by="Claim.created_at.desc()"
    )
