"""create reports table

Revision ID: 0001_create_reports_table
Revises:
Create Date: 2026-12-22 23:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0001_create_reports_table"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create the reports table for incoming disaster reports."""
    op.create_table(
        "reports",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("client_id", sa.String(length=128), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("type", sa.String(length=64), nullable=False),
        sa.Column("latitude", sa.Float(precision=53), nullable=False),
        sa.Column("longitude", sa.Float(precision=53), nullable=False),
        sa.Column("people_affected", sa.Integer(), nullable=False),
        sa.Column("life_danger", sa.Boolean(), nullable=False),
        sa.Column("captured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_reports_latitude_range"),
        sa.CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_reports_longitude_range"),
        sa.CheckConstraint("people_affected >= 0", name="ck_reports_people_affected_nonneg"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("client_id", name="uq_reports_client_id"),
    )
    op.create_index("ix_reports_client_id", "reports", ["client_id"], unique=True)
    op.create_index(
        "ix_reports_life_danger_received_at",
        "reports",
        ["life_danger", "received_at"],
        unique=False,
    )


def downgrade() -> None:
    """Drop the reports table."""
    op.drop_index("ix_reports_life_danger_received_at", table_name="reports")
    op.drop_index("ix_reports_client_id", table_name="reports")
    op.drop_table("reports")
