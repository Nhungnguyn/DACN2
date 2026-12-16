from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Text, UniqueConstraint, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.study import TimestampMixin


class StudyPlan(TimestampMixin, Base):
    __tablename__ = "study_plans"
    __table_args__ = (
        UniqueConstraint("id", "user_id", name="uq_study_plans_owner"),
        ForeignKeyConstraint(["subject_id","user_id"],["subjects.id","subjects.user_id"],ondelete="RESTRICT",name="fk_study_plans_subject_owner"),
        CheckConstraint("daily_minutes BETWEEN 1 AND 480 AND version >= 0 AND generation > 0",name="ck_study_plans_limits"),
        CheckConstraint("length(trim(title)) BETWEEN 1 AND 160",name="ck_study_plans_title"),
        CheckConstraint("jsonb_typeof(document_ids) = 'array'",name="ck_study_plans_documents"),
        Index("ix_study_plans_user_exam","user_id","exam_date"),
    )
    id: Mapped[UUID] = mapped_column(Uuid,primary_key=True,default=uuid4)
    user_id: Mapped[UUID] = mapped_column(Uuid,ForeignKey("users.id",ondelete="CASCADE"),nullable=False)
    subject_id: Mapped[UUID] = mapped_column(Uuid,nullable=False)
    title: Mapped[str] = mapped_column(String(160),nullable=False)
    exam_date: Mapped[date] = mapped_column(Date,nullable=False)
    timezone: Mapped[str] = mapped_column(String(64),nullable=False)
    daily_minutes: Mapped[int] = mapped_column(Integer,nullable=False)
    document_ids: Mapped[list[str]] = mapped_column(JSONB,nullable=False)
    version: Mapped[int] = mapped_column(Integer,nullable=False,default=0,server_default="0")
    generation: Mapped[int] = mapped_column(Integer,nullable=False,default=1,server_default="1")


class StudyGoal(Base):
    __tablename__ = "study_goals"
    __table_args__ = (
        ForeignKeyConstraint(["plan_id", "user_id"], ["study_plans.id", "study_plans.user_id"],
                             ondelete="CASCADE", name="fk_study_goals_plan_owner"),
        CheckConstraint("target_score_tenths BETWEEN 10 AND 100", name="ck_study_goals_score"),
        CheckConstraint("knowledge_level IN ('foundation','developing','confident')", name="ck_study_goals_level"),
    )

    plan_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    user_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    target_score_tenths: Mapped[int] = mapped_column(Integer, nullable=False)
    knowledge_level: Mapped[str] = mapped_column(String(16), nullable=False)


class StudyTask(TimestampMixin, Base):
    __tablename__ = "study_tasks"
    __table_args__ = (
        UniqueConstraint("id","user_id",name="uq_study_tasks_owner"),
        UniqueConstraint("plan_id","generation","resource_key",name="uq_study_tasks_generation_key"),
        ForeignKeyConstraint(["plan_id","user_id"],["study_plans.id","study_plans.user_id"],ondelete="CASCADE",name="fk_study_tasks_plan_owner"),
        ForeignKeyConstraint(["document_id","user_id"],["documents.id","documents.user_id"],ondelete="RESTRICT",name="fk_study_tasks_document_owner"),
        ForeignKeyConstraint(["quiz_id","user_id"],["quizzes.id","quizzes.user_id"],ondelete="RESTRICT",name="fk_study_tasks_quiz_owner"),
        ForeignKeyConstraint(["flashcard_id","user_id"],["flashcards.id","flashcards.user_id"],ondelete="RESTRICT",name="fk_study_tasks_card_owner"),
        CheckConstraint("activity IN ('read_pdf','quiz','flashcard','review_wrong')",name="ck_study_tasks_activity"),
        CheckConstraint("status IN ('not_started','in_progress','completed','missed')",name="ck_study_tasks_status"),
        CheckConstraint("duration_minutes BETWEEN 1 AND 25 AND version >= 0 AND generation > 0",name="ck_study_tasks_limits"),
        CheckConstraint("actual_minutes IS NULL OR actual_minutes BETWEEN 0 AND 1440",name="ck_study_tasks_actual"),
        CheckConstraint("source_page IS NULL OR (source_page > 0 AND document_id IS NOT NULL)",name="ck_study_tasks_page"),
        Index("ix_study_tasks_user_date","user_id","scheduled_for"),
        Index("ix_study_tasks_plan_active","plan_id","is_active"),
    )
    id: Mapped[UUID] = mapped_column(Uuid,primary_key=True,default=uuid4)
    user_id: Mapped[UUID] = mapped_column(Uuid,ForeignKey("users.id",ondelete="CASCADE"),nullable=False)
    plan_id: Mapped[UUID] = mapped_column(Uuid,nullable=False)
    generation: Mapped[int] = mapped_column(Integer,nullable=False)
    resource_key: Mapped[str] = mapped_column(String(100),nullable=False)
    title: Mapped[str] = mapped_column(String(500),nullable=False)
    activity: Mapped[str] = mapped_column(String(16),nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer,nullable=False)
    scheduled_for: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16),nullable=False,default="not_started",server_default="not_started")
    actual_minutes: Mapped[int | None] = mapped_column(Integer)
    document_id: Mapped[UUID | None] = mapped_column(Uuid)
    quiz_id: Mapped[UUID | None] = mapped_column(Uuid)
    question_id: Mapped[UUID | None] = mapped_column(Uuid,ForeignKey("quiz_questions.id",ondelete="RESTRICT"))
    flashcard_id: Mapped[UUID | None] = mapped_column(Uuid)
    source_page: Mapped[int | None] = mapped_column(Integer)
    priority: Mapped[int] = mapped_column(Integer,nullable=False)
    reason: Mapped[str] = mapped_column(Text,nullable=False)
    version: Mapped[int] = mapped_column(Integer,nullable=False,default=0,server_default="0")
    is_active: Mapped[bool] = mapped_column(Boolean,nullable=False,default=True,server_default="true")


class StudyLessonContent(TimestampMixin, Base):
    __tablename__ = "study_lesson_contents"
    __table_args__ = (
        ForeignKeyConstraint(
            ["task_id", "user_id"],
            ["study_tasks.id", "study_tasks.user_id"],
            ondelete="CASCADE",
            name="fk_study_lesson_contents_task_owner",
        ),
        CheckConstraint(
            "jsonb_typeof(content) = 'object'",
            name="ck_study_lesson_contents_object",
        ),
        Index("ix_study_lesson_contents_user_task", "user_id", "task_id"),
    )

    task_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    user_id: Mapped[UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    content: Mapped[dict] = mapped_column(JSONB, nullable=False)


class StudySession(Base):
    """Immutable task state/schedule events, not fabricated timer measurements."""
    __tablename__ = "study_sessions"
    __table_args__ = (
        ForeignKeyConstraint(["task_id","user_id"],["study_tasks.id","study_tasks.user_id"],ondelete="CASCADE",name="fk_study_sessions_task_owner"),
        UniqueConstraint("user_id","request_id",name="uq_study_sessions_request"),
        CheckConstraint("reported_minutes IS NULL OR reported_minutes BETWEEN 0 AND 1440",name="ck_study_sessions_minutes"),
        CheckConstraint("from_status IN ('not_started','in_progress','completed','missed') AND to_status IN ('not_started','in_progress','completed','missed')",name="ck_study_sessions_status"),
        Index("ix_study_sessions_user_time","user_id","created_at"),
    )
    id: Mapped[UUID] = mapped_column(Uuid,primary_key=True,default=uuid4)
    user_id: Mapped[UUID] = mapped_column(Uuid,ForeignKey("users.id",ondelete="CASCADE"),nullable=False)
    task_id: Mapped[UUID] = mapped_column(Uuid,nullable=False)
    request_id: Mapped[str] = mapped_column(String(80),nullable=False)
    task_version: Mapped[int] = mapped_column(Integer,nullable=False)
    from_status: Mapped[str] = mapped_column(String(16),nullable=False)
    to_status: Mapped[str] = mapped_column(String(16),nullable=False)
    previous_date: Mapped[date | None] = mapped_column(Date)
    new_date: Mapped[date | None] = mapped_column(Date)
    reported_minutes: Mapped[int | None] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String(1000),nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),nullable=False,server_default=func.now())
