"""Add universal data ingestion jobs, founder transactions, aggregates, and routed entities."""

from alembic import op
import sqlalchemy as sa


revision = "0019_universal_data_ingestion"
down_revision = "0018_founder_ai_agents"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "data_ingestion_jobs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("file_format", sa.String(length=24), nullable=False),
        sa.Column("file_size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("sha256_hash", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("detected_dataset_type", sa.String(length=64), nullable=True),
        sa.Column("recommended_destination", sa.String(length=120), nullable=True),
        sa.Column("selected_dataset_type", sa.String(length=64), nullable=True),
        sa.Column("selected_destination", sa.String(length=120), nullable=True),
        sa.Column("sheet_names", sa.JSON(), nullable=False),
        sa.Column("selected_sheet", sa.String(length=160), nullable=True),
        sa.Column("row_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("valid_row_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("invalid_row_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duplicate_row_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("data_classification", sa.String(length=40), nullable=False, server_default="user_uploaded_unverified"),
        sa.Column("analysis_report", sa.JSON(), nullable=False),
        sa.Column("mapping_override", sa.JSON(), nullable=False),
        sa.Column("import_options", sa.JSON(), nullable=False),
        sa.Column("progress_pct", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("processed_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("result_summary", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_data_ingestion_jobs_user_created", "data_ingestion_jobs", ["user_id", "created_at"])
    op.create_index("ix_data_ingestion_jobs_user_hash", "data_ingestion_jobs", ["user_id", "sha256_hash"])
    op.create_index("ix_data_ingestion_jobs_status", "data_ingestion_jobs", ["status"])

    op.create_table(
        "founder_transactions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("ingestion_job_id", sa.String(length=36), nullable=True),
        sa.Column("source_row_number", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tx_ref", sa.String(length=160), nullable=True),
        sa.Column("tx_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("period_month", sa.String(length=7), nullable=False),
        sa.Column("fiscal_year", sa.String(length=12), nullable=False),
        sa.Column("amount_inr", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("original_amount", sa.Numeric(precision=18, scale=4), nullable=True),
        sa.Column("original_currency", sa.String(length=12), nullable=False, server_default="INR"),
        sa.Column("customer_ref", sa.String(length=160), nullable=True),
        sa.Column("category", sa.String(length=80), nullable=True),
        sa.Column("tx_status", sa.String(length=40), nullable=True),
        sa.Column("data_classification", sa.String(length=40), nullable=False, server_default="user_uploaded_unverified"),
        sa.Column("source_metadata", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ingestion_job_id"], ["data_ingestion_jobs.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_founder_tx_founder_period", "founder_transactions", ["founder_id", "period_month"])
    op.create_index("ix_founder_tx_founder_fy", "founder_transactions", ["founder_id", "fiscal_year"])
    op.create_index("ix_founder_tx_job_id", "founder_transactions", ["ingestion_job_id"])

    op.create_table(
        "founder_transaction_aggregates",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("ingestion_job_id", sa.String(length=36), nullable=False),
        sa.Column("period_month", sa.String(length=7), nullable=False),
        sa.Column("fiscal_year", sa.String(length=12), nullable=False),
        sa.Column("transaction_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_amount_inr", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("avg_amount_inr", sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column("unique_customers", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("data_classification", sa.String(length=40), nullable=False, server_default="user_uploaded_unverified"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ingestion_job_id"], ["data_ingestion_jobs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("founder_id", "ingestion_job_id", "period_month", name="uq_founder_tx_agg_job_period"),
    )
    op.create_index("ix_founder_tx_agg_founder_period", "founder_transaction_aggregates", ["founder_id", "period_month"])
    op.create_index("ix_founder_tx_agg_founder_fy", "founder_transaction_aggregates", ["founder_id", "fiscal_year"])

    op.create_table(
        "founder_data_entities",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("ingestion_job_id", sa.String(length=36), nullable=False),
        sa.Column("entity_type", sa.String(length=48), nullable=False),
        sa.Column("destination_module", sa.String(length=80), nullable=False),
        sa.Column("source_row_number", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("record_date", sa.String(length=32), nullable=True),
        sa.Column("period_month", sa.String(length=7), nullable=True),
        sa.Column("record_key", sa.String(length=160), nullable=True),
        sa.Column("amount_inr", sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column("original_currency", sa.String(length=12), nullable=True),
        sa.Column("normalized_data", sa.JSON(), nullable=False),
        sa.Column("original_data", sa.JSON(), nullable=False),
        sa.Column("data_classification", sa.String(length=40), nullable=False, server_default="user_uploaded_unverified"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["ingestion_job_id"], ["data_ingestion_jobs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_founder_data_entities_founder_type", "founder_data_entities", ["founder_id", "entity_type"])
    op.create_index("ix_founder_data_entities_job_id", "founder_data_entities", ["ingestion_job_id"])
    op.create_index("ix_founder_data_entities_period", "founder_data_entities", ["founder_id", "period_month"])


def downgrade() -> None:
    op.drop_index("ix_founder_data_entities_period", table_name="founder_data_entities")
    op.drop_index("ix_founder_data_entities_job_id", table_name="founder_data_entities")
    op.drop_index("ix_founder_data_entities_founder_type", table_name="founder_data_entities")
    op.drop_table("founder_data_entities")

    op.drop_index("ix_founder_tx_agg_founder_fy", table_name="founder_transaction_aggregates")
    op.drop_index("ix_founder_tx_agg_founder_period", table_name="founder_transaction_aggregates")
    op.drop_table("founder_transaction_aggregates")

    op.drop_index("ix_founder_tx_job_id", table_name="founder_transactions")
    op.drop_index("ix_founder_tx_founder_fy", table_name="founder_transactions")
    op.drop_index("ix_founder_tx_founder_period", table_name="founder_transactions")
    op.drop_table("founder_transactions")

    op.drop_index("ix_data_ingestion_jobs_status", table_name="data_ingestion_jobs")
    op.drop_index("ix_data_ingestion_jobs_user_hash", table_name="data_ingestion_jobs")
    op.drop_index("ix_data_ingestion_jobs_user_created", table_name="data_ingestion_jobs")
    op.drop_table("data_ingestion_jobs")
