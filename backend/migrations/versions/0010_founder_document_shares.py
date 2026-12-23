"""Add founder-controlled investor document shares."""

from alembic import op
import sqlalchemy as sa


revision = "0010_founder_document_shares"
down_revision = "0009_investor_prefs_email_verify"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "founder_document_shares",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("founder_id", sa.String(36), nullable=False),
        sa.Column("investor_id", sa.String(36), nullable=False),
        sa.Column("document_type", sa.String(24), nullable=False),
        sa.Column("document_id", sa.String(36), nullable=False),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["investor_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_founder_document_shares_founder_id", "founder_document_shares", ["founder_id"])
    op.create_index("ix_founder_document_shares_investor_id", "founder_document_shares", ["investor_id"])
    op.create_index("ix_founder_document_shares_document_id", "founder_document_shares", ["document_id"])


def downgrade():
    op.drop_index("ix_founder_document_shares_document_id", table_name="founder_document_shares")
    op.drop_index("ix_founder_document_shares_investor_id", table_name="founder_document_shares")
    op.drop_index("ix_founder_document_shares_founder_id", table_name="founder_document_shares")
    op.drop_table("founder_document_shares")
