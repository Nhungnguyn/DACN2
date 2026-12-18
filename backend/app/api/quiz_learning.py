from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter,Depends,Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user,get_db
from app.core.config import settings
from app.models.study import User,Quiz,QuizResult
from app.models.study_plans import StudyTask
from app.schemas.document_learning import QuizCreate,QuizExam,QuizGenerate,QuizPracticeCheck,QuizPracticeFeedback,QuizResultResponse,QuizResultSummary,QuizSubmit,QuizSuggestions,QuizSummary,QuizStatisticsResponse
from app.services import quiz_learning as service
from app.services.library import owned_document

router=APIRouter(tags=["quizzes"])
Owner=Annotated[User,Depends(get_current_user)]
Database=Annotated[Session,Depends(get_db)]


@router.get("/quiz-statistics",response_model=QuizStatisticsResponse)
def quiz_statistics(user:Owner,db:Database,subject_id:UUID|None=None):
    from app.services.quiz_statistics import statistics
    return statistics(db,user.id,subject_id)


@router.get("/quizzes",response_model=list[QuizSummary])
def list_quizzes(user:Owner,db:Database,document_id:UUID|None=None,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0)):
    query=select(Quiz).where(Quiz.user_id==user.id)
    if document_id:
        owned_document(db,document_id,user.id);query=query.where(Quiz.document_id==document_id)
    quizzes = db.scalars(query.order_by(Quiz.created_at.desc(),Quiz.id).offset(offset).limit(limit)).all()
    linked = {}
    if quizzes and settings.study_plans_enabled:
        from app.services.study_curriculum import lesson_task_filter
        linked = dict(db.execute(select(StudyTask.quiz_id, StudyTask.id).where(
            StudyTask.user_id == user.id, StudyTask.quiz_id.in_([quiz.id for quiz in quizzes]),
            StudyTask.is_active.is_(True), lesson_task_filter(db),
        )).all())
    return [QuizSummary.model_validate(quiz).model_copy(update={"task_id": linked.get(quiz.id)}) for quiz in quizzes]


@router.post("/quizzes",response_model=QuizSummary,status_code=201)
def create(payload:QuizCreate,user:Owner,db:Database):
    return service.create_quiz(db,user.id,payload)


@router.post("/quizzes/{identifier}/revisions",response_model=QuizSummary,status_code=201)
def new_revision(identifier:UUID,payload:QuizCreate,user:Owner,db:Database):
    return service.create_quiz(db,user.id,payload,identifier)


@router.get("/quizzes/{identifier}",response_model=QuizExam)
def get(identifier:UUID,user:Owner,db:Database):
    return service.exam(db,user.id,identifier)


@router.get("/quizzes/{identifier}/author",response_model=QuizCreate)
def author(identifier:UUID,user:Owner,db:Database):
    quiz=service.owned_quiz(db,user.id,identifier)
    return {"document_id":quiz.document_id,"title":quiz.title,"questions":service.question_rows(db,quiz)}


@router.post("/quizzes/{identifier}/practice/check",response_model=QuizPracticeFeedback)
def practice_check(identifier:UUID,payload:QuizPracticeCheck,user:Owner,db:Database):
    return service.check_practice(db,user.id,identifier,payload)


@router.post("/documents/{document_id}/quiz-suggestions",response_model=QuizSuggestions)
def generate(document_id:UUID,payload:QuizGenerate,user:Owner,db:Database):
    return service.generate(db,user.id,document_id,payload,request_id=uuid4().hex)


@router.post("/quizzes/{identifier}/submissions",response_model=QuizResultResponse)
def submit(identifier:UUID,payload:QuizSubmit,user:Owner,db:Database):
    return service.submit(db,user.id,identifier,payload)


@router.get("/quiz-results",response_model=list[QuizResultSummary])
def results(user:Owner,db:Database,quiz_id:UUID|None=None,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0)):
    query=select(QuizResult,Quiz).join(Quiz,Quiz.id==QuizResult.quiz_id).where(QuizResult.user_id==user.id,Quiz.user_id==user.id)
    if quiz_id:
        service.owned_quiz(db,user.id,quiz_id);query=query.where(QuizResult.quiz_id==quiz_id)
    rows=db.execute(query.order_by(QuizResult.completed_at.desc(),QuizResult.id).offset(offset).limit(limit)).all()
    return [service.result_response(result,quiz) for result,quiz in rows]


@router.get("/quiz-results/{identifier}",response_model=QuizResultResponse)
def result(identifier:UUID,user:Owner,db:Database,wrong_only:bool=False):
    return service.get_result(db,user.id,identifier,wrong_only)
