from datetime import date, datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator

Activity = Literal["read_pdf","quiz","flashcard","review_wrong"]
TaskStatus = Literal["not_started","in_progress","completed","missed"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid",str_strip_whitespace=True)


class AdaptationApproval(Input):
    fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")


class StudyGoalInput(Input):
    model_config = ConfigDict(from_attributes=True)
    target_score_tenths: int = Field(ge=10, le=100, strict=True)
    knowledge_level: Literal["foundation", "developing", "confident"]


class PlanInput(Input):
    title: str = Field(min_length=1,max_length=160)
    subject_id: UUID
    exam_date: date
    daily_minutes: int = Field(ge=1,le=480,strict=True)
    timezone: str = Field(min_length=1,max_length=64)
    document_ids: list[UUID] = Field(min_length=1,max_length=20)
    goal: StudyGoalInput | None = None

    @field_validator("timezone")
    @classmethod
    def timezone_valid(cls,value):
        try:
            ZoneInfo(value)
        except (ValueError,ZoneInfoNotFoundError):
            raise ValueError("Múi giờ IANA không hợp lệ.") from None
        return value

    @field_validator("document_ids")
    @classmethod
    def unique_documents(cls,value):
        if len(value) != len(set(value)):
            raise ValueError("Danh sách tài liệu bị trùng.")
        return value


class PlanCommit(PlanInput):
    preview_fingerprint: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")


class PlanUpdate(PlanCommit):
    expected_version: int = Field(ge=0,strict=True)


class PreviewTask(BaseModel):
    title: str
    minutes: int
    scheduled_for: date | None


class PlanPreview(BaseModel):
    fingerprint: str
    previous: list[PreviewTask]
    proposed: list[PreviewTask]
    completed_count: int


class VersionInput(Input):
    expected_version: int = Field(ge=0,strict=True)


class TaskChange(VersionInput):
    request_id: str = Field(min_length=8,max_length=80,pattern=r"^[A-Za-z0-9_-]+$")


class TaskReschedule(TaskChange):
    day: date


class TaskUpdate(TaskChange):
    status: TaskStatus
    actual_minutes: int | None = Field(default=None,ge=0,le=1440,strict=True)


class PlanResponse(PlanInput):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    subject_name: str
    version: int
    generation: int
    generated: bool = False
    created_at: datetime
    updated_at: datetime
    today: date
    days_remaining: int
    total_tasks: int
    completed_tasks: int
    missed_tasks: int
    overdue_tasks: int
    unscheduled_tasks: int
    unscheduled_minutes: int
    planned_minutes: int
    completed_minutes: int
    reported_minutes: int | None
    progress_percent: float


class OutlineDocument(BaseModel):
    id: UUID
    title: str


class OutlineLesson(BaseModel):
    id: UUID
    title: str
    status: TaskStatus
    duration_minutes: int
    scheduled_for: date | None
    chapter: str | None


class PlanOutline(BaseModel):
    documents: list[OutlineDocument]
    lessons: list[OutlineLesson]
    topic_count: int = 0
    last_activity_at: datetime | None
    resume_task_id: UUID | None


class TaskResponse(BaseModel):
    source_is_outline: bool = False
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    plan_id: UUID
    subject_id: UUID
    subject_name: str
    title: str
    activity: Activity
    scheduled_for: date | None
    duration_minutes: int
    status: TaskStatus
    actual_minutes: int | None
    document_id: UUID | None
    quiz_id: UUID | None
    question_id: UUID | None
    flashcard_id: UUID | None
    source_page: int | None
    priority: int
    reason: str
    version: int
    is_active: bool
    is_overdue: bool
    has_lesson: bool = False


class SessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    task_id: UUID
    from_status: TaskStatus
    to_status: TaskStatus
    previous_date: date | None
    new_date: date | None
    reported_minutes: int | None
    reason: str
    created_at: datetime


class CalendarDay(BaseModel):
    day: date
    tasks: int
    completed: int
    planned_minutes: int


class DashboardResponse(BaseModel):
    today: date
    timezone: str
    tasks: list[TaskResponse]
    today_count: int
    overdue_count: int
    unscheduled_count: int
    completed_today: int
    message: str


class PlannerStatus(BaseModel):
    enabled: bool
    flashcards_enabled: bool
    message: str
    goals_enabled: bool = False
    curriculum_configured: bool = False
    lesson_generation_configured: bool = False


class Recommendation(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    key: str
    title: str
    activity: Activity
    minutes: int
    priority: int
    reason: str
    earliest: date
    document_id: UUID | None
    quiz_id: UUID | None
    question_id: UUID | None
    flashcard_id: UUID | None
    source_page: int | None


class QuizReviewQuestion(BaseModel):
    id: UUID
    prompt: str
    options: list[str]
    correct_index: int
    explanation: str | None
    source_page: int | None


class QuizReview(BaseModel):
    id: UUID
    title: str
    document_id: UUID
    questions: list[QuizReviewQuestion]
    message: str
