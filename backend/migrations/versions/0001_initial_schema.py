"""Initial relational schema for the platform."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("email", sa.String(320), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(256), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"])
    op.create_table("founder_profiles",
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("display_name", sa.String(120), nullable=False, server_default=""),
        sa.Column("contact_data", postgresql.JSONB(astext_type=sa.Text()), nullable=False,
                  server_default=sa.text("'{}'::jsonb")))
    op.create_table("startups",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("founder_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(160), nullable=False), sa.Column("stage", sa.String(40), nullable=False),
        sa.Column("subsector", sa.String(80), nullable=False),
        sa.Column("geography", sa.String(80), nullable=False, server_default="India"),
        sa.Column("raise_amount", sa.Float()), sa.Column("thesis", sa.Text(), nullable=False, server_default=""),
        sa.Column("profile_visibility", sa.String(20), nullable=False, server_default="private"),
        sa.Column("evidence", postgresql.JSONB(astext_type=sa.Text()), nullable=False,
                  server_default=sa.text("'{}'::jsonb")))
    op.create_index("ix_startups_founder_id", "startups", ["founder_id"])
    op.create_table("funding_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False),
        sa.Column("amount", sa.Float()), sa.Column("currency", sa.String(3), nullable=False, server_default="INR"),
        sa.Column("instrument", sa.String(40), nullable=False),
        sa.Column("announced_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(512), nullable=False),
        sa.Column("verification_status", sa.String(24), nullable=False, server_default="unverified"))
    op.create_index("ix_funding_events_startup_id", "funding_events", ["startup_id"])
    op.create_table("investor_preferences",
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        *[sa.Column(column, postgresql.JSONB(astext_type=sa.Text()), nullable=False,
                    server_default=sa.text(f"'{default}'::jsonb"))
          for column, default in (("stages", "[]"), ("subsectors", "[]"), ("geographies", "[]"), ("thesis_terms", "[]"))],
        sa.Column("ticket_min", sa.Float()), sa.Column("ticket_max", sa.Float()))
    op.create_table("investor_matches",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("investor_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False),
        sa.Column("compatibility_score", sa.Float(), nullable=False),
        sa.Column("criteria", postgresql.JSONB(astext_type=sa.Text()), nullable=False,
                  server_default=sa.text("'{}'::jsonb")),
        sa.Column("reasons", postgresql.JSONB(astext_type=sa.Text()), nullable=False,
                  server_default=sa.text("'[]'::jsonb")),
        sa.Column("computed_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("investor_id", "startup_id", name="uq_investor_startup_match"))
    op.create_index("ix_investor_matches_investor_id", "investor_matches", ["investor_id"])
    op.create_index("ix_investor_matches_startup_id", "investor_matches", ["startup_id"])
    op.create_table("consents",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("purpose", sa.String(80), nullable=False), sa.Column("granted", sa.Boolean(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False))
    op.create_index("ix_consents_user_id", "consents", ["user_id"])
    op.create_table("prediction_jobs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("startup_id", sa.String(36), sa.ForeignKey("startups.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(20), nullable=False), sa.Column("result", postgresql.JSONB(astext_type=sa.Text())),
        sa.Column("error_code", sa.String(80)), sa.Column("created_at", sa.DateTime(timezone=True), nullable=False))
    op.create_index("ix_prediction_jobs_user_id", "prediction_jobs", ["user_id"])
    op.create_index("ix_prediction_jobs_startup_id", "prediction_jobs", ["startup_id"])
    op.create_table("pitch_decks",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("filename", sa.String(255), nullable=False), sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("content_type", sa.String(120), nullable=False), sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(24), nullable=False))
    op.create_index("ix_pitch_decks_user_id", "pitch_decks", ["user_id"])
    op.create_table("notifications",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False), sa.Column("body", sa.Text(), nullable=False, server_default=""),
        sa.Column("read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False))
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])


def downgrade():
    for table in ("notifications", "pitch_decks", "prediction_jobs", "consents",
                  "investor_matches", "investor_preferences", "funding_events", "startups",
                  "founder_profiles", "users"):
        op.drop_table(table)
