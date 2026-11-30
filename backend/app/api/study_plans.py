from datetime import date, timedelta
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.models.study import Quiz, QuizQuestion, Subject, User
from app.models.study_plans import StudyPlan, StudyTask, StudySession
from app.schemas.study_plans import CalendarDay, DashboardResponse, PlanInput, PlanResponse, PlanUpdate, PlannerStatus, QuizReview, Recommendation, SessionResponse, TaskResponse, TaskUpdate, VersionInput
from app.services import study_plans as service
from app.services.library import owned_document, owned_subject
from app.services.study_recommendations import candidates_for
from app.services.study_scheduler import local_today

router = APIRouter(prefix="/study",tags=["study plans"])
Database = Annotated[Session,Depends(get_db)]


def feature_user(user: Annotated[User,Depends(get_current_user)]):
    if not settings.study_plans_enabled:
        raise HTTPException(503,"Lộ trình học đang tắt, chờ duyệt và xác minh migration mới.")
    return user


Owner = Annotated[User,Depends(feature_user)]


@router.get("/status",response_model=PlannerStatus)
def status(user: Annotated[User,Depends(get_current_user)]):
    return {"enabled":settings.study_plans_enabled,"flashcards_enabled":settings.flashcards_enabled,
        "message":"Lộ trình dùng quy tắc từ dữ liệu đã lưu, không gọi AI." if settings.study_plans_enabled else "Lộ trình đang tắt; cần duyệt migration trước khi bật."}


@router.post("/plans",response_model=PlanResponse,status_code=201)
def create(payload: PlanInput,user: Owner,db: Database):
    return service.create_plan(db,user.id,payload)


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


@router.get("/plans/{plan_id}/tasks",response_model=list[TaskResponse])
def tasks(plan_id: UUID,user: Owner,db: Database,day: date|None=None,unscheduled: bool=False,limit: int=Query(50,ge=1,le=100),offset: int=Query(0,ge=0)):
    plan=service.owned_plan(db,plan_id,user.id)
    query=select(StudyTask).where(StudyTask.plan_id==plan.id,StudyTask.user_id==user.id,StudyTask.is_active.is_(True))
    if day is not None:
        query=query.where(StudyTask.scheduled_for==day)
    if unscheduled:
        query=query.where(StudyTask.scheduled_for.is_(None),StudyTask.status!="completed")
    rows=db.scalars(query.order_by(StudyTask.scheduled_for,StudyTask.priority.desc(),StudyTask.id).offset(offset).limit(limit)).all()
    subject_name=owned_subject(db,plan.subject_id,user.id).name
    return [service.task_response(db,task,plan,subject_name=subject_name) for task in rows]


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
    now=service.clock()
    documents=service.input_documents(db,user.id,payload,now)
    completed=[task for task in service.active_tasks(db,user.id,plan.id) if task.status=="completed"]
    shared=db.scalar(select(func.min(StudyPlan.daily_minutes)).where(StudyPlan.user_id==user.id,StudyPlan.exam_date>local_today(now,plan.timezone)))
    return candidates_for(db,user.id,payload,documents,completed,now,block_limit=shared)[:20]


@router.get("/tasks/{task_id}",response_model=TaskResponse)
def task_detail(task_id: UUID,user: Owner,db: Database):
    return service.task_response(db,service.owned_task(db,task_id,user.id))


@router.post("/tasks/{task_id}/progress",response_model=SessionResponse)
def progress(task_id: UUID,payload: TaskUpdate,user: Owner,db: Database):
    return service.update_task(db,user.id,task_id,payload)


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
