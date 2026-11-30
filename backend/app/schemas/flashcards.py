from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class DeckCreate(InputModel):
    subject_id: UUID
    document_id: UUID | None = None
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)


class DeckUpdate(InputModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)


class DeckResponse(DeckCreate):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    created_at: datetime
    updated_at: datetime
    card_count: int = 0
    due_count: int = 0


class CardInput(InputModel):
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(min_length=1, max_length=6000)
    topic: str | None = Field(default=None, max_length=120)
    source_document_id: UUID | None = None
    source_chunk_id: UUID | None = None
    source_page: int | None = Field(default=None, ge=1, strict=True)

    @model_validator(mode="after")
    def source_consistency(self):
        if (self.source_page is not None or self.source_chunk_id is not None) and self.source_document_id is None:
            raise ValueError("Trang/đoạn nguồn phải đi kèm tài liệu nguồn.")
        return self


class CardUpdate(CardInput):
    expected_version: int = Field(ge=0, strict=True)


class CardResponse(CardInput):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    deck_id: UUID
    due_at: datetime
    interval_minutes: int
    repetitions: int
    lapses: int
    version: int
    created_at: datetime
    updated_at: datetime


Rating = Literal["again", "hard", "good", "easy"]


class ReviewInput(InputModel):
    rating: Rating
    expected_version: int = Field(ge=0, strict=True)
    request_id: str = Field(min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")


class ReviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    card_id: UUID
    rating: Rating
    card_version: int
    question_snapshot: str
    previous_due_at: datetime
    next_due_at: datetime
    interval_minutes: int
    reviewed_at: datetime


class SuggestionRequest(InputModel):
    count: int = Field(default=3, ge=1, le=5, strict=True)


class AISuggestedCard(InputModel):
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(min_length=1, max_length=6000)
    topic: str | None = Field(default=None, max_length=120)
    chunk_id: UUID


class AISuggestionBatch(InputModel):
    cards: list[AISuggestedCard] = Field(max_length=5)


class SuggestionResponse(BaseModel):
    cards: list[CardInput]
    message: str


class FlashcardStatus(BaseModel):
    enabled: bool
    ai_suggestions_enabled: bool
    message: str


class WeaknessGroup(BaseModel):
    subject_id: UUID
    subject_name: str
    document_id: UUID
    document_title: str
    source_page: int | None
    answered: int
    correct: int
    incorrect: int
    accuracy: float
    sufficient_data: bool
    needs_review: bool
    suggested_cards: list[CardResponse]


class WeaknessResponse(BaseModel):
    attempt_count: int
    total_correct: int
    total_incorrect: int
    analyzed_attempts: int
    skipped_answer_entries: int
    attempts_without_details: int
    groups: list[WeaknessGroup]
    notes: list[str]
