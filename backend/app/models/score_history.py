from datetime import datetime, timezone
from typing import TYPE_CHECKING
import uuid

from sqlalchemy import DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.incident import Incident


class ScoreHistory(Base):
    """Audit trail of confidence and priority score calculations for an incident."""

    __tablename__ = "score_history"
    __table_args__ = (
        Index("ix_score_history_incident_id_created_at", "incident_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    incident_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    formula_version: Mapped[str] = mapped_column(String(32), nullable=False)
    trigger: Mapped[str] = mapped_column(String(64), nullable=False)
    confidence_inputs: Mapped[dict[str, object]] = mapped_column(JSON, nullable=False)
    confidence_base: Mapped[float] = mapped_column(Float(precision=53), nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float(precision=53), nullable=False)
    confidence_reason: Mapped[str] = mapped_column(Text, nullable=False)
    priority_inputs: Mapped[dict[str, object]] = mapped_column(JSON, nullable=False)
    priority_tier: Mapped[int] = mapped_column(Integer, nullable=False)
    priority_score: Mapped[float] = mapped_column(Float(precision=53), nullable=False)
    priority_reason: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
    )

    incident: Mapped["Incident"] = relationship("Incident", back_populates="score_history")
