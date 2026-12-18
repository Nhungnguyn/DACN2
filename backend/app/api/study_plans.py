from datetime import date, timedelta
from typing import Annotated
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models.study import Document, DocumentChunk, Quiz, QuizQuestion, Subject, User
from app.models.flashcards import Flashcard, FlashcardDeck
from app.models.study_plans import StudyLessonContent, StudyPlan, StudyTask, StudySession
from app.schemas.study_curriculum import CurriculumAdvance, CurriculumDraft, CurriculumEdits, CurriculumInput, CurriculumQuote, LessonContentUpdate, LessonDetail, LessonView
from app.schemas.study_plans import AdaptationApproval, CalendarDay, DashboardResponse, PlanCommit, PlanInput, PlanOutline, PlanPreview, PlanResponse, PlanUpdate, PlannerStatus, QuizReview, Recommendation, SessionResponse, StudyGoalInput, TaskResponse, TaskReschedule, TaskUpdate, VersionInput
from app.services import study_adaptation
from app.services import study_plans as service
from app.services import study_curriculum as curriculum
from app.services.library import owned_document, owned_subject
from app.services.study_recommendations import candidates_for
from app.services.study_scheduler import local_today

router = APIRouter(prefix="/study",tags=["study plans"])
Database = Annotated[Session,Depends(get_db)]
LESSON_CONTENT_REVISION = "20261216_0005"


def require_lesson_content_schema(db: Session):
    if db.get_bind().dialect.name == "sqlite":
        return
    revision = db.scalar(text("SELECT version_num FROM alembic_version"))
    if not isinstance(revision, str) or revision < LESSON_CONTENT_REVISION:
        raise HTTPException(503, "Cần duyệt và áp dụng migration lưu nội dung bài học trước khi chạy AI lộ trình.")


def feature_user(user: Annotated[User,Depends(get_current_user)]):
    if not settings.study_plans_enabled:
        raise HTTPException(503,"Lộ trình học đang tắt, chờ duyệt và xác minh migration mới.")
    return user


Owner = Annotated[User,Depends(feature_user)]


def interactive_generation():
    if settings.study_gemini_enabled and settings.ai_enabled and settings.ai_provider == "gemini" and settings.ai_configured:
        return curriculum.interactive_generator
    return None


@router.get("/status",response_model=PlannerStatus)
def status(request: Request, user: Annotated[User,Depends(get_current_user)]):
    interactive = interactive_generation() is not None
    guarded = callable(getattr(request.app.state, "curriculum_generate", None)) and getattr(request.app.state, "curriculum_call_limit", 0) > 0
    return {"enabled":settings.study_plans_enabled,"flashcards_enabled":settings.flashcards_enabled,
        "goals_enabled": settings.study_plans_enabled and settings.study_goals_enabled,
        "curriculum_configured": settings.study_plans_enabled and settings.study_goals_enabled and (interactive or guarded),
        "lesson_generation_configured": settings.study_plans_enabled and interactive,
        "message": ("Có thể soạn bài và lộ trình theo chủ đề từ PDF." if interactive else "Có thể lập lịch dựa trên dữ liệu đã lưu.")
        if settings.study_plans_enabled else "Lộ trình đang tắt; cần duyệt migration trước khi bật."}


@router.post("/curricula/quote", response_model=CurriculumQuote)
def curriculum_quote(payload: CurriculumInput, request: Request, user: Owner, db: Database):
    quote, _, _ = curriculum.prepare(db, user.id, payload, single=getattr(request.app.state, "curriculum_single", False))
    scope = quote["scope_digest"]
    if interactive_generation() is not None and not hasattr(request.app.state, "curriculum_generate"):
        require_lesson_content_schema(db)
        return quote | {"draft_id": curriculum.interactive_draft_id(payload, scope), "approved": True,
                        "model": settings.gemini_chat_model}
    identifier = curriculum.draft_id(payload, scope)
    bound_draft = getattr(request.app.state, "curriculum_pilot_draft", None)
    return quote | {"draft_id": identifier, "approved": callable(getattr(request.app.state, "curriculum_generate", None))
                    and getattr(request.app.state, "curriculum_call_limit", 0) >= quote["generation_calls"]
                    and getattr(request.app.state, "curriculum_scope", None) == scope
                    and (bound_draft is None or (identifier == bound_draft and quote["generation_calls"] == 2))}


@router.post("/curricula", response_model=CurriculumDraft)
def analyze_curriculum(payload: CurriculumInput, request: Request, user: Owner, db: Database):
    generator = interactive_generation()
    if generator is not None and not hasattr(request.app.state, "curriculum_generate"):
        require_lesson_content_schema(db)
        return curriculum.start(db, user.id, payload, generator, None, curriculum.MAX_CALLS, interactive=True)
    single = getattr(request.app.state, "curriculum_single", False)
    bound_draft = getattr(request.app.state, "curriculum_pilot_draft", None)
    if not single and bound_draft is None:
        require_lesson_content_schema(db)
    return curriculum.start(db, user.id, payload, getattr(request.app.state, "curriculum_generate", None),
                            getattr(request.app.state, "curriculum_scope", None),
                            getattr(request.app.state, "curriculum_call_limit", 0), single=single, pilot_draft_id=bound_draft)


@router.get("/curricula/{identifier}", response_model=CurriculumDraft)
def curriculum_draft(identifier: UUID, user: Owner, db: Database):
    return curriculum.draft_response(db, user.id, identifier, curriculum.read(curriculum.path_for(user.id, identifier)))


@router.post("/curricula/{identifier}/advance", response_model=CurriculumDraft)
def advance_curriculum(identifier: UUID, payload: CurriculumAdvance, request: Request, user: Owner, db: Database):
    allowed_scope = getattr(request.app.state, "curriculum_scope", None)
    state = curriculum.read(curriculum.path_for(user.id, identifier))
    if state.get("interactive"):
        require_lesson_content_schema(db)
        return curriculum.advance(db, user.id, identifier, payload.expected_successful_calls, interactive_generation(),
                                  confirm_topics=payload.confirm_topics, priority_topics=payload.priority_topics)
    single = state.get("mode") == "single"
    bound_draft = getattr(request.app.state, "curriculum_pilot_draft", None)
    if state.get("two_step_pilot", False) != (bound_draft is not None) or (bound_draft is not None and identifier != bound_draft):
        raise HTTPException(403, "Bản nháp này nằm ngoài phiên hai bước đã duyệt.")
    if not single and bound_draft is None:
        require_lesson_content_schema(db)
    if state["scope"] != allowed_scope or single != getattr(request.app.state, "curriculum_single", False):
        raise HTTPException(403, "Phạm vi này chưa được duyệt cho phiên Gemini hiện tại.")
    return curriculum.advance(db, user.id, identifier, payload.expected_successful_calls,
                              getattr(request.app.state, "curriculum_generate", None), confirm_topics=payload.confirm_topics,
                              priority_topics=payload.priority_topics)


@router.post("/curricula/{identifier}/preview", response_model=CurriculumDraft)
def preview_curriculum(identifier: UUID, payload: CurriculumEdits, user: Owner, db: Database):
    return curriculum.edit_or_publish(db, user.id, identifier, payload.lessons, order=payload.order)


@router.post("/curricula/{identifier}/publish", response_model=PlanResponse, status_code=201)
def publish_curriculum(identifier: UUID, payload: CurriculumEdits, user: Owner, db: Database):
    state = curriculum.read(curriculum.path_for(user.id, identifier))
    if state.get("mode") != "single" and not state.get("two_step_pilot"):
        require_lesson_content_schema(db)
    return curriculum.edit_or_publish(db, user.id, identifier, payload.lessons, publish=True, order=payload.order)


@router.get("/tasks/{task_id}/lesson", response_model=LessonDetail)
def task_lesson(task_id: UUID, user: Owner, db: Database):
    lesson = curriculum.lesson_for_task(db, user.id, task_id)
    return lesson_detail(db, user.id, task_id, lesson)


@router.post("/tasks/{task_id}/lesson", response_model=LessonDetail)
def generate_task_lesson(task_id: UUID, user: Owner, db: Database, retry: bool = False):
    require_lesson_content_schema(db)
    lesson = curriculum.generate_task_lesson(db, user.id, task_id, interactive_generation(), retry=retry)
    return lesson_detail(db, user.id, task_id, lesson)


def lesson_detail(db, owner, task_id, lesson):
    task = service.owned_task(db, task_id, owner)
    curriculum.lesson_chunks(db, owner, task_id, owned_document(db, task.document_id, owner), lesson=lesson)
    prerequisites = []
    if lesson["requires"]:
        prefix = task.resource_key.rsplit(":", 1)[0]
        keys = [f"{prefix}:{number}" for number in lesson["requires"]]
        rows = db.scalars(select(StudyTask).where(
            StudyTask.user_id == owner, StudyTask.plan_id == task.plan_id,
            StudyTask.is_active.is_(True), StudyTask.resource_key.in_(keys),
        ))
        by_key = {row.resource_key: row for row in rows}
        prerequisites = [{"task_id": by_key[key].id, "title": by_key[key].title,
                          "completed": by_key[key].status == "completed"} for key in keys if key in by_key]
    evidence = study_adaptation.quiz_evidence(db, owner, [task]) if task.quiz_id else {}
    result = study_adaptation.assessment(evidence.get(task.quiz_id, []))
    return {key: value for key, value in lesson.items() if key in LessonView.model_fields} | {
        "prerequisites": prerequisites, "requires_quiz": lesson.get("requires_quiz", False),
        "quiz_attempts": result["attempts"], "quiz_correct": result["correct"], "quiz_answered": result["answered"],
        "review_needed": result["level"] == "review"}


@router.patch("/tasks/{task_id}/lesson", response_model=LessonView)
def update_task_lesson(task_id: UUID, payload: LessonContentUpdate, user: Owner, db: Database):
    require_lesson_content_schema(db)
    curriculum.lesson_for_task(db, user.id, task_id)
    saved = db.scalar(select(StudyLessonContent).where(
        StudyLessonContent.task_id == task_id,
        StudyLessonContent.user_id == user.id,
    ))
    if saved is None:
        raise HTTPException(409, "Bài học chưa có nội dung đã lưu để cập nhật.")
    saved.content = saved.content | payload.model_dump(exclude_unset=True)
    service.commit(db)
    lesson = curriculum.lesson_for_task(db, user.id, task_id)
    return {key: value for key, value in lesson.items() if key in LessonView.model_fields}


@router.post("/tasks/{task_id}/flashcards", response_model=UUID)
def lesson_flashcards(task_id: UUID, user: Owner, db: Database):
    if not settings.flashcards_enabled:
        raise HTTPException(503, "Tính năng thẻ ghi nhớ đang tắt.")
    service.lock_owner(db, user.id)
    task = service.owned_task(db, task_id, user.id)
    document = owned_document(db, task.document_id, user.id)
    plan = service.owned_plan(db, task.plan_id, user.id)
    if document.subject_id != plan.subject_id:
        raise HTTPException(409, "PDF không còn thuộc môn học của bài.")
    deck_id = uuid5(task.id, "lesson-flashcards")
    if db.scalar(select(FlashcardDeck.id).where(FlashcardDeck.id == deck_id, FlashcardDeck.user_id == user.id)):
        return deck_id
    lesson, chunks = curriculum.lesson_chunks(db, user.id, task.id, document)
    question, answer = lesson.get("check_question"), lesson.get("check_answer")
    if lesson.get("blocks"):
        block = next((item for item in lesson["blocks"] if item["type"] == "question" and item.get("answer")
                      and len(item.get("text") or "") <= 220), None)
        if block:
            question, answer = block["text"], block["answer"]
        else:
            summary = next((item["text"] for item in lesson["blocks"]
                            if item["type"] == "summary" and len(item.get("text") or "") <= 380), None)
            if summary:
                question, answer = f"Nêu ý chính của bài {task.title}.", summary
    if not question or not answer or len(question) > 220:
        raise HTTPException(422, "Bài học chưa có câu hỏi kèm đáp án hoặc đoạn tóm tắt phù hợp để lưu thẻ.")
    db.add(FlashcardDeck(id=deck_id, user_id=user.id, subject_id=plan.subject_id, document_id=document.id,
                         name=task.title[:120].strip()))
    db.flush()
    db.add(Flashcard(user_id=user.id, deck_id=deck_id, question=question,
                     answer=answer, topic=task.title[:120].strip(), source_document_id=document.id,
                     source_page=chunks[0].page_start if len(chunks) == 1 else None,
                     source_chunk_id=chunks[0].id if len(chunks) == 1 else None))
    service.commit(db)
    return deck_id


@router.post("/plans",response_model=PlanResponse,status_code=201)
def create(payload: PlanCommit,user: Owner,db: Database):
    return service.create_plan(db,user.id,payload)


@router.post("/plans/preview",response_model=PlanPreview)
def preview_creation(payload: PlanInput,user: Owner,db: Database):
    return service.preview_creation(db,user.id,payload)


@router.post("/plans/{plan_id}/preview",response_model=PlanPreview)
def preview_update(plan_id: UUID,payload: PlanUpdate,user: Owner,db: Database):
    return service.preview_update(db,user.id,plan_id,payload)


@router.get("/plans",response_model=list[PlanResponse])
def plans(user: Owner,db: Database,limit: int=Query(50,ge=1,le=100),offset: int=Query(0,ge=0)):
    rows=db.scalars(select(StudyPlan).where(StudyPlan.user_id==user.id).order_by(StudyPlan.exam_date,StudyPlan.id).offset(offset).limit(limit)).all()
    return [service.plan_response(db,plan) for plan in rows]


@router.get("/plans/{plan_id}",response_model=PlanResponse)
def detail(plan_id: UUID,user: Owner,db: Database):
    return service.plan_response(db,service.owned_plan(db,plan_id,user.id))


@router.patch("/plans/{plan_id}",response_model=PlanResponse)
def update(plan_id: UUID,payload: PlanUpdate,user: Owner,db: Database):
    return service.update_plan(db,user.id,plan_id,payload)


@router.delete("/plans/{plan_id}",status_code=204)
def remove(plan_id: UUID,user: Owner,db: Database):
    service.lock_owner(db,user.id)
    service.owned_plan(db,plan_id,user.id)
    db.execute(delete(StudyPlan).where(StudyPlan.id==plan_id,StudyPlan.user_id==user.id))
    service.commit(db)
    return Response(status_code=204)


@router.post("/plans/{plan_id}/reschedule",response_model=PlanResponse)
def reschedule(plan_id: UUID,payload: VersionInput,user: Owner,db: Database):
    return service.reschedule(db,user.id,plan_id,payload.expected_version)


@router.get("/plans/{plan_id}/adaptation")
def adaptation(plan_id: UUID, user: Owner, db: Database):
    return study_adaptation.preview(db, user.id, service.owned_plan(db, plan_id, user.id))


@router.get("/assessments")
def assessments(user: Owner, db: Database, subject_id: UUID | None = None, plan_id: UUID | None = None):
    query = (
        select(StudyTask, Subject.name)
        .join(StudyPlan, StudyPlan.id == StudyTask.plan_id)
        .join(Subject, Subject.id == StudyPlan.subject_id)
        .where(StudyTask.user_id == user.id, StudyPlan.user_id == user.id, Subject.user_id == user.id,
               StudyTask.is_active.is_(True), curriculum.lesson_task_filter(db))
        .order_by(StudyPlan.exam_date, StudyPlan.id, StudyTask.priority.desc(), StudyTask.id)
    )
    if subject_id is not None:
        owned_subject(db, subject_id, user.id)
        query = query.where(Subject.id == subject_id)
    if plan_id is not None:
        service.owned_plan(db, plan_id, user.id)
        query = query.where(StudyPlan.id == plan_id)
    rows = db.execute(query).all()
    evidence = study_adaptation.quiz_evidence(db, user.id, [task for task, _ in rows])
    return [study_adaptation.task_assessment(task, evidence) | {"subject_name": subject_name}
            for task, subject_name in rows]


@router.post("/plans/{plan_id}/adaptation", response_model=PlanResponse)
def apply_adaptation(plan_id: UUID, payload: AdaptationApproval, user: Owner, db: Database):
    return study_adaptation.apply(db, user.id, plan_id, payload.fingerprint)


@router.get("/plans/{plan_id}/tasks",response_model=list[TaskResponse])
def tasks(plan_id: UUID,user: Owner,db: Database,day: date|None=None,unscheduled: bool=False,limit: int=Query(50,ge=1,le=100),offset: int=Query(0,ge=0),unfinished: bool=False):
    plan=service.owned_plan(db,plan_id,user.id)
    query=select(StudyTask).where(StudyTask.plan_id==plan.id,StudyTask.user_id==user.id,StudyTask.is_active.is_(True))
    if day is not None:
        query=query.where(StudyTask.scheduled_for==day)
    if unscheduled:
        query=query.where(StudyTask.scheduled_for.is_(None),StudyTask.status!="completed")
    if unfinished:
        query=query.where(StudyTask.status!="completed")
    day_order=StudyTask.scheduled_for.nulls_last() if unfinished else StudyTask.scheduled_for
    rows=db.scalars(query.order_by(day_order,StudyTask.priority.desc(),StudyTask.id).offset(offset).limit(limit)).all()
    subject_name=owned_subject(db,plan.subject_id,user.id).name
    return [service.task_response(db,task,plan,subject_name=subject_name) for task in rows]


@router.get("/plans/{plan_id}/outline",response_model=PlanOutline)
def outline(plan_id: UUID,user: Owner,db: Database):
    plan=service.owned_plan(db,plan_id,user.id)
    documents={row.id:row.title for row in db.scalars(select(Document).where(
        Document.user_id==user.id,Document.subject_id==plan.subject_id,
        Document.id.in_([UUID(identifier) for identifier in plan.document_ids]),
    ))}
    tasks=service.active_tasks(db,user.id,plan.id)
    generated=any(task.resource_key.startswith("gemini:") for task in tasks)
    tasks.sort(key=lambda task: (-task.priority,task.id) if generated else (
        task.scheduled_for or date.max,-task.priority,task.id))
    lessons=[]
    topics=set()
    topic_refs=set()
    for task in tasks:
        chapter=None
        if task.resource_key.startswith("gemini:"):
            try:
                content=curriculum.lesson_for_task(db,user.id,task.id)
            except HTTPException as error:
                if error.status_code not in {404,409}:
                    raise
            else:
                raw_titles=content.get("topic_titles", [])
                titles=[title.strip() for title in raw_titles
                        if isinstance(title,str) and title.strip()] if isinstance(raw_titles,list) else []
                topics.update(title.casefold() for title in titles)
                raw_refs=content.get("topic_refs", [])
                if isinstance(raw_refs,list):
                    topic_refs.update(ref for ref in raw_refs
                                      if isinstance(ref,int) and not isinstance(ref,bool) and ref>0)
                chapter=titles[0] if titles else None
        lessons.append({"id":task.id,"title":task.title,"status":task.status,"chapter":chapter,
                        "duration_minutes":task.duration_minutes,"scheduled_for":task.scheduled_for})
    activity=dict(db.execute(select(StudySession.task_id,func.max(StudySession.created_at)).where(
        StudySession.user_id==user.id, StudySession.task_id.in_([task.id for task in tasks]),
        ((StudySession.from_status!=StudySession.to_status)|(StudySession.reported_minutes.is_not(None))),
    ).group_by(StudySession.task_id)).all())
    started=[task for task in tasks if task.status=="in_progress"]
    recent_started=[task for task in started if task.id in activity]
    resume=(max(recent_started,key=lambda task:activity[task.id],default=None) or next(iter(started),None)
            or next((task for task in tasks if task.status!="completed"),None))
    return {"documents":[{"id":UUID(identifier),"title":documents[UUID(identifier)]}
                         for identifier in plan.document_ids if UUID(identifier) in documents],
            "lessons":lessons,"topic_count":len(topic_refs or topics),"last_activity_at":max(activity.values(),default=None),
            "resume_task_id":resume.id if resume else None}


@router.get("/plans/{plan_id}/calendar",response_model=list[CalendarDay])
def calendar(plan_id: UUID,start: date,end: date,user: Owner,db: Database):
    service.owned_plan(db,plan_id,user.id)
    if not 0 <= (end-start).days <= 61:
        raise HTTPException(422,"Khoảng lịch phải từ 1 đến 62 ngày.")
    rows=db.execute(select(StudyTask.scheduled_for,func.count(StudyTask.id),
        func.count(StudyTask.id).filter(StudyTask.status=="completed"),func.sum(StudyTask.duration_minutes))
        .where(StudyTask.user_id==user.id,StudyTask.plan_id==plan_id,StudyTask.is_active.is_(True),StudyTask.scheduled_for>=start,StudyTask.scheduled_for<=end)
        .group_by(StudyTask.scheduled_for)).all()
    by_date={row[0]:row for row in rows}
    days=[]
    for index in range((end-start).days+1):
        day=start+timedelta(days=index)
        row=by_date.get(day)
        days.append({"day":day,"tasks":int(row[1]) if row else 0,"completed":int(row[2]) if row else 0,"planned_minutes":int(row[3]) if row else 0})
    return days


@router.get("/plans/{plan_id}/suggestions",response_model=list[Recommendation])
def suggestions(plan_id: UUID,user: Owner,db: Database):
    plan=service.owned_plan(db,plan_id,user.id)
    payload=PlanInput.model_validate(plan,from_attributes=True)
    goal = service.saved_goal(db, plan)
    if goal is not None:
        payload = payload.model_copy(update={"goal": StudyGoalInput.model_validate(goal)})
    now=service.clock()
    documents=service.input_documents(db,user.id,payload,now)
    completed=[task for task in service.active_tasks(db,user.id,plan.id) if task.status=="completed"]
    shared=db.scalar(select(func.min(StudyPlan.daily_minutes)).where(StudyPlan.user_id==user.id,StudyPlan.exam_date>local_today(now,plan.timezone)))
    return candidates_for(db,user.id,payload,documents,completed,now,block_limit=shared)[:20]


@router.get("/tasks/{task_id}",response_model=TaskResponse)
def task_detail(task_id: UUID,user: Owner,db: Database):
    task = service.owned_task(db, task_id, user.id)
    response = service.task_response(db, task)
    if not response.has_lesson and curriculum.saved_lesson(db, user.id, task_id) is not None:
        response = response.model_copy(update={"has_lesson": True})
    if not response.has_lesson and task.activity == "read_pdf" and task.document_id and task.source_page:
        chunks = db.scalars(select(DocumentChunk).where(
            DocumentChunk.user_id == user.id, DocumentChunk.document_id == task.document_id,
            DocumentChunk.page_start == task.source_page, DocumentChunk.page_end == task.source_page,
        ).order_by(DocumentChunk.chunk_index)).all()
        if chunks and not curriculum.study_pages([{"page_start": row.page_start, "page_end": row.page_end,
                                                  "text": row.text} for row in chunks]):
            response = response.model_copy(update={"source_is_outline": True})
    return response


@router.post("/tasks/{task_id}/progress",response_model=SessionResponse)
def progress(task_id: UUID,payload: TaskUpdate,user: Owner,db: Database):
    return service.update_task(db,user.id,task_id,payload)


@router.post("/tasks/{task_id}/reschedule",response_model=SessionResponse)
def move_task(task_id: UUID,payload: TaskReschedule,user: Owner,db: Database):
    return service.reschedule_task(db,user.id,task_id,payload)


@router.get("/plans/{plan_id}/sessions",response_model=list[SessionResponse])
def sessions(plan_id: UUID,user: Owner,db: Database,limit: int=Query(50,ge=1,le=100),offset: int=Query(0,ge=0)):
    service.owned_plan(db,plan_id,user.id)
    return db.scalars(select(StudySession).join(StudyTask,StudyTask.id==StudySession.task_id).where(
        StudySession.user_id==user.id,StudyTask.user_id==user.id,StudyTask.plan_id==plan_id)
        .order_by(StudySession.created_at.desc(),StudySession.id).offset(offset).limit(limit)).all()


@router.get("/dashboard",response_model=DashboardResponse)
def dashboard(user: Owner,db: Database,timezone: str="UTC"):
    try:
        ZoneInfo(timezone)
    except (ValueError,ZoneInfoNotFoundError):
        raise HTTPException(422,"Múi giờ IANA không hợp lệ.") from None
    first=db.scalar(select(StudyPlan).where(StudyPlan.user_id==user.id).order_by(StudyPlan.exam_date.desc()).limit(1))
    zone=first.timezone if first else timezone
    today=local_today(service.clock(),zone)
    query=select(StudyTask).where(StudyTask.user_id==user.id,StudyTask.is_active.is_(True))
    today_tasks=db.scalars(query.where(StudyTask.scheduled_for==today).order_by(StudyTask.priority.desc(),StudyTask.id).limit(100)).all()
    overdue_count=db.scalar(select(func.count(StudyTask.id)).where(StudyTask.user_id==user.id,StudyTask.is_active.is_(True),StudyTask.scheduled_for<today,StudyTask.status!="completed")) or 0
    unscheduled_count=db.scalar(select(func.count(StudyTask.id)).where(StudyTask.user_id==user.id,StudyTask.is_active.is_(True),StudyTask.scheduled_for.is_(None),StudyTask.status!="completed")) or 0
    today_count=db.scalar(select(func.count(StudyTask.id)).where(StudyTask.user_id==user.id,StudyTask.is_active.is_(True),StudyTask.scheduled_for==today)) or 0
    completed_today=db.scalar(select(func.count(StudyTask.id)).where(StudyTask.user_id==user.id,StudyTask.is_active.is_(True),StudyTask.scheduled_for==today,StudyTask.status=="completed")) or 0
    plan_by_id={plan.id:plan for plan in db.scalars(select(StudyPlan).where(StudyPlan.user_id==user.id,StudyPlan.id.in_({task.plan_id for task in today_tasks}))).all()}
    names=dict(db.execute(select(Subject.id,Subject.name).where(Subject.user_id==user.id,Subject.id.in_({plan.subject_id for plan in plan_by_id.values()}))).all())
    return {"today":today,"timezone":zone,"tasks":[service.task_response(db,task,plan_by_id[task.plan_id],subject_name=names[plan_by_id[task.plan_id].subject_id]) for task in today_tasks],
        "today_count":today_count,"overdue_count":overdue_count,"unscheduled_count":unscheduled_count,"completed_today":completed_today,
        "message":"Tiến độ do bạn tự đánh dấu; số phút đã học chỉ có khi bạn tự ghi nhận. Danh sách hôm nay hiển thị tối đa 100 nhiệm vụ."}


@router.get("/quizzes/{quiz_id}",response_model=QuizReview)
def quiz_review(quiz_id: UUID,user: Owner,db: Database,question_id: UUID|None=None):
    quiz=db.scalar(select(Quiz).where(Quiz.id==quiz_id,Quiz.user_id==user.id))
    if quiz is None:
        raise HTTPException(404,"Không tìm thấy Quiz.")
    document=owned_document(db,quiz.document_id,user.id)
    query=select(QuizQuestion).where(QuizQuestion.quiz_id==quiz.id)
    if question_id is not None:
        query=query.where(QuizQuestion.id==question_id)
    questions=db.scalars(query.order_by(QuizQuestion.id).limit(200)).all()
    if question_id is not None and not questions:
        raise HTTPException(404,"Câu hỏi không thuộc Quiz đã chọn.")
    return {"id":quiz.id,"title":quiz.title,"document_id":document.id,"message":"Màn hình này xem lại tối đa 200 câu đã lưu. Chọn Làm bài hoặc Lịch sử để sử dụng chức năng Quiz và chấm điểm trên backend.",
        "questions":[{"id":q.id,"prompt":q.prompt,"options":q.options,"correct_index":q.correct_index,"explanation":q.explanation,
            "source_page":q.source_page if q.source_page and document.page_count and 1<=q.source_page<=document.page_count else None} for q in questions]}
