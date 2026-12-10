"""Use decimal INR columns and flag ambiguous historical startup raises."""

from alembic import op
import sqlalchemy as sa


revision = "0006_inr_decimal_units"
down_revision = "0005_investor_portfolio"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("startups", sa.Column("raise_amount_original", sa.Numeric(20, 8), nullable=True))
    op.add_column("startups", sa.Column("raise_amount_original_unit", sa.String(20), nullable=True))
    # Historical raise_amount had no unit column. Preserve its exact available value
    # and keep it out of public comparisons until the founder confirms a unit.
    op.execute(sa.text("UPDATE startups SET raise_amount_original = raise_amount, raise_amount_original_unit = 'REVIEW_REQUIRED', raise_amount = NULL WHERE raise_amount IS NOT NULL"))
    op.alter_column("startups", "raise_amount", type_=sa.Numeric(20, 2), existing_type=sa.Float(), existing_nullable=True)
    op.alter_column("investor_preferences", "ticket_min", type_=sa.Numeric(20, 2), existing_type=sa.Float(), existing_nullable=True)
    op.alter_column("investor_preferences", "ticket_max", type_=sa.Numeric(20, 2), existing_type=sa.Float(), existing_nullable=True)
    op.alter_column("investor_investment_transactions", "amount", type_=sa.Numeric(20, 2), existing_type=sa.Float(), existing_nullable=False)
    op.alter_column("investor_investment_transactions", "cost_basis", type_=sa.Numeric(20, 2), existing_type=sa.Float(), existing_nullable=True)
    op.alter_column("investor_valuations", "value", type_=sa.Numeric(20, 2), existing_type=sa.Float(), existing_nullable=False)


def downgrade():
    raise RuntimeError("This migration preserves ambiguous legacy raises in audit columns; downgrade requires a reviewed data export and must not discard them.")
