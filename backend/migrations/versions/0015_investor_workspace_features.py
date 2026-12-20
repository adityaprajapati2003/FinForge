"""Add investor document analyses, saved reports, multi-doc uploads, and assistant conversation_id."""

from alembic import op
import sqlalchemy as sa


revision = "0015_investor_workspace"
down_revision = "0014_user_token_version"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "investor_assistant_interactions",
        sa.Column("conversation_id", sa.String(length=64), nullable=True),
    )
    op.create_index(
        "ix_investor_assistant_interactions_conversation_id",
        "investor_assistant_interactions",
        ["conversation_id"],
    )

    op.create_table(
        "investor_document_analyses",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("input_mode", sa.String(length=24), nullable=False, server_default="upload"),
        sa.Column("filename", sa.String(length=255), nullable=True),
        sa.Column("storage_key", sa.String(length=512), nullable=True),
        sa.Column("content_type", sa.String(length=120), nullable=True),
        sa.Column("size_bytes", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="queued", index=True),
        sa.Column("extracted_text", sa.Text(), nullable=True),
        sa.Column("result", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("provider", sa.String(length=80), nullable=True),
        sa.Column("model", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "investor_saved_reports",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("analysis_id", sa.String(length=36), sa.ForeignKey("investor_document_analyses.id", ondelete="SET NULL"), nullable=True, index=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("company_name", sa.String(length=160), nullable=False, server_default="Uploaded Startup"),
        sa.Column("report_data", sa.JSON(), nullable=False),
        sa.Column("pdf_storage_key", sa.String(length=512), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "investor_uploaded_documents",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="company_details", index=True),
        sa.Column("company_name", sa.String(length=160), nullable=False, server_default=""),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("investor_uploaded_documents")
    op.drop_table("investor_saved_reports")
    op.drop_table("investor_document_analyses")
    op.drop_index("ix_investor_assistant_interactions_conversation_id", table_name="investor_assistant_interactions")
    op.drop_column("investor_assistant_interactions", "conversation_id")
