"""Add startup_milestones, oauth_connections, external_datasets, and external_records."""

from alembic import op
import sqlalchemy as sa


revision = "0016_data_ecosystem"
down_revision = "0015_investor_workspace"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "startup_milestones",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("startup_id", sa.String(length=36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("founder_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="fundraising"),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("due_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="planned"),
        sa.Column("investor_visible", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "oauth_connections",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("provider", sa.String(length=24), nullable=False),
        sa.Column("provider_user_id", sa.String(length=160), nullable=False),
        sa.Column("provider_email", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("user_id", "provider", name="uq_oauth_user_provider"),
        sa.UniqueConstraint("provider", "provider_user_id", name="uq_oauth_provider_subject"),
    )

    op.create_table(
        "external_datasets",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("source_id", sa.String(length=80), nullable=False, index=True),
        sa.Column("source_name", sa.String(length=160), nullable=False),
        sa.Column("source_url", sa.String(length=512), nullable=False),
        sa.Column("licence", sa.String(length=120), nullable=False),
        sa.Column("attribution", sa.Text(), nullable=False, server_default=""),
        sa.Column("dataset_version", sa.String(length=64), nullable=False, server_default="1.0.0"),
        sa.Column("data_classification", sa.String(length=40), nullable=False, server_default="public_external", index=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="completed"),
        sa.Column("record_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("quality_score", sa.Numeric(5, 2), nullable=True),
        sa.Column("error_summary", sa.Text(), nullable=True),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "external_records",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("dataset_id", sa.String(length=36), sa.ForeignKey("external_datasets.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("source_id", sa.String(length=80), nullable=False, index=True),
        sa.Column("source_name", sa.String(length=160), nullable=False),
        sa.Column("source_url", sa.String(length=512), nullable=False),
        sa.Column("external_record_id", sa.String(length=160), nullable=False, index=True),
        sa.Column("licence", sa.String(length=120), nullable=False),
        sa.Column("dataset_version", sa.String(length=64), nullable=False, server_default="1.0.0"),
        sa.Column("record_type", sa.String(length=40), nullable=False, index=True),
        sa.Column("data_classification", sa.String(length=40), nullable=False, server_default="public_external", index=True),
        sa.Column("name", sa.String(length=200), nullable=False, server_default=""),
        sa.Column("sector", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("stage", sa.String(length=60), nullable=False, server_default=""),
        sa.Column("geography", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("amount_inr", sa.Numeric(20, 2), nullable=True),
        sa.Column("original_amount", sa.Numeric(20, 2), nullable=True),
        sa.Column("original_currency", sa.String(length=12), nullable=True),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("source_id", "external_record_id", "dataset_version", name="uq_ext_record_ver"),
    )


def downgrade() -> None:
    op.drop_table("external_records")
    op.drop_table("external_datasets")
    op.drop_table("oauth_connections")
    op.drop_table("startup_milestones")
