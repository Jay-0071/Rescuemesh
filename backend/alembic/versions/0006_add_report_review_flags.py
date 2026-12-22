"""add review_status and spam_reason to reports

Revision ID: 0006_report_review_flags
Revises: 0005_approval_and_audit
Create Date: 2026-12-23 00:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "0006_report_review_flags"
down_revision: Union[str, Sequence[str], None] = "0005_approval_and_audit"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add review_status and spam_reason columns to reports."""
    op.add_column(
        "reports",
        sa.Column(
            "review_status",
            sa.String(length=32),
            server_default="normal",
            nullable=False,
        ),
    )
    op.add_column(
        "reports",
        sa.Column("spam_reason", sa.String(length=300), nullable=True),
    )
    op.create_index("ix_reports_review_status", "reports", ["review_status"], unique=False)


def downgrade() -> None:
    """Drop review_status and spam_reason columns from reports."""
    op.drop_index("ix_reports_review_status", table_name="reports")
    op.drop_column("reports", "spam_reason")
    op.drop_column("reports", "review_status")
