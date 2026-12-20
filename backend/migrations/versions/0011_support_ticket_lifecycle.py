"""Add support ticket lifecycle timestamps and persistent event history."""

from alembic import op
import sqlalchemy as sa


revision = "0011_support_ticket_lifecycle"
down_revision = "0010_founder_document_shares"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("support_tickets", sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE support_tickets SET updated_at = created_at WHERE updated_at IS NULL")
    op.alter_column(
        "support_tickets", "updated_at", existing_type=sa.DateTime(timezone=True),
        nullable=False, server_default=sa.func.now(),
    )
    op.create_table(
        "support_ticket_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("ticket_id", sa.String(36), nullable=False),
        sa.Column("actor_user_id", sa.String(36), nullable=True),
        sa.Column("event_type", sa.String(24), nullable=False),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("previous_status", sa.String(24), nullable=True),
        sa.Column("new_status", sa.String(24), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["ticket_id"], ["support_tickets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_support_ticket_events_ticket_id", "support_ticket_events", ["ticket_id"])
    op.create_index("ix_support_ticket_events_actor_user_id", "support_ticket_events", ["actor_user_id"])


def downgrade():
    op.drop_index("ix_support_ticket_events_actor_user_id", table_name="support_ticket_events")
    op.drop_index("ix_support_ticket_events_ticket_id", table_name="support_ticket_events")
    op.drop_table("support_ticket_events")
    op.drop_column("support_tickets", "updated_at")
