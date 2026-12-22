"""add incidents and report_links tables

Revision ID: 0002_add_incidents_and_report_links
Revises: 0001_create_reports_table
Create Date: 2026-12-22 23:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0002_incidents_and_links"
down_revision: Union[str, Sequence[str], None] = "0001_create_reports_table"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create incidents and report_links tables and link reports to incidents."""
    op.create_table(
        "incidents",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("primary_type", sa.String(length=64), nullable=False),
        sa.Column("tier", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("centroid_latitude", sa.Float(precision=53), nullable=False),
        sa.Column("centroid_longitude", sa.Float(precision=53), nullable=False),
        sa.Column("estimated_people_affected", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("tier IN (1, 2)", name="ck_incidents_tier_valid"),
        sa.CheckConstraint("centroid_latitude >= -90 AND centroid_latitude <= 90", name="ck_incidents_lat_range"),
        sa.CheckConstraint("centroid_longitude >= -180 AND centroid_longitude <= 180", name="ck_incidents_lon_range"),
        sa.CheckConstraint("estimated_people_affected >= 0", name="ck_incidents_people_nonneg"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_incidents_status_tier_updated",
        "incidents",
        ["status", "tier", "updated_at"],
        unique=False,
    )

    op.add_column("reports", sa.Column("incident_id", sa.Uuid(as_uuid=True), nullable=True))
    op.create_index("ix_reports_incident_id", "reports", ["incident_id"], unique=False)
    op.create_foreign_key(
        "fk_reports_incident_id_incidents",
        "reports",
        "incidents",
        ["incident_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "report_links",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("source_report_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("target_report_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("incident_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("link_type", sa.String(length=32), nullable=False),
        sa.Column("method", sa.String(length=64), nullable=False),
        sa.Column("distance_meters", sa.Float(precision=53), nullable=True),
        sa.Column("time_diff_seconds", sa.Float(precision=53), nullable=True),
        sa.Column("semantic_similarity", sa.Float(precision=53), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["incident_id"], ["incidents.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["source_report_id"], ["reports.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["target_report_id"], ["reports.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_report_links_source_report_id", "report_links", ["source_report_id"], unique=False)
    op.create_index("ix_report_links_target_report_id", "report_links", ["target_report_id"], unique=False)
    op.create_index("ix_report_links_incident_id", "report_links", ["incident_id"], unique=False)


def downgrade() -> None:
    """Drop report_links, reports.incident_id, and incidents."""
    op.drop_index("ix_report_links_incident_id", table_name="report_links")
    op.drop_index("ix_report_links_target_report_id", table_name="report_links")
    op.drop_index("ix_report_links_source_report_id", table_name="report_links")
    op.drop_table("report_links")

    op.drop_constraint("fk_reports_incident_id_incidents", "reports", type_="foreignkey")
    op.drop_index("ix_reports_incident_id", table_name="reports")
    op.drop_column("reports", "incident_id")

    op.drop_index("ix_incidents_status_tier_updated", table_name="incidents")
    op.drop_table("incidents")
