"""Existing schema only. Isolated TEST database, mocked AI and rollback fixture."""
import os
from uuid import uuid4

import pytest

from test_neon_auth_integration import neon_client  # noqa: F401
from test_neon_library import library_client,pdf_bytes,subject  # noqa: F401
from app.core.config import settings
from app.services import ai_provider,document_summary,quiz_learning

pytestmark=pytest.mark.skipif(os.getenv("STUDYAI_RUN_NEON_AUTH")!="1",reason="Opt-in isolated PostgreSQL document learning test")


def test_postgres_quiz_create_submit_snapshot_and_ownership(library_client,monkeypatch):
    client,db,root,owner_id=library_client
    monkeypatch.setattr(settings,"ai_enabled",False)
    monkeypatch.setattr(ai_provider,"urlopen",lambda *_,**__:pytest.fail("No real AI network"))
    sid=subject(client)["id"]
    upload=client.post(f"/subjects/{sid}/documents",files={"file":("quiz.pdf",pdf_bytes(),"application/pdf")})
    assert upload.status_code==201
    payload={"document_id":upload.json()["id"],"title":"Quiz integration","questions":[{"prompt":"Stored Q?","options":["A","B"],"correct_index":0,"explanation":"Stored explanation","source_page":1}]}
    created=client.post("/quizzes",json=payload)
    assert created.status_code==201,created.text
    exam=client.get(f"/quizzes/{created.json()['id']}").json()
    assert "correct_index" not in exam["questions"][0]
    submission={"request_id":exam["submission_id"],"revision":exam["revision"],"answers":{exam["questions"][0]["id"]:1}}
    result=client.post(f"/quizzes/{created.json()['id']}/submissions",json=submission)
    assert result.status_code==200 and result.json()["score"]==0
    assert client.post(f"/quizzes/{created.json()['id']}/submissions",json=submission).json()==result.json()
    assert len(client.get(f"/quiz-results/{result.json()['id']}?wrong_only=true").json()["questions"])==1
    revised=client.post(f"/quizzes/{created.json()['id']}/revisions",json={**payload,"title":"New version"})
    assert revised.status_code==201 and revised.json()["id"]!=created.json()["id"]
    assert client.get(f"/quiz-results/{result.json()['id']}").json()["quiz_title"]=="Quiz integration"
    other=client.post("/auth/register",json={"email":f"learning-other-{uuid4().hex}@example.com","display_name":"Other","password":"Learning-test-password-2026!"})
    assert other.status_code==201
    client.headers["Authorization"]=f"Bearer {other.json()['access_token']}"
    assert client.get(f"/quizzes/{created.json()['id']}").status_code==404
    assert client.get(f"/quiz-results/{result.json()['id']}").status_code==404


def test_postgres_mock_quiz_suggestions_can_be_saved_and_reopened(library_client,monkeypatch):
    import json
    client,db,root,owner_id=library_client
    monkeypatch.setattr(settings,"ai_enabled",True)
    monkeypatch.setattr(ai_provider,"urlopen",lambda *_,**__:pytest.fail("No real AI network"))
    sid=subject(client)["id"]
    upload=client.post(f"/subjects/{sid}/documents",files={"file":("quiz-source.pdf",pdf_bytes(),"application/pdf")})
    assert upload.status_code==201
    chunks=client.get(f"/documents/{upload.json()['id']}/chunks").json()
    def completion(messages):
        source=json.loads(messages[1]["content"])["sources"][0]["id"]
        return json.dumps({"questions":[{"prompt":f"PostgreSQL mock question {index}?","options":["A","B","C","D"],
            "correct_index":0,"explanation":f"Verified fixture explanation {index}","chunk_id":source}
            for index in range(5)]})
    monkeypatch.setattr(quiz_learning,"complete_chat",completion)
    suggested=client.post(f"/documents/{upload.json()['id']}/quiz-suggestions",json={"page_start":1,"page_end":1,"count":5})
    assert suggested.status_code==200,suggested.text
    assert suggested.json()["questions"][0]["source_page"]==chunks[0]["page_start"]
    assert client.get(f"/quizzes?document_id={upload.json()['id']}").json()==[]
    created=client.post("/quizzes",json={"document_id":upload.json()["id"],"title":"Mock PostgreSQL quiz",
        "questions":suggested.json()["questions"]})
    assert created.status_code==201,created.text
    exam=client.get(f"/quizzes/{created.json()['id']}").json()
    answers={question["id"]:0 for question in exam["questions"]}
    result=client.post(f"/quizzes/{created.json()['id']}/submissions",json={"request_id":exam["submission_id"],
        "revision":exam["revision"],"answers":answers})
    assert result.status_code==200 and result.json()["score"]==5
    reopened=client.get(f"/quiz-results/{result.json()['id']}")
    assert reopened.status_code==200 and reopened.json()["snapshot_available"] is True
    assert {question["explanation"] for question in reopened.json()["questions"]}=={
        f"Verified fixture explanation {index}" for index in range(5)}


def test_postgres_summary_full_text_with_mock_ai_and_persistent_artifact(library_client,monkeypatch):
    import json
    client,db,root,owner_id=library_client
    monkeypatch.setattr(settings,"ai_enabled",True)
    monkeypatch.setattr(ai_provider,"urlopen",lambda *_,**__:pytest.fail("No real AI network"))
    calls=[]
    def completion(messages):
        calls.append(messages)
        material=json.loads(messages[1]["content"])["material"]
        return json.dumps({"points":[{"text":"Mock verified summary","chunk_ids":[piece["id"] for piece in material]}]})
    monkeypatch.setattr(document_summary,"complete_chat",completion)
    sid=subject(client)["id"]
    upload=client.post(f"/subjects/{sid}/documents",files={"file":("summary.pdf",pdf_bytes(),"application/pdf")})
    assert upload.status_code==201
    job=client.post(f"/documents/{upload.json()['id']}/summaries",json={"page_start":1,"page_end":1})
    assert job.status_code==201
    result=client.post(f"/summaries/{job.json()['id']}/advance",json={'expected_successful_calls':0})
    assert result.status_code==200 and result.json()["status"]=="completed"
    assert client.post(f"/summaries/{job.json()['id']}/advance",json={'expected_successful_calls':0}).json()==result.json()
    assert len(calls)==1
    assert client.get(f"/summaries/{job.json()['id']}").json()["sections"][0]["sources"][0]["page_start"]==1
    assert len(list(root.rglob(".summaries/*/*.json")))==1


def test_postgres_profile_upload_replay_and_subject_statistics(library_client):
    """Real PostgreSQL checks, opt-in only; all DB writes roll back."""
    client,db,root,owner_id=library_client
    profile=client.patch("/auth/me",json={"display_name":"Updated integration profile"})
    assert profile.status_code==200
    assert client.get("/auth/me").json()["display_name"]=="Updated integration profile"
    assert client.patch("/auth/me",json={"display_name":"Bad","role":"admin"}).status_code==422
    sid=subject(client)["id"]
    raw=pdf_bytes()
    first=client.post(f"/subjects/{sid}/documents",files={"file":("first.pdf",raw,"application/pdf")})
    replay=client.post(f"/subjects/{sid}/documents",files={"file":("renamed.pdf",raw,"application/pdf")})
    assert first.status_code==replay.status_code==201
    assert first.json()["id"]==replay.json()["id"]
    assert len(list(root.rglob("*.pdf")))==1
    quiz=client.post("/quizzes",json={"document_id":first.json()["id"],"title":"Statistics integration","questions":[{"prompt":"Q?","options":["A","B","C","D"],"correct_index":0,"source_page":1}]}).json()
    exam=client.get(f"/quizzes/{quiz['id']}").json()
    result=client.post(f"/quizzes/{quiz['id']}/submissions",json={"request_id":exam["submission_id"],"revision":exam["revision"],"answers":{}})
    assert result.status_code==200 and result.json()["unanswered_count"]==1
    stats=client.get(f"/quiz-statistics?subject_id={sid}")
    assert stats.status_code==200
    assert stats.json()["attempt_count"]==1 and stats.json()["total_incorrect"]==1
    assert stats.json()["subjects"][0]["last_practiced_at"].endswith("Z")
