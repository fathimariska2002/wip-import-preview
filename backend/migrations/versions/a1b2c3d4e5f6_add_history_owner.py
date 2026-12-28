"""add owner to validation history and activity logs

Revision ID: a1b2c3d4e5f6
Revises: ee8e61f0f682
"""
from alembic import op
import sqlalchemy as sa

revision = "a1b2c3d4e5f6"
down_revision = "ee8e61f0f682"
branch_labels = None
depends_on = None

TABLES = ("validation_history", "activity_logs")


def upgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table) as batch:
            batch.add_column(sa.Column("admin_id", sa.Integer(), nullable=True))
            batch.create_foreign_key(f"fk_{table}_admin_id", "admins", ["admin_id"], ["id"])
            batch.create_index(f"ix_{table}_admin_id", ["admin_id"])
            batch.alter_column("created_at", server_default=sa.func.now())


def downgrade() -> None:
    for table in TABLES:
        with op.batch_alter_table(table) as batch:
            batch.drop_index(f"ix_{table}_admin_id")
            batch.drop_constraint(f"fk_{table}_admin_id", type_="foreignkey")
            batch.drop_column("admin_id")
