"""Persist the mandatory founder startup-idea PDF."""

from alembic import op
import sqlalchemy as sa

revision = "0004_founder_onboarding"
down_revision = "0003_support_tickets"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "startup_idea_documents",
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("content_type", sa.String(120), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("startup_idea_documents")
