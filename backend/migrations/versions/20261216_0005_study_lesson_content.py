"""Persist generated lesson content with owner-scoped study tasks."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261216_0005"
down_revision = "20261216_0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "study_lesson_contents",
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("content", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(
            ["task_id", "user_id"],
            ["study_tasks.id", "study_tasks.user_id"],
            ondelete="CASCADE",
            name="fk_study_lesson_contents_task_owner",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("task_id"),
        sa.CheckConstraint(
            "jsonb_typeof(content) = 'object'",
            name="ck_study_lesson_contents_object",
        ),
    )
    op.create_index(
        "ix_study_lesson_contents_user_task",
        "study_lesson_contents",
        ["user_id", "task_id"],
    )


def downgrade() -> None:
    raise RuntimeError("Downgrade would delete generated lesson content.")
