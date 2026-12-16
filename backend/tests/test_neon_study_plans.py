"""Opt-in PostgreSQL tests on isolated, already migrated TEST target only."""
import os
import json
from datetime import datetime, timezone
from uuid import uuid4

import pytest

from test_neon_auth_integration import neon_client  # noqa: F401
from test_neon_library import pdf_bytes
from app.core.config import settings
from app.services import study_plans as service
from app.services.study_curriculum import MAP_SYSTEM
from testing.curriculum_fixture import lesson_fixture, topic_fixture
from testing.database import TestDatabaseSafetyError, assert_supported_test_schema

pytestmark=pytest.mark.skipif(os.getenv("STUDYAI_RUN_NEON_AUTH")!="1",reason="Opt-in isolated PostgreSQL study plan test")


@pytest.fixture
def planner_neon(neon_client,monkeypatch,tmp_path):
    client,db=neon_client
    try:
        assert_supported_test_schema(db.connection(),require_study_plans=True)
    except TestDatabaseSafetyError as error:
        pytest.skip(str(error))
    monkeypatch.setattr(settings,"study_plans_enabled",True)
    monkeypatch.setattr(settings,"ai_enabled",False)
    monkeypatch.setattr(settings,"storage_dir",tmp_path)
    monkeypatch.setattr(service,"clock",lambda:datetime(2026,11,30,8,tzinfo=timezone.utc))
    from app.services import ai_provider
    monkeypatch.setattr(ai_provider,"urlopen",lambda *_,**__:pytest.fail("No AI network calls permitted"))
    auth=client.post("/auth/register",json={"email":f"planner-{uuid4().hex}@example.com","display_name":"Planner test","password":"Planner-test-password-2026!"})
    assert auth.status_code==201
    client.headers["Authorization"]=f"Bearer {auth.json()['access_token']}"
    subject=client.post("/subjects",json={"name":f"Planner {uuid4().hex}"}).json()
    upload=client.post(f"/subjects/{subject['id']}/documents",files={"file":("planner.pdf",pdf_bytes(),"application/pdf")})
    assert upload.status_code==201
    return client,{"title":"Exam test","subject_id":subject["id"],"document_ids":[upload.json()["id"]],"exam_date":"2026-12-05","daily_minutes":15,"timezone":"Asia/Ho_Chi_Minh"}


def test_postgres_plan_pdf_progress_history_and_retained_completion(planner_neon):
    client,payload=planner_neon
    created=client.post("/study/plans",json=payload)
    assert created.status_code==201,created.text
    plan=created.json()
    tasks=client.get(f"/study/plans/{plan['id']}/tasks").json()
    assert tasks and tasks[0]["document_id"]==payload["document_ids"][0]
    progress={"status":"completed","expected_version":tasks[0]["version"],"request_id":"pg_study_progress_01","actual_minutes":8}
    response=client.post(f"/study/tasks/{tasks[0]['id']}/progress",json=progress)
    assert response.status_code==200
    assert client.post(f"/study/tasks/{tasks[0]['id']}/progress",json=progress).json()==response.json()
    updated=client.get(f"/study/plans/{plan['id']}").json()
    assert updated["completed_tasks"]==1 and updated["reported_minutes"]==8
    edit=client.patch(f"/study/plans/{plan['id']}",json={**payload,"title":"Changed","expected_version":updated["version"]})
    assert edit.status_code==200 and edit.json()["completed_tasks"]==1
    assert len(client.get(f"/study/plans/{plan['id']}/sessions").json())>=1
    calendar=client.get(f"/study/plans/{plan['id']}/calendar?start=2026-11-30&end=2026-12-05").json()
    assert all(day["planned_minutes"]<=payload["daily_minutes"] for day in calendar)


def test_postgres_shared_budget_and_account_isolation(planner_neon):
    client,payload=planner_neon
    plan=client.post("/study/plans",json=payload).json()
    task=client.get(f"/study/plans/{plan['id']}/tasks").json()[0]
    other=client.post("/auth/register",json={"email":f"other-planner-{uuid4().hex}@example.com","display_name":"Other","password":"Other-planner-password-2026!"})
    assert other.status_code==201
    client.headers["Authorization"]=f"Bearer {other.json()['access_token']}"
    assert client.get("/study/plans").json()==[]
    assert client.get(f"/study/plans/{plan['id']}").status_code==404
    assert client.get(f"/study/tasks/{task['id']}").status_code==404
    assert client.patch(f"/study/tasks/{task['id']}/lesson", json={"explanation": "Không được phép."}).status_code == 404
    assert client.delete(f"/study/plans/{plan['id']}").status_code==404
    assert client.post("/study/plans",json=payload).status_code==404


def test_postgres_goal_and_page_lesson(planner_neon, neon_client, monkeypatch):
    client, payload = planner_neon
    _, db = neon_client
    try:
        assert_supported_test_schema(db.connection(), require_study_goals=True)
    except TestDatabaseSafetyError as error:
        pytest.skip(str(error))
    monkeypatch.setattr(settings, "study_goals_enabled", True)
    assert client.get("/study/status").json()["goals_enabled"] is True
    goal = {"target_score_tenths": 85, "knowledge_level": "foundation"}
    create = client.post("/study/plans", json={**payload, "goal": goal})
    assert create.status_code == 201, create.text
    plan = create.json()
    path = f"/study/plans/{plan['id']}"
    assert client.get(path).json()["goal"] == goal
    tasks = client.get(f"{path}/tasks").json()
    assert tasks and tasks[0]["source_page"] == 1 and tasks[0]["duration_minutes"] == 5
    updated = client.patch(path, json={**payload, "expected_version": plan["version"]})
    assert updated.status_code == 200, updated.text
    assert updated.json()["goal"] == goal


@pytest.mark.parametrize("pilot", [True, False])
def test_postgres_curriculum_publishes_using_existing_schema(planner_neon, neon_client, monkeypatch, pilot):
    client, payload = planner_neon
    _, db = neon_client
    try:
        assert_supported_test_schema(db.connection(), require_study_goals=True, require_study_curriculum=True)
    except TestDatabaseSafetyError as error:
        pytest.skip(str(error))
    monkeypatch.setattr(settings, "study_goals_enabled", True)
    payload = {**payload, "goal":{"target_score_tenths":80,"knowledge_level":"developing"}}
    quote = client.post("/study/curricula/quote",json=payload)
    assert quote.status_code == 200, quote.text
    client.app.state.curriculum_scope = quote.json()["scope_digest"]
    if pilot:
        from uuid import UUID
        client.app.state.curriculum_pilot_draft = UUID(quote.json()["draft_id"])
        assert not client.post("/study/curricula/quote",json=payload).json()["approved"]
    def generate(messages, **_kwargs):
        data = json.loads(messages[-1]["content"])
        if messages[0]["content"] == MAP_SYSTEM:
            return json.dumps({"topics":[topic_fixture(data["chunks"][0], "StudyAI database testing")]})
        return json.dumps({"lessons":[lesson_fixture(data["sources"][0], data["topics"][0])]})
    client.app.state.curriculum_generate = generate
    client.app.state.curriculum_call_limit = quote.json()["generation_calls"]
    assert client.post("/study/curricula/quote",json=payload).json()["approved"]
    if pilot:
        other = {**payload,"title":"Bản nháp ngoài phạm vi"}
        assert not client.post("/study/curricula/quote",json=other).json()["approved"]
        assert client.post("/study/curricula",json=other).status_code == 403
    draft = client.post("/study/curricula",json=payload)
    assert draft.status_code == 200 and draft.json()["status"] == "analyzing", draft.text
    identifier = draft.json()["id"]
    advanced = client.post(f"/study/curricula/{identifier}/advance",json={"expected_successful_calls":0})
    assert advanced.status_code == 200 and advanced.json()["topics"][0]["evidence"][0]["page_start"] == 1
    assert client.post(f"/study/curricula/{identifier}/advance",json={"expected_successful_calls":1}).status_code == 409
    advanced = client.post(f"/study/curricula/{identifier}/advance",json={"expected_successful_calls":1,"confirm_topics":True})
    assert advanced.status_code == 200 and advanced.json()["status"] == "completed"
    client.app.state.curriculum_pilot_draft = None
    publish = client.post(f"/study/curricula/{identifier}/publish",json={"lessons":[{"title":"Bài học đã duyệt","minutes":10}]})
    assert publish.status_code == 201 and publish.json()["generated"], publish.text
    tasks = client.get(f"/study/plans/{identifier}/tasks").json()
    assert len(tasks) == 1 and tasks[0]["has_lesson"] and tasks[0]["scheduled_for"] == "2026-11-30"
    lesson = client.get(f"/study/tasks/{tasks[0]['id']}/lesson")
    assert lesson.status_code == 200 and lesson.json()["sources"][0]["page_start"] == 1
    content_update = client.patch(f"/study/tasks/{tasks[0]['id']}/lesson",
        json={"explanation": "Nội dung cập nhật đã được lưu trên PostgreSQL."})
    assert content_update.status_code == 200, content_update.text
    assert content_update.json()["explanation"] == "Nội dung cập nhật đã được lưu trên PostgreSQL."
    assert client.get(f"/study/tasks/{tasks[0]['id']}/lesson").json()["explanation"] == \
        "Nội dung cập nhật đã được lưu trên PostgreSQL."
    if not pilot:
        from app.services import rag_chat

        monkeypatch.setattr(settings, "ai_embedding_dimensions", 3)
        monkeypatch.setattr(rag_chat, "embed_texts", lambda texts, **kwargs: [[1.0, 0.0, 0.0] for _ in texts])

        def answer(messages):
            source, = json.loads(messages[1]["content"])["sources"]
            return json.dumps({"answer": "Đã đối chiếu đoạn học liệu của bài.", "citations": [source["id"]]})

        monkeypatch.setattr(rag_chat, "complete_chat", answer)
        document_id = payload["document_ids"][0]
        assert client.post(f"/documents/{document_id}/index").status_code == 200
        wrong_pdf = client.post(f"/subjects/{payload['subject_id']}/documents",
                                files={"file": ("wrong.pdf", pdf_bytes("A distinct source."), "application/pdf")})
        assert wrong_pdf.status_code == 201
        request = {"question": "Giải thích bài vừa lưu.", "task_id": tasks[0]["id"]}
        assert client.post("/chat/ask", json={**request, "document_id": wrong_pdf.json()["id"]}).status_code == 422
        answer_result = client.post("/chat/ask", json={**request, "document_id": document_id})
        assert answer_result.status_code == 200, answer_result.text
        citation, = answer_result.json()["citations"]
        assert citation["document_id"] == document_id and citation["page_start"] == 1
        cid = answer_result.json()["conversation_id"]
        follow_up = client.post("/chat/ask", json={"question": "Tóm tắt lại.", "conversation_id": cid})
        assert follow_up.status_code == 200
        assert follow_up.json()["citations"] == [citation]
    monkeypatch.setattr(settings, "flashcards_enabled", True)
    deck_path = f"/study/tasks/{tasks[0]['id']}/flashcards"
    deck = client.post(deck_path)
    assert deck.status_code == 200 and client.post(deck_path).json() == deck.json()
    quiz = client.post("/quizzes", json={"task_id":tasks[0]["id"], "document_id":payload["document_ids"][0],
        "title":"Kiểm tra nguồn", "questions":[{
            "prompt":f"Đoạn nguồn mô tả tình huống số {number} như thế nào?", "options":["A","B","C","D"],
            "correct_index":0, "explanation":"Đối chiếu nội dung ở trang 1.", "source_page":1,
        } for number in range(5)]})
    assert quiz.status_code == 201, quiz.text
    quiz_id = quiz.json()["id"]
    for _ in range(2):
        exam = client.get(f"/quizzes/{quiz_id}").json()
        submitted = client.post(f"/quizzes/{quiz_id}/submissions", json={"request_id":exam["submission_id"],
            "revision":exam["revision"], "answers":{question["id"]:1 for question in exam["questions"]}})
        assert submitted.status_code == 200
        assert client.get(f"/quiz-results/{submitted.json()['id']}").json()["task_id"] == tasks[0]["id"]
    path = f"/study/plans/{identifier}/adaptation"
    proposal = client.get(path).json()
    assert proposal["reviews"][0]["level"] == "review" and proposal["changes"][0]["new_minutes"] == 15
    assert client.post(path, json={"fingerprint":proposal["fingerprint"]}).status_code == 200
    assert client.get(path).json()["changes"] == []
