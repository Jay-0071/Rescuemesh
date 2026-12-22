"""add claims table and extraction status columns on reports

Revision ID: 0004_claims_extraction
Revises: 0003_add_score_history
Create Date: 2026-12-23 00:05:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0004_claims_extraction"
down_revision: Union[str, Sequence[str], None] = "0003_add_score_history"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add extraction queue fields to reports and create claims table."""
    op.add_column(
        "reports",
        sa.Column(
            "extraction_status",
            sa.String(length=32),
            server_default="pending_manual",
            nullable=False,
        ),
    )
    op.add_column(
        "reports",
        sa.Column("extraction_error", sa.String(length=300), nullable=True),
    )
    op.create_index("ix_reports_extraction_status", "reports", ["extraction_status"], unique=False)

    op.create_table(
        "claims",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("report_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("source", sa.String(length=32), nullable=False),
        sa.Column("model_name", sa.String(length=128), nullable=True),
        sa.Column("incident_type", sa.String(length=64), nullable=False),
        sa.Column("language", sa.String(length=16), nullable=False),
        sa.Column("life_threat_signal", sa.Boolean(), nullable=False),
        sa.Column("people_affected_estimate", sa.Integer(), nullable=True),
        sa.Column("location_landmark", sa.String(length=200), nullable=True),
        sa.Column("summary", sa.String(length=300), nullable=False),
        sa.Column("vulnerability_flags", sa.JSON(), nullable=False),
        sa.Column("needs", sa.JSON(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["report_id"], ["reports.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_claims_report_id", "claims", ["report_id"], unique=False)


def downgrade() -> None:
    """Drop claims table and extraction status columns."""
    op.drop_index("ix_claims_report_id", table_name="claims")
    op.drop_table("claims")
    op.drop_index("ix_reports_extraction_status", table_name="reports")
    op.drop_column("reports", "extraction_error")
    op.drop_column("reports", "extraction_status")
