from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, PrimaryKeyConstraint, String, Text, UniqueConstraint, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.study import TimestampMixin


class FlashcardDeck(TimestampMixin, Base):
    __tablename__ = "flashcard_decks"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="flashcard_decks_pkey"),
        UniqueConstraint("id", "user_id", name="uq_flashcard_decks_owner"),
        ForeignKeyConstraint(["subject_id", "user_id"], ["subjects.id", "subjects.user_id"], ondelete="RESTRICT", name="fk_flashcard_decks_subject_owner"),
        ForeignKeyConstraint(["document_id", "user_id"], ["documents.id", "documents.user_id"], ondelete="RESTRICT", name="fk_flashcard_decks_document_owner"),
        CheckConstraint("length(trim(name)) BETWEEN 1 AND 120", name="ck_flashcard_decks_name"),
        Index("ix_flashcard_decks_user_subject", "user_id", "subject_id"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE", name="fk_flashcard_decks_user_id_users"), nullable=False)
    subject_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    document_id: Mapped[UUID | None] = mapped_column(Uuid)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")


class Flashcard(TimestampMixin, Base):
    __tablename__ = "flashcards"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="flashcards_pkey"),
        UniqueConstraint("id", "user_id", name="uq_flashcards_owner"),
        ForeignKeyConstraint(["deck_id", "user_id"], ["flashcard_decks.id", "flashcard_decks.user_id"], ondelete="CASCADE", name="fk_flashcards_deck_owner"),
        ForeignKeyConstraint(["source_document_id", "user_id"], ["documents.id", "documents.user_id"], ondelete="RESTRICT", name="fk_flashcards_source_document_owner"),
        CheckConstraint("length(trim(question)) BETWEEN 1 AND 2000 AND length(trim(answer)) BETWEEN 1 AND 6000", name="ck_flashcards_content"),
        CheckConstraint("source_page IS NULL OR (source_page > 0 AND source_document_id IS NOT NULL)", name="ck_flashcards_page"),
        CheckConstraint("source_chunk_id IS NULL OR source_document_id IS NOT NULL", name="ck_flashcards_chunk"),
        CheckConstraint("interval_minutes >= 0 AND repetitions >= 0 AND lapses >= 0 AND version >= 0", name="ck_flashcards_schedule"),
        Index("ix_flashcards_user_due", "user_id", "due_at"),
        Index("ix_flashcards_deck", "deck_id"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE", name="fk_flashcards_user_id_users"), nullable=False)
    deck_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    topic: Mapped[str | None] = mapped_column(String(120))
    source_document_id: Mapped[UUID | None] = mapped_column(Uuid)
    source_chunk_id: Mapped[UUID | None] = mapped_column(Uuid, ForeignKey("document_chunks.id", ondelete="RESTRICT", name="fk_flashcards_source_chunk"))
    source_page: Mapped[int | None] = mapped_column(Integer)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    interval_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    repetitions: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    lapses: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")


class FlashcardReview(Base):
    __tablename__ = "flashcard_reviews"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="flashcard_reviews_pkey"),
        ForeignKeyConstraint(["card_id", "user_id"], ["flashcards.id", "flashcards.user_id"], ondelete="CASCADE", name="fk_flashcard_reviews_owner"),
        UniqueConstraint("user_id", "request_id", name="uq_flashcard_reviews_request"),
        CheckConstraint("rating IN ('again','hard','good','easy')", name="ck_flashcard_reviews_rating"),
        CheckConstraint("previous_interval_minutes >= 0 AND interval_minutes >= 0 AND card_version >= 0", name="ck_flashcard_reviews_schedule"),
        Index("ix_flashcard_reviews_user_time", "user_id", "reviewed_at"),
        Index("ix_flashcard_reviews_card", "card_id"),
    )
    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE", name="fk_flashcard_reviews_user_id_users"), nullable=False)
    card_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    request_id: Mapped[str] = mapped_column(String(80), nullable=False)
    rating: Mapped[str] = mapped_column(String(8), nullable=False)
    card_version: Mapped[int] = mapped_column(Integer, nullable=False)
    question_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
    previous_due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    next_due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    previous_interval_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    interval_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
