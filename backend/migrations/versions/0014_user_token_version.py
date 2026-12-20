"""Add token_version column to users for JWT revocation."""

from alembic import op
import sqlalchemy as sa


revision = "0014_user_token_version"
down_revision = "0013_founder_saved"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("token_version", sa.Integer(), nullable=False, server_default="1"),
    )


def downgrade() -> None:
    op.drop_column("users", "token_version")
