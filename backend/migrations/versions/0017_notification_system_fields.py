"""Add category, priority, action_url, event_key, and indexes to notifications."""

from alembic import op
import sqlalchemy as sa


revision = "0017_notification_system"
down_revision = "0016_data_ecosystem"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "notifications",
        sa.Column("category", sa.String(length=40), nullable=False, server_default="system"),
    )
    op.add_column(
        "notifications",
        sa.Column("priority", sa.String(length=20), nullable=False, server_default="normal"),
    )
    op.add_column(
        "notifications",
        sa.Column("action_url", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "notifications",
        sa.Column("event_key", sa.String(length=120), nullable=True),
    )
    op.create_unique_constraint(
        "uq_notifications_user_event_key",
        "notifications",
        ["user_id", "event_key"],
    )
    op.create_index(
        "ix_notifications_user_created",
        "notifications",
        ["user_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_notifications_user_created", table_name="notifications")
    op.drop_constraint("uq_notifications_user_event_key", "notifications", type_="unique")
    op.drop_column("notifications", "event_key")
    op.drop_column("notifications", "action_url")
    op.drop_column("notifications", "priority")
    op.drop_column("notifications", "category")
