"""Store personal study goals separately from existing plans."""
import sqlalchemy as sa
from alembic import op

revision = "20261216_0004"
down_revision = "20261130_0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "study_goals",
        sa.Column("plan_id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("target_score_tenths", sa.Integer(), nullable=False),
        sa.Column("knowledge_level", sa.String(16), nullable=False),
        sa.ForeignKeyConstraint(["plan_id", "user_id"], ["study_plans.id", "study_plans.user_id"],
                                ondelete="CASCADE", name="fk_study_goals_plan_owner"),
        sa.CheckConstraint("target_score_tenths BETWEEN 10 AND 100", name="ck_study_goals_score"),
        sa.CheckConstraint("knowledge_level IN ('foundation','developing','confident')", name="ck_study_goals_level"),
    )


def downgrade() -> None:
    raise RuntimeError("Downgrade would delete persisted study goals.")
