"""Add founder agent runs, founder insights, and conversation/agent metadata on founder assistant."""

from alembic import op
import sqlalchemy as sa


revision = "0018_founder_ai_agents"
down_revision = "0017_notification_system"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "founder_assistant_interactions",
        sa.Column("conversation_id", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "founder_assistant_interactions",
        sa.Column("agent_type", sa.String(length=48), nullable=True),
    )
    op.add_column(
        "founder_assistant_interactions",
        sa.Column("mode", sa.String(length=32), nullable=True),
    )
    op.create_index(
        "ix_founder_assistant_interactions_conversation_id",
        "founder_assistant_interactions",
        ["conversation_id"],
    )
    op.create_index(
        "ix_founder_assistant_interactions_agent_type",
        "founder_assistant_interactions",
        ["agent_type"],
    )

    op.create_table(
        "founder_agent_runs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("agent_type", sa.String(length=48), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("mode", sa.String(length=32), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("structured_result", sa.JSON(), nullable=False),
        sa.Column("citations", sa.JSON(), nullable=False),
        sa.Column("warnings", sa.JSON(), nullable=False),
        sa.Column("source_reference", sa.String(length=255), nullable=True),
        sa.Column("provider", sa.String(length=80), nullable=True),
        sa.Column("model", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_founder_agent_runs_founder_id", "founder_agent_runs", ["founder_id"])
    op.create_index("ix_founder_agent_runs_agent_type", "founder_agent_runs", ["agent_type"])
    op.create_index("ix_founder_agent_runs_status", "founder_agent_runs", ["status"])
    op.create_index(
        "ix_founder_agent_runs_founder_created",
        "founder_agent_runs",
        ["founder_id", "created_at"],
    )

    op.create_table(
        "founder_insights",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("founder_id", sa.String(length=36), nullable=False),
        sa.Column("agent_type", sa.String(length=48), nullable=False),
        sa.Column("insight_key", sa.String(length=120), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False),
        sa.Column("evidence_source", sa.String(length=255), nullable=False),
        sa.Column("metric_value", sa.String(length=64), nullable=True),
        sa.Column("action_url", sa.String(length=255), nullable=True),
        sa.Column("run_id", sa.String(length=36), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["founder_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["run_id"], ["founder_agent_runs.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("founder_id", "insight_key", name="uq_founder_insights_user_key"),
    )
    op.create_index("ix_founder_insights_founder_id", "founder_insights", ["founder_id"])
    op.create_index("ix_founder_insights_agent_type", "founder_insights", ["agent_type"])
    op.create_index("ix_founder_insights_run_id", "founder_insights", ["run_id"])


def downgrade() -> None:
    op.drop_index("ix_founder_insights_run_id", table_name="founder_insights")
    op.drop_index("ix_founder_insights_agent_type", table_name="founder_insights")
    op.drop_index("ix_founder_insights_founder_id", table_name="founder_insights")
    op.drop_table("founder_insights")

    op.drop_index("ix_founder_agent_runs_founder_created", table_name="founder_agent_runs")
    op.drop_index("ix_founder_agent_runs_status", table_name="founder_agent_runs")
    op.drop_index("ix_founder_agent_runs_agent_type", table_name="founder_agent_runs")
    op.drop_index("ix_founder_agent_runs_founder_id", table_name="founder_agent_runs")
    op.drop_table("founder_agent_runs")

    op.drop_index("ix_founder_assistant_interactions_agent_type", table_name="founder_assistant_interactions")
    op.drop_index("ix_founder_assistant_interactions_conversation_id", table_name="founder_assistant_interactions")
    op.drop_column("founder_assistant_interactions", "mode")
    op.drop_column("founder_assistant_interactions", "agent_type")
    op.drop_column("founder_assistant_interactions", "conversation_id")
