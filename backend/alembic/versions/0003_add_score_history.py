"""add score_history table and incident score columns

Revision ID: 0003_add_score_history
Revises: 0002_incidents_and_links
Create Date: 2026-12-22 23:55:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0003_add_score_history"
down_revision: Union[str, Sequence[str], None] = "0002_incidents_and_links"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add incident score summary columns and score_history audit table."""
    op.add_column(
        "incidents",
        sa.Column("confidence_score", sa.Float(precision=53), server_default="0.0", nullable=False),
    )
    op.add_column(
        "incidents",
        sa.Column("priority_score", sa.Float(precision=53), server_default="0.0", nullable=False),
    )
    op.add_column(
        "incidents",
        sa.Column("confidence_reason", sa.Text(), server_default="", nullable=False),
    )
    op.add_column(
        "incidents",
        sa.Column("priority_reason", sa.Text(), server_default="", nullable=False),
    )

    op.create_table(
        "score_history",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("incident_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("formula_version", sa.String(length=32), nullable=False),
        sa.Column("trigger", sa.String(length=64), nullable=False),
        sa.Column("confidence_inputs", sa.JSON(), nullable=False),
        sa.Column("confidence_base", sa.Float(precision=53), nullable=False),
        sa.Column("confidence_score", sa.Float(precision=53), nullable=False),
        sa.Column("confidence_reason", sa.Text(), nullable=False),
        sa.Column("priority_inputs", sa.JSON(), nullable=False),
        sa.Column("priority_tier", sa.Integer(), nullable=False),
        sa.Column("priority_score", sa.Float(precision=53), nullable=False),
        sa.Column("priority_reason", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["incident_id"], ["incidents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_score_history_incident_id",
        "score_history",
        ["incident_id"],
        unique=False,
    )
    op.create_index(
        "ix_score_history_incident_id_created_at",
        "score_history",
        ["incident_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    """Drop score_history and score summary columns from incidents."""
    op.drop_index("ix_score_history_incident_id_created_at", table_name="score_history")
    op.drop_index("ix_score_history_incident_id", table_name="score_history")
    op.drop_table("score_history")

    op.drop_column("incidents", "priority_reason")
    op.drop_column("incidents", "confidence_reason")
    op.drop_column("incidents", "priority_score")
    op.drop_column("incidents", "confidence_score")
