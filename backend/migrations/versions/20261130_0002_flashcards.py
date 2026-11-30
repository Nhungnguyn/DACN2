"""Add user-owned flashcard decks, cards, and review history.

Revision ID: 20261130_0002
Revises: 20261127_0001
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261130_0002"
down_revision = "20261127_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "flashcard_decks",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("subject_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("document_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "length(trim(name)) BETWEEN 1 AND 120",
            name="ck_flashcard_decks_name",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="fk_flashcard_decks_user_id_users",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id", "user_id"],
            ["subjects.id", "subjects.user_id"],
            ondelete="RESTRICT",
            name="fk_flashcard_decks_subject_owner",
        ),
        sa.ForeignKeyConstraint(
            ["document_id", "user_id"],
            ["documents.id", "documents.user_id"],
            ondelete="RESTRICT",
            name="fk_flashcard_decks_document_owner",
        ),
        sa.PrimaryKeyConstraint("id", name="flashcard_decks_pkey"),
        sa.UniqueConstraint(
            "id", "user_id", name="uq_flashcard_decks_owner"
        ),
    )
    op.create_index(
        "ix_flashcard_decks_user_subject",
        "flashcard_decks",
        ["user_id", "subject_id"],
    )

    op.create_table(
        "flashcards",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("deck_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("topic", sa.String(length=120), nullable=True),
        sa.Column("source_document_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("source_chunk_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("source_page", sa.Integer(), nullable=True),
        sa.Column(
            "due_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("interval_minutes", sa.Integer(), server_default="0", nullable=False),
        sa.Column("repetitions", sa.Integer(), server_default="0", nullable=False),
        sa.Column("lapses", sa.Integer(), server_default="0", nullable=False),
        sa.Column("version", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "length(trim(question)) BETWEEN 1 AND 2000 "
            "AND length(trim(answer)) BETWEEN 1 AND 6000",
            name="ck_flashcards_content",
        ),
        sa.CheckConstraint(
            "source_page IS NULL OR "
            "(source_page > 0 AND source_document_id IS NOT NULL)",
            name="ck_flashcards_page",
        ),
        sa.CheckConstraint(
            "source_chunk_id IS NULL OR source_document_id IS NOT NULL",
            name="ck_flashcards_chunk",
        ),
        sa.CheckConstraint(
            "interval_minutes >= 0 AND repetitions >= 0 "
            "AND lapses >= 0 AND version >= 0",
            name="ck_flashcards_schedule",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="fk_flashcards_user_id_users",
        ),
        sa.ForeignKeyConstraint(
            ["deck_id", "user_id"],
            ["flashcard_decks.id", "flashcard_decks.user_id"],
            ondelete="CASCADE",
            name="fk_flashcards_deck_owner",
        ),
        sa.ForeignKeyConstraint(
            ["source_document_id", "user_id"],
            ["documents.id", "documents.user_id"],
            ondelete="RESTRICT",
            name="fk_flashcards_source_document_owner",
        ),
        sa.ForeignKeyConstraint(
            ["source_chunk_id"],
            ["document_chunks.id"],
            ondelete="RESTRICT",
            name="fk_flashcards_source_chunk",
        ),
        sa.PrimaryKeyConstraint("id", name="flashcards_pkey"),
        sa.UniqueConstraint("id", "user_id", name="uq_flashcards_owner"),
    )
    op.create_index("ix_flashcards_user_due", "flashcards", ["user_id", "due_at"])
    op.create_index("ix_flashcards_deck", "flashcards", ["deck_id"])

    op.create_table(
        "flashcard_reviews",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("card_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_id", sa.String(length=80), nullable=False),
        sa.Column("rating", sa.String(length=8), nullable=False),
        sa.Column("card_version", sa.Integer(), nullable=False),
        sa.Column("question_snapshot", sa.Text(), nullable=False),
        sa.Column("previous_due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("next_due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("previous_interval_minutes", sa.Integer(), nullable=False),
        sa.Column("interval_minutes", sa.Integer(), nullable=False),
        sa.Column(
            "reviewed_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "rating IN ('again','hard','good','easy')",
            name="ck_flashcard_reviews_rating",
        ),
        sa.CheckConstraint(
            "previous_interval_minutes >= 0 AND interval_minutes >= 0 "
            "AND card_version >= 0",
            name="ck_flashcard_reviews_schedule",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="fk_flashcard_reviews_user_id_users",
        ),
        sa.ForeignKeyConstraint(
            ["card_id", "user_id"],
            ["flashcards.id", "flashcards.user_id"],
            ondelete="CASCADE",
            name="fk_flashcard_reviews_owner",
        ),
        sa.PrimaryKeyConstraint("id", name="flashcard_reviews_pkey"),
        sa.UniqueConstraint(
            "user_id", "request_id", name="uq_flashcard_reviews_request"
        ),
    )
    op.create_index(
        "ix_flashcard_reviews_user_time",
        "flashcard_reviews",
        ["user_id", "reviewed_at"],
    )
    op.create_index(
        "ix_flashcard_reviews_card", "flashcard_reviews", ["card_id"]
    )


def downgrade() -> None:
    raise RuntimeError(
        "Flashcard downgrade is disabled to prevent accidental loss of study data."
    )