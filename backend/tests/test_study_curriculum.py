from datetime import date, datetime, timedelta
import json
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
import httpx
import pytest

from app.services.ai_provider import AIProviderError
from app.services.study_curriculum import (DYNAMIC_LESSON_SYSTEM, DYNAMIC_SINGLE_LESSON_SYSTEM, LESSON_SYSTEM,
    MAP_SYSTEM, SINGLE_SYSTEM, lesson_order, maximum_reductions, response_schema)
from fastapi import HTTPException
from google.genai import types
from scripts.run_gemini_curriculum_test import ACTIVE, CurriculumTransport, scoped_pilot_ledger
from testing.gemini_demo_ledger import DemoLedger
from testing.curriculum_fixture import lesson_fixture, topic_fixture
from testing.local_app import local_test_app
from testing.pdf_fixture import pdf_bytes


def test_interactive_reading_lesson_persists_only_verified_content(tmp_path, monkeypatch):
    from app.api import study_plans as routes

    calls = []
    outcome = "quota"

    def dynamic_fixture(source, topic):
        original = lesson_fixture(source, topic)
        identity = {key: original[key] for key in ("title", "kind", "source_refs", "topic_refs", "requires", "evidence")}
        return identity | {"blocks": [
            {"type": "paragraph", "text": "Primary keys identify rows in a table.", "refs": [source["ref"]]},
            {"type": "question", "text": "What identifies a row?", "answer": "A primary key identifies the row.", "refs": [source["ref"]]},
        ]}

    def generate(messages, *, max_output_tokens):
        calls.append(messages)
        if outcome == "quota":
            raise AIProviderError("Gemini đã chạm giới hạn lượt gọi.", status_code=429)
        data = json.loads(messages[-1]["content"])
        if "chunks" in data:
            topic = topic_fixture(data["chunks"][0], "Primary keys")
            topic["evidence"][0].pop("page_start")
            topic["evidence"][0].pop("page_end")
            return json.dumps({"topics": [topic]})
        source = data["sources"][0]
        if "topics" in data:
            assert source["text"]
            return json.dumps({"lessons": [dynamic_fixture(source, data["topics"][0])]})
        topic = topic_fixture(source, "Primary keys")
        lesson = dynamic_fixture(source, topic)
        if outcome == "invalid":
            lesson["evidence"][0]["quote"] = "Primary keys identify mythical dragons."
        else:
            lesson["evidence"][0]["page_start"] = 99
        topic.pop("objective")
        topic["evidence"] = lesson["evidence"]
        return json.dumps({"topics": [topic], "lessons": [lesson]})

    monkeypatch.setattr(routes, "interactive_generation", lambda: generate)
    with local_test_app(tmp_path) as app, TestClient(app) as client:
        def register():
            response = client.post("/auth/register", json={"email": f"{uuid4().hex}@example.com",
                "display_name": "Lesson TEST", "password": "Study-plan-offline-test!"})
            assert response.status_code == 201, response.text
            return response.json()["access_token"]

        owner, other = register(), register()
        client.headers["Authorization"] = f"Bearer {owner}"
        subject = client.post("/subjects", json={"name": "Databases"}).json()
        text = "Primary keys identify rows in a table. Foreign keys link the rows of one table to records in another table."
        upload = client.post(f"/subjects/{subject['id']}/documents", files={"file": ("keys.pdf", pdf_bytes(text), "application/pdf")})
        assert upload.status_code == 201, upload.text
        payload = {"title": "Review keys", "subject_id": subject["id"], "document_ids": [upload.json()["id"]],
                   "exam_date": str(date.today()+timedelta(days=4)), "daily_minutes": 15, "timezone": "Asia/Ho_Chi_Minh",
                   "goal": {"target_score_tenths": 85, "knowledge_level": "foundation"}}
        quote = client.post("/study/curricula/quote", json=payload)
        assert quote.status_code == 200 and quote.json()["approved"]
        draft = client.post("/study/curricula", json=payload)
        assert draft.status_code == 200 and draft.json()["id"] == quote.json()["draft_id"] and not calls
        preview = client.post("/study/plans/preview", json=payload).json()
        plan = client.post("/study/plans", json=payload | {"preview_fingerprint": preview["fingerprint"]}).json()
        task = client.get(f"/study/plans/{plan['id']}/tasks").json()[0]
        path = f"/study/tasks/{task['id']}"
        assert client.get(f"{path}/lesson").status_code == 404 and not calls
        assert client.post(f"{path}/lesson").status_code == 429
        assert client.get(f"{path}/lesson").status_code == 404
        assert client.post(f"{path}/lesson").status_code == 429 and len(calls) == 1
        outcome = "invalid"
        assert client.post(f"{path}/lesson", params={"retry": True}).status_code == 502
        outcome = "valid"
        response = client.post(f"{path}/lesson", params={"retry": True})
        assert response.status_code == 200, response.text
        lesson = response.json()
        assert lesson["title"] == "Primary keys" and lesson["sources"][0]["page_start"] == 1
        assert [block["type"] for block in lesson["blocks"]] == ["paragraph", "question"]
        assert lesson["explanation"] is None
        assert client.get(path).json()["has_lesson"] and lesson["requires_quiz"]
        assert client.get(f"{path}/lesson").json() == client.post(f"{path}/lesson").json() == lesson
        assert len(calls) == 3
        assert client.post(f"{path}/flashcards").status_code == 200
        document_id = upload.json()["id"]
        assert client.post(f"/documents/{document_id}/index").status_code == 200
        reply = client.post("/chat/ask", json={"document_id": document_id, "task_id": task["id"],
                                              "question": "What do primary keys identify?"})
        assert reply.status_code == 200 and reply.json()["citations"][0]["page_start"] == 1, reply.text
        suggested = client.post(f"/documents/{document_id}/quiz-suggestions", json={"task_id": task["id"], "count": 5})
        assert suggested.status_code == 200 and len(suggested.json()["questions"]) == 5, suggested.text
        snapshot = client.get(path).json()
        progress = {"status": "completed", "expected_version": snapshot["version"], "request_id": "complete_after_quiz", "actual_minutes": 15}
        assert client.post(f"{path}/progress", json=progress).status_code == 409
        quiz = client.post("/quizzes", json={"document_id": upload.json()["id"], "task_id": task["id"], "title": "Keys",
            "questions": [{"prompt": "What identifies a row?", "options": ["Primary key", "A label", "An image", "A folder"],
                           "correct_index": 0, "explanation": "A primary key identifies the row.", "source_page": 1}]})
        assert quiz.status_code == 201, quiz.text
        exam = client.get(f"/quizzes/{quiz.json()['id']}").json()
        result = client.post(f"/quizzes/{quiz.json()['id']}/submissions", json={"request_id": exam["submission_id"],
            "revision": exam["revision"], "answers": {exam["questions"][0]["id"]: 0}})
        assert result.status_code == 200 and result.json()["score"] == 1, result.text
        assert client.get(f"/quiz-results/{result.json()['id']}").json()["task_id"] == task["id"]
        assert client.get(f"{path}/lesson").json()["quiz_attempts"] == 1
        assert client.post(f"{path}/progress", json=progress).status_code == 200
        draft_path = f"/study/curricula/{draft.json()['id']}"
        mapped = client.post(f"{draft_path}/advance", json={"expected_successful_calls": 0})
        assert mapped.status_code == 200 and mapped.json()["phase"] == "lesson", mapped.text
        assert mapped.json()["topics"][0]["evidence"][0]["page_start"] == 1
        composed = client.post(f"{draft_path}/advance", json={"expected_successful_calls": 1, "confirm_topics": True})
        assert composed.status_code == 200 and composed.json()["status"] == "completed", composed.text
        published = client.post(f"{draft_path}/publish", json={"lessons": [{"title": "Primary keys by topic", "minutes": 10}]})
        assert published.status_code == 201 and published.json()["generated"], published.text
        generated = client.get(f"/study/plans/{published.json()['id']}/tasks").json()[0]
        assert client.get(f"/study/tasks/{generated['id']}/lesson").json()["requires_quiz"]
        assert len(calls) == 5
        client.headers["Authorization"] = f"Bearer {other}"
        assert client.get(f"{path}/lesson").status_code == client.post(f"{path}/lesson").status_code == 404


def test_reduction_request_budget_counts_recursive_groups():
    assert maximum_reductions(1) == 0
    assert maximum_reductions(4) == 1
    assert maximum_reductions(5) == 3


def test_gemini_wire_schema_agrees_with_backend_requirements():
    topic = response_schema(MAP_SYSTEM)["properties"]["topics"]["items"]
    assert "objective" in topic["required"]
    evidence = topic["properties"]["evidence"]["items"]
    assert {"chunk_id", "page_start", "page_end", "quote"} == set(evidence["required"])
    schema = response_schema(LESSON_SYSTEM)
    lesson = schema["properties"]["lessons"]["items"]
    assert {"topic_refs", "evidence", "check_answer", "example"} <= set(lesson["required"])
    assert types.GenerateContentConfig(response_json_schema=schema).response_json_schema == schema
    assert set(lesson["properties"]["topic_refs"]) == {"type", "items"}
    assert set(evidence["properties"]["page_start"]) == {"type"}
    for prompt in (DYNAMIC_LESSON_SYSTEM, DYNAMIC_SINGLE_LESSON_SYSTEM):
        dynamic = response_schema(prompt)
        fields = dynamic["properties"]["lessons"]["items"]
        assert "blocks" in fields["required"] and "objective" not in fields["properties"]
        assert "page_start" not in fields["properties"]["evidence"]["items"]["properties"]
        assert types.GenerateContentConfig(response_json_schema=dynamic).response_json_schema == dynamic


def test_reordering_respects_prerequisites_and_stable_numbering():
    lessons = [{"requires":[]}, {"requires":[1]}, {"requires":[]}]
    assert lesson_order(lessons, [3,1,2]) == [3,1,2]
    for invalid in ([2,3,1], [1,1,3]):
        with pytest.raises(HTTPException) as error:
            lesson_order(lessons, invalid)
        assert error.value.status_code == 422


def test_curriculum_transport_requires_active_operation_and_persists_one_request(tmp_path):
    path = tmp_path/"curriculum.sqlite3"
    limits = {"chat":1,"embedding":0}
    ledger = DemoLedger(path, "curriculum-test", initialize=True, limits=limits)
    sent = []

    def respond(request):
        sent.append(request)
        return httpx.Response(200, json={})

    with httpx.Client(transport=CurriculumTransport(ledger, httpx.MockTransport(respond))) as client:
        url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
        content = {"generationConfig":{"maxOutputTokens":8192}}
        with pytest.raises(AIProviderError) as outside:
            client.post(url,json=content)
        assert outside.value.status_code == 403 and not sent
        token = ACTIVE.set(True)
        try:
            assert client.post(url,json=content).status_code == 200
            with pytest.raises(AIProviderError) as exhausted:
                client.post(url,json=content)
            assert exhausted.value.status_code == 429 and len(sent) == 1
        finally:
            ACTIVE.reset(token)
    assert DemoLedger(path,"curriculum-test",limits=limits).status()["remaining"] == {"chat":0,"embedding":0}


def test_two_step_pilot_ledger_is_separate_for_each_approved_profile(tmp_path):
    legacy = tmp_path / "gemini-study-curriculum-two-step-pilot-v1.sqlite3"
    first = scoped_pilot_ledger(legacy, "a" * 64)
    second = scoped_pilot_ledger(legacy, "b" * 64)
    assert first != legacy and second != legacy and first != second
    assert first.name == "gemini-study-curriculum-two-step-pilot-v1-aaaaaaaaaaaaaaaa.sqlite3"


@pytest.mark.parametrize("single", [False, True])
def test_curriculum_scope_preview_publish_lesson_persistence_and_owner(tmp_path, single):
    def register(client):
        result = client.post("/auth/register", json={"email":f"{uuid4().hex}@example.com", "display_name":"Curriculum TEST",
                                                    "password":"Study-plan-offline-test!"})
        assert result.status_code == 201
        return result.json()["access_token"]

    with local_test_app(tmp_path) as app, TestClient(app) as client:
        owner, other = register(client), register(client)
        client.headers["Authorization"] = f"Bearer {owner}"
        subject = client.post("/subjects",json={"name":"Cơ sở dữ liệu"}).json()
        upload = client.post(f"/subjects/{subject['id']}/documents",files={"file":("keys.pdf",pdf_bytes("Primary keys identify rows."),"application/pdf")})
        payload = {"title":"Ôn tập", "subject_id":subject["id"], "document_ids":[upload.json()["id"]],
                   "exam_date":str(date.today()+timedelta(days=4)),"daily_minutes":15,"timezone":"Asia/Ho_Chi_Minh",
                   "goal":{"target_score_tenths":85,"knowledge_level":"foundation"}}
        app.state.curriculum_single = single
        quote = client.post("/study/curricula/quote",json=payload)
        assert quote.status_code == 200, quote.text
        assert quote.json()["text_pages"] == [1] and not quote.json()["approved"]
        assert client.post("/study/curricula",json=payload).status_code == 403
        calls = []
        def generate(messages, *, max_output_tokens):
            calls.append(messages)
            data = json.loads(messages[-1]["content"])
            if messages[0]["content"] == MAP_SYSTEM:
                return json.dumps({"topics":[topic_fixture(data["chunks"][0], "Primary keys")]})
            if messages[0]["content"] == SINGLE_SYSTEM:
                source = data["sources"][0]
                assert "chunk_id" not in source and max_output_tokens == 8192
                topic = topic_fixture(source | {"chunk_id": None}, "Primary keys")
                lesson = lesson_fixture(source, topic)
                topic.pop("objective")
                return json.dumps({"topics":[topic | {"evidence":lesson["evidence"]}], "lessons":[lesson]})
            return json.dumps({"lessons":[lesson_fixture(data["sources"][0], data["topics"][0])]}, ensure_ascii=False)
        app.state.curriculum_scope = quote.json()["scope_digest"]
        app.state.curriculum_generate = generate
        app.state.curriculum_call_limit = quote.json()["generation_calls"]
        assert client.post("/study/curricula",json={**payload,"page_end":2}).status_code == 422
        response = client.post("/study/curricula",json=payload)
        assert response.status_code == 200, response.text
        draft = response.json()
        assert draft["status"] == "analyzing" and draft["successful_calls"] == 0
        path = f"/study/curricula/{draft['id']}"
        assert client.post("/study/curricula",json=payload).json() == draft and len(calls) == 0
        first = client.post(f"{path}/advance",json={"expected_successful_calls":0})
        assert first.status_code == 200 and first.json()["phase"] == ("complete" if single else "lesson") and first.json()["successful_calls"] == 1
        assert client.post(f"{path}/advance",json={"expected_successful_calls":0}).status_code == 409
        if not single:
            assert first.json()["topics"][0]["objective"]
            assert client.post(f"{path}/advance",json={"expected_successful_calls":1}).status_code == 409
            assert len(calls) == 1
        response = first if single else client.post(f"{path}/advance",json={"expected_successful_calls":1,"confirm_topics":True})
        assert response.status_code == 200, response.text
        draft = response.json()
        assert draft["status"] == "completed" and draft["lessons"][0]["scheduled_for"] is None
        assert draft["validation"] == {"stage":"lesson","valid_lessons":[1],"issues":[]}
        assert len(calls) == (1 if single else 2)
        edits = {"lessons":[{"title":"Khóa chính và định danh", "minutes":12}]}
        preview = client.post(f"{path}/preview",json=edits)
        assert preview.json()["lessons"][0]["scheduled_for"] is not None
        assert client.get("/study/plans").json() == []
        published = client.post(f"{path}/publish",json=edits)
        assert published.status_code == 201, published.text
        assert published.json()["id"] == draft["id"] and published.json()["generated"]
        assert client.post(f"{path}/publish",json=edits).json()["id"] == draft["id"]
        tasks = client.get(f"/study/plans/{draft['id']}/tasks").json()
        assert len(tasks) == 1 and tasks[0]["has_lesson"]
        lesson_path = f"/study/tasks/{tasks[0]['id']}/lesson"
        lesson = client.get(lesson_path).json()
        assert lesson["title"] == edits["lessons"][0]["title"] and lesson["sources"][0]["page_start"] == 1
        changed = client.patch(lesson_path, json={"explanation": "Giải thích được sinh viên chỉnh sửa."})
        assert changed.status_code == 200 and changed.json()["explanation"] == "Giải thích được sinh viên chỉnh sửa."
        assert changed.json()["sources"] == lesson["sources"] and changed.json()["evidence"] == lesson["evidence"]
        assert client.get(lesson_path).json()["explanation"] == "Giải thích được sinh viên chỉnh sửa."
        assert client.patch(lesson_path, json={}).status_code == 422
        assert client.patch(lesson_path, json={"source_refs": [999]}).status_code == 422
        deck_path = f"/study/tasks/{tasks[0]['id']}/flashcards"
        deck = client.post(deck_path)
        assert deck.status_code == 200 and client.post(deck_path).json() == deck.json()
        cards = client.get(f"/flashcards/cards?deck_id={deck.json()}").json()
        assert len(cards) == 1 and cards[0]["answer"] == lesson["check_answer"]
        quiz_payload = {"document_id":upload.json()["id"],"task_id":tasks[0]["id"],"title":"Kiểm tra bài học",
            "questions":[{"prompt":f"Khóa chính có tác dụng gì trong tình huống {number}?",
                          "options":["Định danh bản ghi","Xóa bảng","Xóa tệp","Đổi tên tệp"],
                          "correct_index":0,"explanation":"Theo nội dung bài học.","source_page":1} for number in range(5)]}
        assert client.post("/quizzes",json={**quiz_payload,"questions":[
            quiz_payload["questions"][0] | {"source_page":2}
        ]}).status_code == 422
        quiz = client.post("/quizzes",json=quiz_payload)
        assert quiz.status_code == 201, quiz.text
        assert client.get(f"/study/tasks/{tasks[0]['id']}").json()["quiz_id"] == quiz.json()["id"]
        assert client.post("/quizzes",json=quiz_payload).status_code == 409
        assert client.post(f"/study/plans/{draft['id']}/reschedule",json={"expected_version":published.json()["version"]}).status_code == 200
        adaptation_path = f"/study/plans/{draft['id']}/adaptation"
        initial = client.get(adaptation_path).json()
        assert initial["reviews"][0]["level"] == "insufficient" and initial["changes"] == []
        assessment_path = f"/study/assessments?plan_id={draft['id']}"
        assert client.get(assessment_path).json()[0]["level"] == "insufficient"
        quiz_id = quiz.json()["id"]
        for _ in range(2):
            exam = client.get(f"/quizzes/{quiz_id}").json()
            assert client.post(f"/quizzes/{quiz_id}/submissions",json={
                "request_id":exam["submission_id"],"revision":exam["revision"],
                "answers":{question["id"]:1 for question in exam["questions"]},
            }).status_code == 200
        proposal = client.get(adaptation_path).json()
        assert proposal["reviews"][0]["level"] == "review"
        assessments = client.get(assessment_path).json()
        assert len(assessments) == 1
        assert {key: assessments[0][key] for key in proposal["reviews"][0]} == proposal["reviews"][0]
        assert proposal["changes"][0]["new_minutes"] > proposal["changes"][0]["old_minutes"]
        assert client.post(adaptation_path,json={"fingerprint":initial["fingerprint"]}).status_code == 409
        assert client.post(adaptation_path,json={"fingerprint":proposal["fingerprint"]}).status_code == 200
        assert client.get(adaptation_path).json()["changes"] == []
        if single:
            def wrong_page(messages, *, max_output_tokens):
                mocked = json.loads(generate(messages, max_output_tokens=max_output_tokens))
                mocked["lessons"][0]["evidence"][0]["page_end"] += 1
                return json.dumps(mocked)

            app.state.curriculum_generate = wrong_page
            trial = client.post("/study/curricula", json={**payload, "title":"Nguồn sai trang"})
            trial_path = f"/study/curricula/{trial.json()['id']}"
            rejected = client.post(f"{trial_path}/advance", json={"expected_successful_calls":0})
            assert rejected.status_code == 200 and rejected.json()["status"] == "failed"
            assert any(issue["code"] == "invalid_page" and issue["lesson"] == 1
                       for issue in rejected.json()["validation"]["issues"])
            assert rejected.json()["lessons"] == []
            assert client.get(trial_path).json() == rejected.json()
            assert client.post(f"{trial_path}/publish", json=edits).status_code == 409
            assert len(client.get("/study/plans").json()) == 1
        client.headers["Authorization"] = f"Bearer {other}"
        assert client.get(path).status_code == 404
        assert client.get(lesson_path).status_code == 404
        assert client.patch(lesson_path, json={"explanation": "Nội dung trái chủ sở hữu."}).status_code == 404
        assert client.post(deck_path).status_code == 404
        assert client.get(adaptation_path).status_code == 404
        assert client.get(assessment_path).status_code == 404
        assert client.get("/study/assessments").json() == []
    with local_test_app(tmp_path) as app, TestClient(app) as client:
        client.headers["Authorization"] = f"Bearer {owner}"
        assert client.get(lesson_path).json()["check_answer"] == "Đối chiếu giải thích với đoạn nguồn đã dẫn."


def test_generated_plan_goal_update_recalculates_pending_lessons_and_preserves_completed(tmp_path, monkeypatch):
    def register(client):
        result = client.post("/auth/register", json={"email":f"{uuid4().hex}@example.com",
            "display_name":"Curriculum goal TEST","password":"Study-plan-offline-test!"})
        assert result.status_code == 201
        return result.json()["access_token"]

    from app.services import study_plans

    fixed_now = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).replace(hour=12,minute=0,second=0,microsecond=0)
    today = fixed_now.date()
    monkeypatch.setattr(study_plans, "clock", lambda: fixed_now)
    with local_test_app(tmp_path) as app, TestClient(app) as client:
        client.headers["Authorization"] = f"Bearer {register(client)}"
        subject = client.post("/subjects", json={"name":"Cơ sở dữ liệu"}).json()
        upload = client.post(f"/subjects/{subject['id']}/documents",
            files={"file":("keys.pdf",pdf_bytes("Primary keys identify rows."),"application/pdf")})
        assert upload.status_code == 201
        payload = {"title":"Lộ trình cá nhân hóa","subject_id":subject["id"],"document_ids":[upload.json()["id"]],
            "exam_date":str(today+timedelta(days=5)),"daily_minutes":60,"timezone":"Asia/Ho_Chi_Minh",
            "goal":{"target_score_tenths":90,"knowledge_level":"foundation"}}
        app.state.curriculum_single = True
        quote = client.post("/study/curricula/quote", json=payload)
        assert quote.status_code == 200, quote.text

        calls = []
        def generate(messages, *, max_output_tokens):
            data = json.loads(messages[-1]["content"])
            calls.append(data)
            assert data["goal"] == payload["goal"]
            assert data["daily_minutes"] == 60 and data["days_until_exam"] == 5
            source = data["sources"][0]
            topic = topic_fixture(source | {"chunk_id":None}, "Primary keys")
            lessons = [lesson_fixture(source, topic, title=f"Lesson {number}") for number in range(1,4)]
            for lesson in lessons:
                lesson["kind"] = "core"
            topic.pop("objective")
            topic["evidence"] = lessons[0]["evidence"]
            return json.dumps({"topics":[topic],"lessons":lessons}, ensure_ascii=False)

        app.state.curriculum_scope = quote.json()["scope_digest"]
        app.state.curriculum_generate = generate
        app.state.curriculum_call_limit = quote.json()["generation_calls"]
        draft = client.post("/study/curricula", json=payload)
        assert draft.status_code == 200, draft.text
        draft_path = f"/study/curricula/{draft.json()['id']}"
        analyzed = client.post(f"{draft_path}/advance", json={"expected_successful_calls":0})
        assert analyzed.status_code == 200 and analyzed.json()["status"] == "completed", analyzed.text
        assert len(calls) == 1
        edits = {"lessons":[{"title":lesson["title"],"minutes":lesson["minutes"]}
                            for lesson in analyzed.json()["lessons"]]}
        published = client.post(f"{draft_path}/publish", json=edits)
        assert published.status_code == 201, published.text
        plan_id = published.json()["id"]
        outline = client.get(f"/study/plans/{plan_id}/outline")
        assert outline.status_code == 200 and outline.json()["topic_count"] == 1

        tasks = client.get(f"/study/plans/{plan_id}/tasks").json()
        schedule_only = payload | {"exam_date":str(today+timedelta(days=6)),"daily_minutes":30}
        schedule_preview = client.post(f"/study/plans/{plan_id}/preview",
            json=schedule_only | {"expected_version":published.json()["version"]})
        assert schedule_preview.status_code == 200, schedule_preview.text
        assert {item["minutes"] for item in schedule_preview.json()["proposed"]} == {20}
        assert len({item["scheduled_for"] for item in schedule_preview.json()["proposed"]}) > 1

        completed = tasks[0]
        completed_date = completed["scheduled_for"]
        progress = client.post(f"/study/tasks/{completed['id']}/progress", json={
            "status":"completed","expected_version":completed["version"],
            "request_id":f"goal_update_{uuid4().hex}",
        })
        assert progress.status_code == 200, progress.text

        changed = payload | {"exam_date":str(today+timedelta(days=6)),"daily_minutes":30,
            "goal":{"target_score_tenths":70,"knowledge_level":"confident"}}
        expected_version = client.get(f"/study/plans/{plan_id}").json()["version"]
        preview = client.post(f"/study/plans/{plan_id}/preview",
            json=changed | {"expected_version":expected_version})
        assert preview.status_code == 200, preview.text
        proposed = preview.json()["proposed"]
        assert preview.json()["completed_count"] == 1 and len(proposed) == 2
        assert {item["minutes"] for item in proposed} == {10}
        updated = client.patch(f"/study/plans/{plan_id}", json=changed | {
            "expected_version":expected_version,"preview_fingerprint":preview.json()["fingerprint"],
        })
        assert updated.status_code == 200, updated.text
        assert updated.json()["exam_date"] == changed["exam_date"]
        assert updated.json()["goal"] == changed["goal"]
        final_tasks = client.get(f"/study/plans/{plan_id}/tasks").json()
        final_completed = next(task for task in final_tasks if task["id"] == completed["id"])
        pending = [task for task in final_tasks if task["status"] != "completed"]
        assert final_completed["status"] == "completed" and final_completed["scheduled_for"] == completed_date
        assert len(pending) == 2 and {task["duration_minutes"] for task in pending} == {10}
        assert len(calls) == 1
