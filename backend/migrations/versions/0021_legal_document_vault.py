"""Add Legal Document Vault tables: legal_documents, legal_document_shares, legal_document_audit_logs."""

from alembic import op
import sqlalchemy as sa


revision = "0021_legal_document_vault"
down_revision = "0020_founder_investor_link"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "legal_documents",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("startup_id", sa.String(length=36), nullable=True),
        sa.Column("category", sa.String(length=48), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sha256_hash", sa.String(length=64), nullable=False),
        sa.Column("verification_status", sa.String(length=24), nullable=False, server_default="self_reported"),
        sa.Column("visibility", sa.String(length=24), nullable=False, server_default="private"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["startup_id"], ["startups.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_legal_documents_founder_id", "legal_documents", ["founder_id"])
    op.create_index("ix_legal_documents_category", "legal_documents", ["founder_id", "category"])

    op.create_table(
        "legal_document_shares",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("document_id", sa.String(length=36), nullable=False),
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("investor_id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["document_id"], ["legal_documents.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["investor_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("document_id", "investor_id", name="uq_legal_doc_share_pair"),
    )
    op.create_index("ix_legal_doc_shares_investor_id", "legal_document_shares", ["investor_id"])

    op.create_table(
        "legal_document_audit_logs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("document_id", sa.String(length=36), nullable=True),
        sa.Column("actor_user_id", sa.String(length=36), nullable=True),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("target_user_id", sa.String(length=36), nullable=True),
        sa.Column("detail", sa.String(length=300), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["document_id"], ["legal_documents.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_legal_doc_audit_doc_created", "legal_document_audit_logs", ["document_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_legal_doc_audit_doc_created", table_name="legal_document_audit_logs")
    op.drop_table("legal_document_audit_logs")
    op.drop_index("ix_legal_doc_shares_investor_id", table_name="legal_document_shares")
    op.drop_table("legal_document_shares")
    op.drop_index("ix_legal_documents_category", table_name="legal_documents")
    op.drop_index("ix_legal_documents_founder_id", table_name="legal_documents")
    op.drop_table("legal_documents")
