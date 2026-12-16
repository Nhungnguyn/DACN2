from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator


class Input(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)


class PageRange(Input):
    page_start: int|None=Field(default=None,ge=1,strict=True)
    page_end: int|None=Field(default=None,ge=1,strict=True)

    @model_validator(mode="after")
    def valid_range(self):
        if (self.page_start is None)!=(self.page_end is None):
            raise ValueError("Điền cả trang đầu và trang cuối hoặc để trống cả hai.")
        if self.page_start is not None and self.page_start>self.page_end:
            raise ValueError("Trang đầu không được lớn hơn trang cuối.")
        return self


class Source(BaseModel):
    chunk_id: UUID
    page_start: int
    page_end: int


class SummaryPoint(Input):
    text: str=Field(min_length=1,max_length=1400)
    chunk_ids: list[UUID]=Field(min_length=1,max_length=20)


class SummaryBatch(Input):
    points: list[SummaryPoint]=Field(min_length=1,max_length=8)


class SummarySection(BaseModel):
    text: str
    sources: list[Source]


class SummaryResponse(BaseModel):
    id: UUID
    document_id: UUID
    document_title: str
    page_start: int
    page_end: int
    text_pages: list[int]
    pages_without_text: list[int]
    status: str
    phase: str
    completed_batches: int
    total_batches: int
    successful_calls: int
    maximum_calls: int
    model: str
    sections: list[SummarySection]
    error: str|None
    message: str


class SummaryAdvance(Input):
    expected_successful_calls: int = Field(ge=0, strict=True)


class QuestionInput(Input):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True,from_attributes=True)
    prompt: str=Field(min_length=1,max_length=2000)
    options: list[str]=Field(min_length=2,max_length=6)
    correct_index: int=Field(ge=0,strict=True)
    explanation: str|None=Field(default=None,max_length=4000)
    source_page: int|None=Field(default=None,ge=1,strict=True)

    @model_validator(mode="after")
    def options_valid(self):
        if any(not value.strip() or len(value)>1000 for value in self.options):
            raise ValueError("Đáp án phải có nội dung và không quá 1000 ký tự.")
        self.options=[value.strip() for value in self.options]
        if len({value.casefold() for value in self.options})!=len(self.options) or self.correct_index>=len(self.options):
            raise ValueError("Đáp án bị trùng hoặc chỉ số đúng không hợp lệ.")
        return self


class QuizCreate(Input):
    document_id: UUID
    title: str=Field(min_length=1,max_length=255)
    questions: list[QuestionInput]=Field(min_length=1,max_length=30)
    task_id: UUID|None=None


class QuizGenerate(PageRange):
    task_id: UUID | None = None
    chapter_task_id: UUID | None = None
    review_result_id: UUID | None = None
    count: int=Field(default=5,strict=True)

    @model_validator(mode="after")
    def supported_count(self):
        if self.count not in (5,10,15):
            raise ValueError("Chọn 5, 10 hoặc 15 câu hỏi.")
        scopes = (self.task_id, self.chapter_task_id, self.review_result_id)
        if sum(scope is not None for scope in scopes) > 1 or (any(scopes) and (self.page_start or self.page_end)):
            raise ValueError("Chỉ chọn một phạm vi tạo đề.")
        return self


class AIQuestion(Input):
    prompt: str=Field(min_length=1,max_length=2000)
    options: list[str]=Field(min_length=4,max_length=4)
    correct_index: int=Field(ge=0,strict=True)
    explanation: str=Field(min_length=1,max_length=4000)
    chunk_id: UUID


class AIQuizBatch(Input):
    questions: list[AIQuestion]=Field(min_length=1,max_length=15)


class QuizSuggestions(BaseModel):
    document_id: UUID
    questions: list[QuestionInput]
    message: str
    source_sampled: bool = False
    source_pages: list[int] = Field(default_factory=list)


class QuizSummary(BaseModel):
    model_config=ConfigDict(from_attributes=True)
    id: UUID
    document_id: UUID
    title: str
    question_count: int
    created_at: datetime
    task_id: UUID | None = None


class ExamQuestion(BaseModel):
    id: UUID
    prompt: str
    options: list[str]
    source_page: int|None


class QuizExam(BaseModel):
    quiz: QuizSummary
    revision: str
    submission_id: UUID
    questions: list[ExamQuestion]


class QuizSubmit(Input):
    request_id: UUID
    revision: str=Field(pattern=r"^[a-f0-9]{64}$")
    answers: dict[UUID,StrictInt]=Field(max_length=30)


class QuizPracticeCheck(Input):
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    question_id: UUID
    selected_index: int = Field(ge=0, strict=True)


class QuizPracticeFeedback(BaseModel):
    question_id: UUID
    selected_index: int
    correct_index: int
    is_correct: bool
    explanation: str | None
    source_page: int | None


class ResultQuestion(QuestionInput):
    id: UUID
    selected_index: int|None
    is_correct: bool


class QuizResultResponse(BaseModel):
    task_id: UUID | None = None
    id: UUID
    quiz_id: UUID
    document_id: UUID
    quiz_title: str
    score: int
    total: int
    percentage: float
    completed_at: datetime
    snapshot_available: bool
    correct_count: int
    wrong_count: int
    incorrect_count: int|None
    unanswered_count: int|None
    questions: list[ResultQuestion]
    message: str


class QuizResultSummary(BaseModel):
    id: UUID
    quiz_id: UUID
    document_id: UUID
    quiz_title: str
    score: int
    total: int
    percentage: float
    completed_at: datetime
    snapshot_available: bool
    correct_count: int
    wrong_count: int
    incorrect_count: int|None
    unanswered_count: int|None


class SubjectQuizStatistics(BaseModel):
    subject_id: UUID
    subject_name: str
    attempt_count: int
    total_questions: int
    total_correct: int
    total_incorrect: int
    accuracy_percentage: float
    last_practiced_at: datetime


class QuizStatisticsResponse(BaseModel):
    attempt_count: int
    total_questions: int
    total_correct: int
    total_incorrect: int
    accuracy_percentage: float|None
    topics_supported: bool
    subjects: list[SubjectQuizStatistics]
    message: str
