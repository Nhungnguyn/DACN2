from datetime import date, datetime, timedelta, timezone
import importlib.util
from io import StringIO
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import HTTPException
from sqlalchemy import select

from test_flashcards import memory_client  # noqa: F401
from app.core.config import BACKEND_DIR, settings
from app.models.study import Quiz, QuizQuestion, QuizResult
from app.models.flashcards import FlashcardDeck, Flashcard
from app.models.study_plans import StudyPlan, StudyTask, StudySession
from app.services import study_plans as service
from app.services.study_scheduler import Candidate, allocate, daily_capacity, local_today

NOW = datetime(2026,11,30,8,tzinfo=timezone.utc)


@pytest.fixture
def planner_client(memory_client,monkeypatch):
    client,db,subject,document,app,owner,other=memory_client
    for model in (StudyPlan,StudyTask,StudySession):
        model.__table__.create(db.get_bind())
    monkeypatch.setattr(settings,"study_plans_enabled",True)
    monkeypatch.setattr(service,"clock",lambda:NOW)
    return memory_client


def plan_input(subject,document,**changes):
    return {"title":"Ôn thi CSDL","subject_id":str(subject.id),"document_ids":[str(document.id)],
        "exam_date":"2026-12-03","daily_minutes":15,"timezone":"Asia/Ho_Chi_Minh",**changes}


def create_plan(fixture,**changes):
    client,db,subject,document,*_=fixture
    response=client.post("/study/plans",json=plan_input(subject,document,**changes))
    assert response.status_code==201,response.text
    return response.json()


def test_create_calendar_daily_budget_and_progress_idempotency(planner_client):
    client,db,*_=planner_client
    plan=create_plan(planner_client)
    assert plan["days_remaining"]==3 and plan["reported_minutes"] is None
    tasks=client.get(f"/study/plans/{plan['id']}/tasks").json()
    assert tasks and all(task["scheduled_for"] >= "2026-11-30" for task in tasks if task["scheduled_for"])
    calendar=client.get(f"/study/plans/{plan['id']}/calendar?start=2026-11-30&end=2026-12-03").json()
    assert all(day["planned_minutes"]<=15 for day in calendar)
    assert calendar[-1]["tasks"]==0  # exam day excluded
    task=tasks[0]
    payload={"status":"completed","expected_version":task["version"],"request_id":"planner_completed_1","actual_minutes":7}
    result=client.post(f"/study/tasks/{task['id']}/progress",json=payload)
    assert result.status_code==200,result.text
    assert client.post(f"/study/tasks/{task['id']}/progress",json=payload).json()==result.json()
    assert client.post(f"/study/tasks/{task['id']}/progress",json={**payload,"status":"missed"}).status_code==409
    updated=client.get(f"/study/plans/{plan['id']}").json()
    assert updated["completed_tasks"]==1 and updated["reported_minutes"]==7
    assert updated["progress_percent"]==round(100/updated["total_tasks"],1)
    assert len(client.get(f"/study/plans/{plan['id']}/sessions").json())==1


def test_edit_archives_unfinished_and_keeps_completed_history(planner_client):
    client,db,subject,document,*_=planner_client
    plan=create_plan(planner_client,daily_minutes=5)
    tasks=client.get(f"/study/plans/{plan['id']}/tasks").json()
    task=tasks[0]
    assert client.post(f"/study/tasks/{task['id']}/progress",json={"status":"completed","expected_version":0,"request_id":"complete_before_edit","actual_minutes":2}).status_code==200
    assert client.post(f"/study/tasks/{tasks[1]['id']}/progress",json={"status":"in_progress","expected_version":0,"request_id":"started_before_edit","actual_minutes":4}).status_code==200
    current=client.get(f"/study/plans/{plan['id']}").json()
    edit=client.patch(f"/study/plans/{plan['id']}",json={**plan_input(subject,document,title="Đã sửa",daily_minutes=20),"expected_version":current["version"]})
    assert edit.status_code==200,edit.text
    assert edit.json()["completed_tasks"]==1 and edit.json()["generation"]==2
    assert edit.json()["reported_minutes"]==6  # Includes archived partial work, counted once per task.
    assert db.get(StudyTask,UUID(task["id"])).status=="completed"
    assert len(client.get(f"/study/plans/{plan['id']}/sessions").json())>=1
    assert client.patch(f"/study/plans/{plan['id']}",json={**plan_input(subject,document),"expected_version":0}).status_code==409


def test_reschedule_overdue_without_past_dates_or_losing_events(planner_client,monkeypatch):
    client,db,*_=planner_client
    plan=create_plan(planner_client,exam_date="2026-12-10")
    task=client.get(f"/study/plans/{plan['id']}/tasks").json()[0]
    assert client.post(f"/study/tasks/{task['id']}/progress",json={"status":"missed","expected_version":0,"request_id":"missed_planner_01"}).status_code==200
    monkeypatch.setattr(service,"clock",lambda:NOW+timedelta(days=2))
    current=client.get(f"/study/plans/{plan['id']}").json()
    response=client.post(f"/study/plans/{plan['id']}/reschedule",json={"expected_version":current["version"]})
    assert response.status_code==200,response.text
    tasks=client.get(f"/study/plans/{plan['id']}/tasks").json()
    assert all(task["scheduled_for"] is None or task["scheduled_for"]>="2026-12-02" for task in tasks)
    assert client.get(f"/study/tasks/{task['id']}").json()["status"]=="not_started"
    assert len(client.get(f"/study/plans/{plan['id']}/sessions").json())>=2


def test_move_one_task_persists_and_keeps_calendar_history_and_other_tasks(planner_client):
    client,_,*_=planner_client
    plan=create_plan(planner_client,daily_minutes=60,exam_date="2026-12-10")
    tasks_path=f"/study/plans/{plan['id']}/tasks"
    before=client.get(tasks_path).json()
    task=before[0]
    path=f"/study/tasks/{task['id']}/reschedule"
    payload={"day":"2026-12-09","expected_version":task["version"],"request_id":"move_one_lesson"}
    for invalid_day in ["2026-11-29","2026-12-10",task["scheduled_for"]]:
        assert client.post(path,json={**payload,"day":invalid_day}).status_code==422
    moved=client.post(path,json=payload)
    assert moved.status_code==200,moved.text
    assert moved.json()["previous_date"]==task["scheduled_for"]
    assert moved.json()["new_date"]==payload["day"]
    assert client.post(path,json=payload).json()==moved.json()
    assert client.post(path,json={**payload,"day":"2026-12-08"}).status_code==409
    assert client.post(path,json={**payload,"request_id":"move_with_old_version"}).status_code==409
    updated=client.get(tasks_path).json()
    assert [item for item in updated if item["id"]!=task["id"]]==before[1:]
    assert next(item for item in updated if item["id"]==task["id"])["scheduled_for"]==payload["day"]
    assert client.get(f"/study/plans/{plan['id']}/sessions").json()==[moved.json()]
    assert client.get(f"/study/plans/{plan['id']}/calendar?start=2026-12-09&end=2026-12-09").json()[0]["tasks"]==1


def test_move_task_respects_shared_day_budget_and_completed_state(planner_client):
    client,db,_,document,*_=planner_client
    document.page_count=16
    db.commit()
    plan=create_plan(planner_client,daily_minutes=10,exam_date="2026-12-08")
    tasks=client.get(f"/study/plans/{plan['id']}/tasks").json()
    task=next(item for item in tasks if item["scheduled_for"]=="2026-11-30")
    assert any(item["scheduled_for"]=="2026-12-01" for item in tasks)
    base=f"/study/tasks/{task['id']}"
    payload={"day":"2026-12-01","expected_version":task["version"],"request_id":"move_full_day"}
    assert client.post(f"{base}/reschedule",json=payload).status_code==409
    assert client.post(f"{base}/progress",json={"status":"completed","expected_version":task["version"],"request_id":"task_completed_first"}).status_code==200
    assert client.post(f"{base}/reschedule",json={**payload,"day":"2026-12-07","expected_version":task["version"]+1}).status_code==409


def test_move_generated_lesson_keeps_prerequisites_and_dependents_in_order(monkeypatch):
    from app.services import study_curriculum

    lessons = [
        SimpleNamespace(id=index,resource_key=f"gemini:plan:{index}",plan_id="plan",
                        status="not_started",scheduled_for=date(2026,12,index+1))
        for index in range(1,4)
    ]
    monkeypatch.setattr(service,"active_tasks",lambda *_:lessons)
    monkeypatch.setattr(study_curriculum,"lesson_for_task",lambda _, owner, index:
        {"requires":[index-1] if index>1 else []})
    task=lessons[1]
    service.check_lesson_move(None,"owner",task,date(2026,12,4))
    with pytest.raises(HTTPException,match="bài tiên quyết"):
        service.check_lesson_move(None,"owner",task,date(2026,12,1))
    with pytest.raises(HTTPException,match="bài phụ thuộc"):
        service.check_lesson_move(None,"owner",task,date(2026,12,5))


def test_insufficient_capacity_keeps_explicit_unscheduled_backlog(planner_client):
    client,*_=planner_client
    plan=create_plan(planner_client,exam_date="2026-12-01",daily_minutes=1)
    assert plan["unscheduled_tasks"]>0 and plan["unscheduled_minutes"]>0
    tasks=client.get(f"/study/plans/{plan['id']}/tasks?unscheduled=true").json()
    assert tasks and all(task["scheduled_for"] is None for task in tasks)


def test_multiple_plans_share_daily_budget_and_timezone(planner_client):
    client,*_=planner_client
    first=create_plan(planner_client,daily_minutes=10)
    second=create_plan(planner_client,daily_minutes=10)
    one=client.get(f"/study/plans/{first['id']}/calendar?start=2026-11-30&end=2026-12-02").json()
    two=client.get(f"/study/plans/{second['id']}/calendar?start=2026-11-30&end=2026-12-02").json()
    assert all(left["planned_minutes"]+right["planned_minutes"]<=10 for left,right in zip(one,two))
    _,_,subject,document,*_=planner_client
    assert client.post("/study/plans",json=plan_input(subject,document,timezone="UTC")).status_code==409


def test_larger_plan_blocks_respect_existing_smaller_shared_limit(planner_client):
    client,db,subject,document,*_=planner_client
    document.page_count=30;db.commit()
    first=create_plan(planner_client,daily_minutes=10,exam_date="2026-12-10")
    second=create_plan(planner_client,daily_minutes=60,exam_date="2026-12-10")
    tasks=client.get(f"/study/plans/{second['id']}/tasks").json()
    assert all(task["duration_minutes"]<=10 for task in tasks)
    assert any(task["scheduled_for"] is not None for task in tasks)


def test_expired_exam_refuses_reschedule_and_delete_preserves_resources(planner_client,monkeypatch):
    client,db,subject,document,*_=planner_client
    plan=create_plan(planner_client)
    monkeypatch.setattr(service,"clock",lambda:NOW+timedelta(days=10))
    assert client.post(f"/study/plans/{plan['id']}/reschedule",json={"expected_version":plan["version"]}).status_code==422
    assert client.delete(f"/study/plans/{plan['id']}").status_code==204
    assert db.scalars(select(StudyTask)).all()==[]
    assert db.get(type(document),document.id) is not None


def test_feature_gate_keeps_old_schema_safe_and_requires_auth(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.api.dependencies import get_current_user,get_db
    app=create_app()
    app.dependency_overrides[get_db]=lambda:object()
    monkeypatch.setattr(settings,"study_plans_enabled",False)
    with TestClient(app) as client:
        assert client.get("/study/status").status_code==401
        assert client.get("/study/plans").status_code==401
        app.dependency_overrides[get_current_user]=lambda:SimpleNamespace(id=uuid4())
        assert client.get("/study/status").json()["enabled"] is False
        assert client.get("/study/dashboard").status_code==503


def test_foreign_account_cannot_access_plan_tasks_history_or_resources(planner_client):
    client,db,subject,document,app,owner,other=planner_client
    plan=create_plan(planner_client)
    task=client.get(f"/study/plans/{plan['id']}/tasks").json()[0]
    from app.api.dependencies import get_current_user
    app.dependency_overrides[get_current_user]=lambda:SimpleNamespace(id=other)
    for path in (f"/study/plans/{plan['id']}",f"/study/plans/{plan['id']}/tasks",f"/study/tasks/{task['id']}",f"/study/plans/{plan['id']}/sessions",f"/study/plans/{plan['id']}/suggestions"):
        assert client.get(path).status_code==404
    assert client.delete(f"/study/plans/{plan['id']}").status_code==404
    assert client.post(f"/study/tasks/{task['id']}/progress",json={"status":"completed","expected_version":0,"request_id":"foreign_progress"}).status_code==404
    assert client.post(f"/study/tasks/{task['id']}/reschedule",json={"day":"2026-12-01","expected_version":0,"request_id":"foreign_move"}).status_code==404
    assert client.get("/study/plans").json()==[]
    assert client.get("/study/dashboard").json()["today_count"]==0
    assert client.post("/study/plans",json=plan_input(subject,document)).status_code==404


@pytest.mark.parametrize("changes",[{"exam_date":"2026-11-29"},{"exam_date":"2026-11-30"},{"daily_minutes":0},{"daily_minutes":True},{"timezone":"Invalid/Zone"}])
def test_invalid_plan_is_rejected_without_persisting(planner_client,changes):
    client,db,subject,document,*_=planner_client
    assert client.post("/study/plans",json=plan_input(subject,document,**changes)).status_code==422
    assert db.scalars(select(StudyPlan)).all()==[]


def test_recommendations_use_actual_latest_quiz_errors_and_due_flashcards(planner_client):
    client,db,subject,document,app,owner,*_=planner_client
    quiz=Quiz(user_id=owner,document_id=document.id,title="Saved quiz",question_count=1)
    db.add(quiz);db.flush()
    question=QuizQuestion(quiz_id=quiz.id,prompt="Stored question",options=["A","B"],correct_index=0,source_page=2)
    db.add(question);db.flush()
    db.add(QuizResult(quiz_id=quiz.id,user_id=owner,answers={str(question.id):1},score=0,total=1,completed_at=NOW))
    deck=FlashcardDeck(user_id=owner,subject_id=subject.id,name="Real deck")
    db.add(deck);db.flush()
    card=Flashcard(user_id=owner,deck_id=deck.id,question="Real card",answer="Answer",due_at=NOW-timedelta(days=1),source_document_id=document.id,source_page=2)
    db.add(card);db.commit()
    plan=create_plan(planner_client)
    suggestions=client.get(f"/study/plans/{plan['id']}/suggestions").json()
    assert suggestions[0]["activity"]=="review_wrong" and suggestions[0]["question_id"]==str(question.id)
    assert any(item["flashcard_id"]==str(card.id) for item in suggestions)
    assert client.delete(f"/flashcards/cards/{card.id}").status_code==409
    assert client.delete(f"/flashcards/decks/{deck.id}").status_code==409
    old_key=next(item["key"] for item in suggestions if item["flashcard_id"]==str(card.id))
    card_task=next(task for task in client.get(f"/study/plans/{plan['id']}/tasks").json() if task["flashcard_id"]==str(card.id))
    assert client.post(f"/study/tasks/{card_task['id']}/progress",json={"status":"completed","expected_version":0,"request_id":"completed_card_cycle"}).status_code==200
    card.version+=1;card.due_at=NOW+timedelta(days=1);db.commit()
    refreshed=client.get(f"/study/plans/{plan['id']}/suggestions").json()
    assert any(item["flashcard_id"]==str(card.id) and item["key"]!=old_key for item in refreshed)
    assert client.get(f"/study/quizzes/{quiz.id}?question_id={question.id}").json()["questions"][0]["source_page"]==2
    db.add(QuizResult(quiz_id=quiz.id,user_id=owner,answers={str(question.id):0},score=1,total=1,completed_at=NOW+timedelta(seconds=1)));db.commit()
    suggestions=client.get(f"/study/plans/{plan['id']}/suggestions").json()
    assert not any(item["activity"]=="review_wrong" for item in suggestions)


def test_scheduler_timezone_dst_priority_and_remaining_today():
    now=datetime(2026,11,30,23,59,30,tzinfo=timezone.utc)
    assert local_today(now,"Asia/Ho_Chi_Minh").isoformat()=="2026-12-01"
    capacities=daily_capacity(now,"UTC",date_from("2026-12-02"),30)
    assert capacities[date_from("2026-11-30")]==0
    items=[Candidate("low","Low","read_pdf",10,10,"Reason",date_from("2026-11-30")),Candidate("high","High","flashcard",10,100,"Real due",date_from("2026-11-30"))]
    assigned=allocate(items,{date_from("2026-12-01"):10},{})
    assert assigned[0][0].key=="high" and assigned[0][1] is not None and assigned[1][1] is None
    dst=datetime(2026,3,8,6,tzinfo=timezone.utc)
    assert daily_capacity(dst,"America/New_York",date_from("2026-03-10"),480)[date_from("2026-03-08")]==480


def date_from(value):
    from datetime import date
    return date.fromisoformat(value)


def test_frozen_migration_is_additive_and_depends_on_flashcards():
    path=BACKEND_DIR/"migrations/versions/20261130_0003_study_plans.py"
    spec=importlib.util.spec_from_file_location("planner_migration",path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    output=StringIO()
    context=MigrationContext.configure(dialect_name="postgresql",opts={"as_sql":True,"output_buffer":output})
    with Operations.context(context):
        module.upgrade()
    sql=output.getvalue()
    assert sql.count("CREATE TABLE")==3 and "DROP " not in sql and "ALTER TABLE" not in sql
    assert module.down_revision=="20261130_0002"


def test_frozen_study_plan_migration_matches_models_without_importing_them_at_runtime(monkeypatch):
    from sqlalchemy.schema import CreateTable,CreateIndex
    from sqlalchemy.dialects import postgresql
    path=BACKEND_DIR/"migrations/versions/20261130_0003_study_plans.py"
    spec=importlib.util.spec_from_file_location("planner_frozen_metadata",path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    captured=[]
    monkeypatch.setattr(module,"op",SimpleNamespace(execute=lambda sql:captured.append(" ".join(sql.split()))))
    module.upgrade()
    expected=[]
    for model in (StudyPlan,StudyTask,StudySession):
        expected.append(" ".join(str(CreateTable(model.__table__).compile(dialect=postgresql.dialect())).split()))
        expected.extend(" ".join(str(CreateIndex(index).compile(dialect=postgresql.dialect())).split()) for index in sorted(model.__table__.indexes,key=lambda index:index.name))
    assert captured==expected
