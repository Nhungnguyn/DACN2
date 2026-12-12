from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ChatAskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=4000)
    document_id: UUID | None = None
    subject_id: UUID | None = None
    conversation_id: UUID | None = None

    @model_validator(mode="after")
    def validate_scope(self):
        self.question = self.question.strip()
        if not self.question:
            raise ValueError("Câu hỏi không được để trống.")
        if self.conversation_id is not None:
            if self.document_id is not None or self.subject_id is not None:
                raise ValueError("Tiếp tục hội thoại không nhận scope mới.")
        elif (self.document_id is None) == (self.subject_id is None):
            raise ValueError("Chọn đúng một môn học hoặc một tài liệu.")
        return self


class AIStatusResponse(BaseModel):
    enabled: bool
    configured: bool
    embedding_model: str
    embedding_dimensions: int
    chat_model: str
    message: str
    automatic_indexing: bool = False
    subject_chat: bool = False


class ChatSource(BaseModel):
    chunk_id: UUID
    document_id: UUID
    document_title: str
    page_start: int
    page_end: int


class ChatAskResponse(BaseModel):
    conversation_id: UUID
    answer: str
    citations: list[ChatSource]


class ConversationSummary(BaseModel):
    id: UUID
    title: str
    scope_type: Literal["subject", "document"]
    scope_id: UUID
    scope_label: str
    updated_at: datetime


class ChatMessageResponse(BaseModel):
    id: UUID
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime
    sources: list[ChatSource]


class ConversationHistoryResponse(BaseModel):
    id: UUID
    title: str
    messages: list[ChatMessageResponse]


class EmbeddingIndexResponse(BaseModel):
    document_id: UUID
    chunk_count: int
    embedded_chunk_count: int
    embedding_model: str
    embedding_dimensions: int
