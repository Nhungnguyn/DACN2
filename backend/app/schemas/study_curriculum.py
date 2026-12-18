from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, model_validator

from app.schemas.study_plans import Input, PlanInput

Reference = Annotated[int, Field(ge=1, strict=True)]
MAX_MAP_TOPICS = 20
MAX_REDUCE_TOPICS = 12


class CurriculumInput(PlanInput):
    page_start: int = Field(default=1, ge=1, strict=True)
    page_end: int | None = Field(default=None, ge=1, strict=True)

    @model_validator(mode="after")
    def valid_page_range(self):
        if self.page_end is not None and self.page_end < self.page_start:
            raise ValueError("Trang cuối phải từ trang đầu trở đi.")
        return self


class TopicSource(Input):
    chunk_id: UUID
    page_start: Reference
    page_end: Reference
    quote: str = Field(min_length=8, max_length=240)


class TopicEvidence(Input):
    title: str = Field(min_length=1, max_length=120)
    objective: str = Field(min_length=1, max_length=250)
    summary: str = Field(min_length=1, max_length=500)
    concepts: list[str] = Field(min_length=1, max_length=5)
    evidence: list[TopicSource] = Field(min_length=1, max_length=8)


class TopicMapOutput(Input):
    topics: list[TopicEvidence] = Field(min_length=1, max_length=MAX_MAP_TOPICS)


class TopicReduction(Input):
    topics: list[TopicEvidence] = Field(min_length=1, max_length=MAX_REDUCE_TOPICS)


class LessonIdentity(Input):
    title: str = Field(min_length=1, max_length=120)
    kind: Literal["foundation", "core", "review"]
    source_refs: list[Reference] = Field(min_length=1, max_length=16)
    requires: list[Reference] = Field(max_length=4)


class LessonContent(LessonIdentity):
    objective: str = Field(min_length=1, max_length=350)
    explanation: str = Field(min_length=1, max_length=1400)
    concepts: list[str] = Field(min_length=1, max_length=5)
    example: str | None = Field(max_length=480)
    takeaway: str = Field(min_length=1, max_length=340)
    check_question: str = Field(min_length=1, max_length=220)
    check_answer: str = Field(min_length=1, max_length=380)


class LessonBlock(Input):
    type: Literal["heading", "paragraph", "list", "formula", "code", "table", "example",
                  "comparison", "timeline", "question", "summary", "source_reference"]
    text: str | None = Field(default=None, min_length=1, max_length=2400)
    items: list[Annotated[str, Field(min_length=1, max_length=350)]] = Field(default_factory=list, max_length=10)
    rows: list[list[Annotated[str, Field(min_length=1, max_length=240)]]] = Field(default_factory=list, max_length=12)
    refs: list[Reference] = Field(default_factory=list, max_length=4)
    language: str | None = Field(default=None, min_length=1, max_length=40)
    answer: str | None = Field(default=None, min_length=1, max_length=380)
    origin: Literal["pdf", "ai"] | None = None

    @model_validator(mode="after")
    def valid_shape(self):
        if self.type in {"table", "comparison"}:
            if len(self.rows) < 2 or not 2 <= len(self.rows[0]) <= 5 or any(len(row) != len(self.rows[0]) for row in self.rows):
                raise ValueError("Bảng cần hàng tiêu đề và dữ liệu có cùng số cột.")
        elif self.rows:
            raise ValueError("Chỉ bảng hoặc so sánh được chứa hàng dữ liệu.")
        if (self.type in {"list", "timeline"}) != bool(self.items):
            raise ValueError("Danh sách và dòng thời gian cần các mục nội dung.")
        if self.type not in {"table", "comparison", "list", "timeline", "source_reference"} and not (self.text or "").strip():
            raise ValueError("Khối này cần văn bản.")
        if any(not item.strip() for item in self.items) or any(not cell.strip() for row in self.rows for cell in row):
            raise ValueError("Không chấp nhận hàng hoặc mục trống.")
        if self.language and self.type != "code" or self.answer and self.type != "question":
            raise ValueError("Thuộc tính không phù hợp loại khối.")
        if (self.type == "example") != (self.origin is not None):
            raise ValueError("Ví dụ cần ghi rõ xuất xứ.")
        if self.type != "heading" and self.origin != "ai" and not self.refs:
            raise ValueError("Khối nội dung cần nguồn PDF.")
        if self.origin == "ai" and self.refs:
            raise ValueError("Ví dụ tự tạo không được gán trích dẫn PDF.")
        return self


class LessonEvidence(Input):
    ref: Reference
    quote: str = Field(min_length=12, max_length=200)
    page_start: Reference | None = None
    page_end: Reference | None = None


class GroundedEvidence(LessonEvidence):
    page_start: Reference
    page_end: Reference


class GroundedLesson(LessonContent):
    evidence: list[GroundedEvidence] = Field(min_length=1, max_length=4)
    topic_refs: list[Reference] = Field(min_length=1, max_length=4)


class GroundedLessonsOutput(Input):
    lessons: list[GroundedLesson] = Field(min_length=1, max_length=16)


class DynamicGroundedLesson(LessonIdentity):
    blocks: list[LessonBlock] = Field(min_length=1, max_length=14)
    evidence: list[GroundedEvidence] = Field(min_length=1, max_length=4)
    topic_refs: list[Reference] = Field(min_length=1, max_length=4)


class DynamicLessonsOutput(Input):
    lessons: list[DynamicGroundedLesson] = Field(min_length=1, max_length=16)


class SinglePassTopic(Input):
    title: str = Field(min_length=1, max_length=120)
    summary: str = Field(min_length=1, max_length=500)
    concepts: list[str] = Field(min_length=1, max_length=5)
    evidence: list[GroundedEvidence] = Field(min_length=1, max_length=4)


class SourcePage(Input):
    document_id: UUID
    page_start: int
    page_end: int


class DynamicSingleOutput(DynamicLessonsOutput):
    topics: list[SinglePassTopic] = Field(min_length=1, max_length=16)


class LessonView(LessonIdentity):
    objective: str | None = None
    explanation: str | None = None
    concepts: list[str] = Field(default_factory=list)
    example: str | None = None
    takeaway: str | None = None
    check_question: str | None = None
    check_answer: str | None = None
    blocks: list[LessonBlock] = Field(default_factory=list)
    sources: list[SourcePage]
    evidence: list[LessonEvidence] = Field(default_factory=list)
    topic_refs: list[Reference] = Field(default_factory=list)
    minutes: int
    scheduled_for: date | None


class LessonPrerequisite(Input):
    task_id: UUID
    title: str
    completed: bool


class LessonDetail(LessonView):
    prerequisites: list[LessonPrerequisite]
    requires_quiz: bool = False
    quiz_attempts: int = 0
    quiz_correct: int = 0
    quiz_answered: int = 0
    review_needed: bool = False


class DraftLessonView(LessonView):
    lesson_number: Reference


class VerifiedTopicView(TopicEvidence):
    topic_number: Reference


class LessonEdit(Input):
    title: str = Field(min_length=1, max_length=120)
    minutes: int = Field(ge=1, le=25, strict=True)


class LessonContentUpdate(Input):
    objective: str | None = Field(default=None, min_length=1, max_length=350)
    explanation: str | None = Field(default=None, min_length=1, max_length=1400)
    concepts: list[str] | None = Field(default=None, min_length=1, max_length=5)
    example: str | None = Field(default=None, max_length=480)
    takeaway: str | None = Field(default=None, min_length=1, max_length=340)
    check_question: str | None = Field(default=None, min_length=1, max_length=220)
    check_answer: str | None = Field(default=None, min_length=1, max_length=380)

    @model_validator(mode="after")
    def contains_updates(self):
        if not self.model_fields_set:
            raise ValueError("Cần ít nhất một nội dung bài học để cập nhật.")
        return self


class CurriculumEdits(Input):
    lessons: list[LessonEdit] = Field(min_length=1, max_length=16)
    order: list[Reference] | None = Field(default=None, min_length=1, max_length=16)


class CurriculumQuote(Input):
    draft_id: UUID
    scope_digest: str
    document_title: str
    page_start: int
    page_end: int
    text_pages: list[int]
    optional_pages: list[int] = Field(default_factory=list)
    chunks: int
    input_utf8_bytes: int
    maximum_input_utf8_bytes: int
    maximum_output_tokens: int
    estimated_input_tokens: int
    maximum_output_token_budget: int
    map_batches: int
    reduce_calls: int
    generation_calls: int
    embedding_calls: int
    model: str
    approved: bool


class CurriculumAdvance(Input):
    expected_successful_calls: int = Field(ge=0, strict=True)
    confirm_topics: bool = Field(default=False, strict=True)
    priority_topics: list[Reference] = Field(default_factory=list, max_length=16)


class ValidationIssue(Input):
    code: Literal["invalid_json", "invalid_structure", "missing_field", "unknown_chunk", "invalid_page",
                  "source_mismatch", "missing_topic", "insufficient_detail", "invalid_prerequisite"]
    lesson: int | None = None
    topic: int | None = None
    field: str | None = None


class CurriculumValidation(Input):
    stage: Literal["map", "reduce", "lesson"]
    valid_lessons: list[int] = Field(default_factory=list)
    issues: list[ValidationIssue] = Field(default_factory=list)


class CurriculumDraft(Input):
    id: UUID
    status: Literal["analyzing", "completed", "failed"]
    error: str | None
    plan_id: UUID | None
    phase: Literal["map", "reduce", "lesson", "complete", "interrupted"]
    completed_batches: int
    total_batches: int
    successful_calls: int
    maximum_calls: int
    in_flight: bool
    lessons: list[DraftLessonView]
    topics: list[VerifiedTopicView] = Field(default_factory=list)
    priority_topics: list[Reference] = Field(default_factory=list)
    validation: CurriculumValidation | None = None
