"""Add ownership-scoped investor portfolio and activity records."""

from alembic import op
import sqlalchemy as sa


revision = "0005_investor_portfolio"
down_revision = "0004_founder_onboarding"
branch_labels = None
depends_on = None


def _owned_record_table(name, extra_columns):
    op.create_table(
        name,
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("investor_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        *extra_columns,
    )
    op.create_index(f"ix_{name}_investor_id", name, ["investor_id"])


def upgrade():
    _owned_record_table("investor_investment_transactions", [
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False),
        sa.Column("transaction_type", sa.String(24), nullable=False),
        sa.Column("amount", sa.Float(), nullable=False),
        sa.Column("cost_basis", sa.Float(), nullable=True),
        sa.Column("currency", sa.String(3), nullable=False, server_default="INR"),
        sa.Column("transacted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source_note", sa.Text(), nullable=False, server_default=""),
        sa.Column("verification_status", sa.String(24), nullable=False, server_default="unverified"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    ])
    op.create_index("ix_investor_investment_transactions_startup_id", "investor_investment_transactions", ["startup_id"])

    _owned_record_table("investor_valuations", [
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False),
        sa.Column("value", sa.Float(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="INR"),
        sa.Column("valued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source_note", sa.Text(), nullable=False, server_default=""),
        sa.Column("verification_status", sa.String(24), nullable=False, server_default="unverified"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    ])
    op.create_index("ix_investor_valuations_startup_id", "investor_valuations", ["startup_id"])

    _owned_record_table("investor_pipeline_deals", [
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False),
        sa.Column("stage", sa.String(24), nullable=False, server_default="sourced"),
        sa.Column("note", sa.Text(), nullable=False, server_default=""),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("investor_id", "startup_id", name="uq_investor_pipeline_startup"),
    ])
    op.create_index("ix_investor_pipeline_deals_startup_id", "investor_pipeline_deals", ["startup_id"])

    _owned_record_table("investor_watchlist_items", [
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("investor_id", "startup_id", name="uq_investor_watchlist_startup"),
    ])
    op.create_index("ix_investor_watchlist_items_startup_id", "investor_watchlist_items", ["startup_id"])

    _owned_record_table("investor_activity", [
        sa.Column("activity_type", sa.String(40), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False, server_default=""),
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    ])
    op.create_index("ix_investor_activity_startup_id", "investor_activity", ["startup_id"])


def downgrade():
    for name in (
        "investor_activity", "investor_watchlist_items", "investor_pipeline_deals",
        "investor_valuations", "investor_investment_transactions",
    ):
        op.drop_table(name)
