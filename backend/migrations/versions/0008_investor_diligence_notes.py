"""Add investor-private diligence notes scoped to consented public startups."""

from alembic import op
import sqlalchemy as sa


revision = "0008_investor_diligence_notes"
down_revision = "0007_investor_assistant_history"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "investor_diligence_notes",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("investor_id", sa.String(length=36), nullable=False),
        sa.Column("startup_id", sa.String(length=36), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["investor_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["startup_id"], ["startups.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_investor_diligence_notes_investor_id", "investor_diligence_notes", ["investor_id"])
    op.create_index("ix_investor_diligence_notes_startup_id", "investor_diligence_notes", ["startup_id"])


def downgrade():
    op.drop_index("ix_investor_diligence_notes_startup_id", table_name="investor_diligence_notes")
    op.drop_index("ix_investor_diligence_notes_investor_id", table_name="investor_diligence_notes")
    op.drop_table("investor_diligence_notes")
