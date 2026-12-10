"""Persist investor assistant answers with account ownership and deletion support."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0007_investor_assistant_history"
down_revision = "0006_inr_decimal_units"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "investor_assistant_interactions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("investor_id", sa.String(length=36), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("citations", sa.JSON().with_variant(postgresql.JSONB(), "postgresql"), nullable=False),
        sa.Column("grounding_status", sa.String(length=64), nullable=False),
        sa.Column("provider", sa.String(length=80), nullable=True),
        sa.Column("model", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["investor_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index(
        "ix_investor_assistant_interactions_investor_id",
        "investor_assistant_interactions",
        ["investor_id"],
    )


def downgrade():
    op.drop_index("ix_investor_assistant_interactions_investor_id", table_name="investor_assistant_interactions")
    op.drop_table("investor_assistant_interactions")
