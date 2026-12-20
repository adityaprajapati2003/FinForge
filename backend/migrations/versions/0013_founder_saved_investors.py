"""Persist founder-owned saved investor selections."""

from alembic import op
import sqlalchemy as sa


revision = "0013_founder_saved"
down_revision = "0012_founder_assistant"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "founder_saved_investors",
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("investor_id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["investor_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("founder_id", "investor_id"),
    )
    op.create_index("ix_founder_saved_investors_investor_id", "founder_saved_investors", ["investor_id"])


def downgrade():
    op.drop_index("ix_founder_saved_investors_investor_id", table_name="founder_saved_investors")
    op.drop_table("founder_saved_investors")
