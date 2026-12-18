from datetime import datetime,timezone
import json
from types import SimpleNamespace
from uuid import UUID,uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select,delete

from test_document_learning import learning_client,quiz_payload  # noqa: F401
from test_flashcards import memory_client,make_deck  # noqa: F401
from test_auth import FakeSession
from test_study_plans import planner_client  # noqa: F401
from app.api.dependencies import get_current_user,get_db
from app.core.config import settings
from app.main import create_app
from app.models.study import Document,DocumentChunk,Quiz,QuizQuestion,Subject
from app.models.flashcards import FlashcardDeck
from app.services import quiz_learning as quizzes
from app.services import document_summary as summaries
from app.services.ai_provider import AIProviderError
from testing.pdf_fixture import pdf_bytes


def test_study_plan_subject_reference_is_a_409_not_system_error(planner_client):
    from app.models.study_plans import StudyPlan
    from datetime import date
    client,db,subject,document,*_=planner_client
    plan=StudyPlan(user_id=subject.user_id,subject_id=subject.id,title="Keep plan",exam_date=date(2030,1,1),timezone="Asia/Ho_Chi_Minh",daily_minutes=10,document_ids=[])
    db.add(plan);db.commit()
    db.execute(delete(Document).where(Document.id==document.id));db.commit()
    assert client.delete(f"/subjects/{subject.id}").status_code==409
    assert db.get(StudyPlan,plan.id) is not None


def test_pdf_hundred_page_limit_is_enforced_with_real_parser(tmp_path):
    from pypdf import PdfWriter
    from fastapi import HTTPException
    from app.services.pdf_processing import extract_pdf
    path=tmp_path/"too-many-pages.pdf"
    writer=PdfWriter()
    for _ in range(101):writer.add_blank_page(width=100,height=100)
    writer.write(path)
    assert settings.pdf_max_pages==100
    with pytest.raises(HTTPException) as error:extract_pdf(path,settings.pdf_max_pages,30)
    assert error.value.status_code==422


@pytest.mark.parametrize("count",[5,10,15])
def test_generated_quiz_exact_count_four_options_and_valid_source(learning_client,monkeypatch,count):
    client,db,_,document,*_=learning_client
    calls=[]
    def generate(messages):
        data=json.loads(messages[1]["content"]);calls.append(data)
        return json.dumps({"questions":[{"prompt":f"Question {i}","options":["A","B","C","D"],"correct_index":i%4,"explanation":"Source explanation","chunk_id":data["sources"][0]["id"]} for i in range(data["required_questions"])]})
    monkeypatch.setattr(quizzes,"complete_chat",generate)
    response=client.post(f"/documents/{document.id}/quiz-suggestions",json={"count":count})
    assert response.status_code==200,response.text
    data=response.json();assert len(data["questions"])==count
    assert all(len(q["options"])==4 and 0<=q["correct_index"]<4 for q in data["questions"])
    assert data["source_sampled"] and len(calls)==1
    assert sum(len(piece["text"]) for piece in calls[0]["sources"])<=14000
    assert db.scalar(select(Quiz.id)) is None


def test_mock_generated_quiz_can_be_saved_graded_and_reopened(learning_client,monkeypatch):
    client,db,_,document,*_=learning_client
    def generate(messages):
        source=json.loads(messages[1]["content"])["sources"][0]["id"]
        return json.dumps({"questions":[{"prompt":f"Question {i}?","options":["A","B","C","D"],
            "correct_index":0,"explanation":f"Explanation {i}","chunk_id":source} for i in range(5)]})
    monkeypatch.setattr(quizzes,"complete_chat",generate)
    suggested=client.post(f"/documents/{document.id}/quiz-suggestions",json={"page_start":1,"page_end":1,"count":5})
    assert suggested.status_code==200,suggested.text
    assert db.scalar(select(Quiz.id)) is None
    created=client.post("/quizzes",json={"document_id":str(document.id),"title":"Mock generated quiz",
        "questions":suggested.json()["questions"]})
    assert created.status_code==201,created.text
    exam=client.get(f"/quizzes/{created.json()['id']}").json()
    assert len(exam["questions"])==5
    assert all("correct_index" not in question and "explanation" not in question for question in exam["questions"])
    answers={question["id"]:0 for question in exam["questions"]}
    submission={"request_id":exam["submission_id"],"revision":exam["revision"],"answers":answers}
    result=client.post(f"/quizzes/{created.json()['id']}/submissions",json=submission)
    assert result.status_code==200 and result.json()["score"]==5
    reopened=client.get(f"/quiz-results/{result.json()['id']}")
    assert reopened.status_code==200
    assert reopened.json()["snapshot_available"] is True
    assert {question["explanation"] for question in reopened.json()["questions"]}=={f"Explanation {i}" for i in range(5)}
    assert len(client.get(f"/quiz-results?quiz_id={created.json()['id']}").json())==1


@pytest.mark.parametrize("problem",["short","options","duplicate","index","source","json"])
def test_invalid_ai_quiz_never_becomes_saved_quiz(learning_client,monkeypatch,problem):
    client,db,_,document,*_=learning_client
    def generate(messages):
        source=json.loads(messages[1]["content"])["sources"][0]["id"]
        questions=[{"prompt":f"Q {i}","options":["A","B","C","D"],"correct_index":0,"explanation":"From source","chunk_id":source} for i in range(5)]
        if problem=="short":questions.pop()
        if problem=="options":questions[0]["options"].pop()
        if problem=="duplicate":questions[1]["prompt"]="  Q   0 "
        if problem=="index":questions[0]["correct_index"]=4
        if problem=="source":questions[0]["chunk_id"]=str(uuid4())
        return "not-json" if problem=="json" else json.dumps({"questions":questions})
    monkeypatch.setattr(quizzes,"complete_chat",generate)
    assert client.post(f"/documents/{document.id}/quiz-suggestions",json={"count":5}).status_code==502
    assert db.scalar(select(Quiz.id)) is None


def test_statistics_snapshot_counts_idempotency_subject_filter_and_isolation(learning_client):
    client,db,subject,document,app,owner,other=learning_client
    empty=client.get("/quiz-statistics").json()
    assert empty["attempt_count"]==0 and empty["accuracy_percentage"] is None
    quiz=client.post("/quizzes",json=quiz_payload(document)).json()
    exam=client.get(f"/quizzes/{quiz['id']}").json()
    first=exam["questions"][0];row=db.get(QuizQuestion,UUID(first["id"]))
    payload={"request_id":exam["submission_id"],"revision":exam["revision"],"answers":{first["id"]:row.correct_index}}
    result=client.post(f"/quizzes/{quiz['id']}/submissions",json=payload).json()
    assert (result["correct_count"],result["incorrect_count"],result["unanswered_count"],result["wrong_count"])==(1,0,1,1)
    assert client.post(f"/quizzes/{quiz['id']}/submissions",json=payload).json()==result
    assert client.get(f"/quiz-results/{result['id']}?wrong_only=true").json()["unanswered_count"]==1
    row.correct_index=1-row.correct_index;db.commit()
    stats=client.get(f"/quiz-statistics?subject_id={subject.id}").json()
    assert stats["attempt_count"]==1 and stats["total_correct"]==1 and stats["total_incorrect"]==1 and stats["accuracy_percentage"]==50
    assert stats["topics_supported"] is False
    app.dependency_overrides[get_current_user]=lambda:SimpleNamespace(id=other)
    assert client.get("/quiz-statistics").json()["attempt_count"]==0
    assert client.get(f"/quiz-statistics?subject_id={subject.id}").status_code==404


def test_subject_fk_conflict_is_409_and_preserves_related_flashcards(memory_client):
    client,db,subject,document,*_=memory_client
    deck=make_deck(client,subject)
    db.execute(delete(Document).where(Document.id==document.id));db.commit()
    response=client.delete(f"/subjects/{subject.id}")
    assert response.status_code==409,response.text
    assert db.get(Subject,subject.id) is not None and db.get(FlashcardDeck,UUID(deck["id"])) is not None


def test_repeated_upload_keeps_same_file_document_and_chunk_ids(memory_client,monkeypatch,tmp_path):
    client,db,subject,_,*_=memory_client
    monkeypatch.setattr(settings,"storage_dir",tmp_path)
    raw=pdf_bytes("Persistent PDF upload replay test.")
    first=client.post(f"/subjects/{subject.id}/documents",files={"file":("first.pdf",raw,"application/pdf")})
    assert first.status_code==201,first.text
    chunks=client.get(f"/documents/{first.json()['id']}/chunks").json()
    second=client.post(f"/subjects/{subject.id}/documents",files={"file":("renamed.pdf",raw,"application/pdf")})
    assert second.status_code==201 and second.json()["id"]==first.json()["id"]
    assert client.get(f"/documents/{first.json()['id']}/chunks").json()==chunks
    assert len(list(tmp_path.glob("*/*.pdf")))==1
    assert client.post(f"/documents/{first.json()['id']}/process").status_code==200
    assert client.get(f"/documents/{first.json()['id']}/chunks").json()==chunks


def test_document_chunks_can_be_read_for_one_owned_pdf_page(memory_client):
    client, db, _, document, app, owner, other = memory_client
    db.add_all([
        DocumentChunk(document_id=document.id, user_id=owner, chunk_index=index, text=content,
                      page_start=start, page_end=end)
        for index, (content, start, end) in enumerate([
            ("Text from page one.", 1, 1), ("Text from page two.", 2, 2), ("Legacy range.", 2, 3),
        ])
    ])
    db.commit()
    endpoint = f"/documents/{document.id}/chunks"
    assert len(client.get(endpoint).json()) == 3
    assert [chunk["text"] for chunk in client.get(endpoint, params={"page": 2}).json()] == ["Text from page two."]
    assert client.get(endpoint, params={"page": 3}).json() == []
    assert client.get(endpoint, params={"page": 4}).status_code == 422
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=other)
    assert client.get(endpoint, params={"page": 2}).status_code == 404


def test_summary_error_state_and_explicit_retry_do_not_skip_content(learning_client,monkeypatch):
    from test_document_learning import summary_completion
    client,db,_,document,*_=learning_client
    job=client.post(f"/documents/{document.id}/summaries",json={}).json()
    def fail(_):raise AIProviderError("Timeout",status_code=504)
    monkeypatch.setattr(summaries,"complete_chat",fail)
    assert client.post(f"/summaries/{job['id']}/advance").status_code==504
    assert client.get(f"/summaries/{job['id']}").json()["status"]=="failed"
    monkeypatch.setattr(summaries,"complete_chat",summary_completion)
    retried=client.post(f"/summaries/{job['id']}/advance").json()
    assert retried["completed_batches"]==1 and retried["successful_calls"]==1


def test_profile_update_uses_existing_jwt_and_rejects_privilege_fields(monkeypatch):
    monkeypatch.setattr(settings,"jwt_secret_key","profile-test-signing-key-long-enough-not-production")
    db=FakeSession();db.refresh=lambda _:None
    app=create_app();app.dependency_overrides[get_db]=lambda:db
    with TestClient(app) as client:
        assert client.patch("/auth/me",json={"display_name":"Other"}).status_code==401
        sessions=[]
        for email in ("a@example.com","b@example.com"):
            response=client.post("/auth/register",json={"email":email,"display_name":"Original","password":"Profile-test-password-2026!"})
            assert response.status_code==201;sessions.append(response.json())
        client.headers["Authorization"]=f"Bearer {sessions[0]['access_token']}"
        result=client.patch("/auth/me",json={"display_name":"  New Name  "})
        assert result.status_code==200 and result.json()["display_name"]=="New Name"
        assert client.patch("/auth/me",json={"display_name":"Bad","role":"admin"}).status_code==422
        assert client.patch("/auth/me",json={"display_name":"   "}).status_code==422
        assert db.users["b@example.com"].display_name=="Original" and db.users["a@example.com"].role=="student"
