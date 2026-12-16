from datetime import datetime,timezone
import json
import logging
import re
from pathlib import Path
from uuid import UUID,uuid4

import pytest
from sqlalchemy import select

from test_flashcards import memory_client  # noqa: F401
from app.api.dependencies import get_current_user
from app.core.config import settings
from app.models.study import DocumentChunk,Quiz,QuizQuestion,QuizResult
from app.services import document_summary as summaries,quiz_learning as quizzes
from app.services.ai_provider import AIProviderError
from types import SimpleNamespace


@pytest.fixture
def learning_client(memory_client,monkeypatch,tmp_path):
    client,db,subject,document,app,owner,other=memory_client
    monkeypatch.setattr(settings,"storage_dir",tmp_path)
    db.add_all([DocumentChunk(user_id=owner,document_id=document.id,chunk_index=index,
        text=f"Content page {index+1}. "+("x"*11000),page_start=index+1,page_end=index+1) for index in range(3)])
    db.commit()
    monkeypatch.setattr(settings,"ai_enabled",True)
    from app.services import ai_provider
    monkeypatch.setattr(ai_provider,"urlopen",lambda *_,**__:pytest.fail("Real AI network is forbidden in document learning tests"))
    return memory_client


def summary_completion(messages):
    payload=json.loads(messages[1]["content"])
    material=payload["material"]
    if payload["phase"]=="map_all_text":
        ids=list(dict.fromkeys(piece["id"] for piece in material))
    else:ids=list(dict.fromkeys(identifier for group in material for point in group for identifier in point["chunk_ids"]))
    return json.dumps({"points":[{"text":"Mock summary covering supplied batch","chunk_ids":ids}]})


def test_full_document_summary_covers_every_chunk_and_resumes_without_repeating_calls(learning_client,monkeypatch):
    client,db,_,document,_,owner,_=learning_client
    calls=[]
    def complete(messages):calls.append(messages);return summary_completion(messages)
    monkeypatch.setattr(summaries,"complete_chat",complete)
    start=client.post(f"/documents/{document.id}/summaries",json={})
    assert start.status_code==201,start.text
    job=start.json();assert job["total_batches"]>=3 and calls==[]
    seen=set()
    for _ in range(20):
        response=client.post(f"/summaries/{job['id']}/advance")
        assert response.status_code==200,response.text
        job=response.json()
        if job["status"]=="completed":break
    assert job["status"]=="completed"
    for call in calls:
        data=json.loads(call[1]["content"])
        if data["phase"]=="map_all_text":seen.update(piece["id"] for piece in data["material"])
    expected={str(chunk.id) for chunk in db.scalars(select(DocumentChunk).where(DocumentChunk.document_id==document.id)).all()}
    assert seen==expected
    count=len(calls)
    assert client.get(f"/summaries/{job['id']}").json()["status"]=="completed"
    assert client.post(f"/summaries/{job['id']}/advance").status_code==200 and len(calls)==count
    assert job["text_pages"]==[1,2,3] and job["pages_without_text"]==[]
    assert job["successful_calls"]<=job["maximum_calls"]
    for identifier in expected:
        input_text="".join(piece["text"] for call in calls for data in [json.loads(call[1]["content"])] if data["phase"]=="map_all_text" for piece in data["material"] if piece["id"]==identifier)
        assert input_text==db.get(DocumentChunk,UUID(identifier)).text


def test_summary_range_errors_and_no_paid_call_when_disabled(learning_client,monkeypatch):
    client,db,_,document,*_=learning_client
    monkeypatch.setattr(settings,"ai_enabled",False)
    monkeypatch.setattr(summaries,"complete_chat",lambda *_:pytest.fail("AI disabled"))
    assert client.post(f"/documents/{document.id}/summaries",json={"page_start":1}).status_code==422
    assert client.post(f"/documents/{document.id}/summaries",json={"page_start":2,"page_end":4}).status_code==422
    result=client.post(f"/documents/{document.id}/summaries",json={"page_start":2,"page_end":2}).json()
    assert result["text_pages"]==[2]
    assert client.post(f"/summaries/{result['id']}/advance").status_code==503
    assert client.get(f"/summaries/{result['id']}").json()["successful_calls"]==0


def test_summary_stale_advance_cannot_consume_next_batch_after_lost_response(learning_client,monkeypatch):
    client,db,_,document,*_=learning_client
    calls=[]
    def complete(messages):
        calls.append(messages)
        return summary_completion(messages)
    monkeypatch.setattr(summaries,'complete_chat',complete)
    job=client.post(f'/documents/{document.id}/summaries',json={}).json()
    url=f"/summaries/{job['id']}/advance"
    payload={'expected_successful_calls':0}
    first=client.post(url,json=payload)
    assert first.status_code==200 and first.json()['successful_calls']==1
    assert client.post(url,json=payload).json()==first.json()
    assert len(calls)==1
    assert client.post(url,json={'expected_successful_calls':2}).status_code==409
    assert len(calls)==1
    next_batch=client.post(url,json={'expected_successful_calls':1})
    assert next_batch.status_code==200 and next_batch.json()['successful_calls']==2
    assert len(calls)==2
    for bad in (-1,True,'2'):
        assert client.post(url,json={'expected_successful_calls':bad}).status_code==422


def test_summary_rejects_forged_citation_and_preserves_batch_for_explicit_retry(learning_client,monkeypatch):
    client,db,_,document,*_=learning_client
    job=client.post(f"/documents/{document.id}/summaries",json={}).json()
    monkeypatch.setattr(summaries,"complete_chat",lambda *_:json.dumps({"points":[{"text":"Forged","chunk_ids":[str(uuid4())]}]}))
    assert client.post(f"/summaries/{job['id']}/advance").status_code==502
    state=client.get(f"/summaries/{job['id']}").json()
    assert state["completed_batches"]==0 and state["sections"]==[]
    monkeypatch.setattr(summaries,"complete_chat",summary_completion)
    assert client.post(f"/summaries/{job['id']}/advance").json()["completed_batches"]==1


def quiz_payload(document):
    return {"document_id":str(document.id),"title":"Test quiz","questions":[
        {"prompt":"First?","options":["A","B"],"correct_index":0,"explanation":"Stored first explanation","source_page":1},
        {"prompt":"Second?","options":["C","D"],"correct_index":1,"explanation":"Stored second explanation","source_page":2}]}


def test_quiz_server_grade_retry_snapshot_and_new_revision(learning_client):
    client,db,_,document,*_=learning_client
    created=client.post("/quizzes",json=quiz_payload(document))
    assert created.status_code==201,created.text
    quiz=created.json();exam=client.get(f"/quizzes/{quiz['id']}").json()
    assert all("correct_index" not in question and "explanation" not in question for question in exam["questions"])
    rows=db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id==UUID(quiz["id"]))).all()
    right=rows[0];wrong=rows[1]
    payload={"request_id":str(uuid4()),"revision":exam["revision"],"answers":{str(right.id):right.correct_index,str(wrong.id):1-wrong.correct_index}}
    result=client.post(f"/quizzes/{quiz['id']}/submissions",json=payload)
    assert result.status_code==200,result.text
    data=result.json();assert data["score"]==1 and data["total"]==2
    assert client.post(f"/quizzes/{quiz['id']}/submissions",json=payload).json()==data
    assert len(db.scalars(select(QuizResult)).all())==1
    historical=next(question for question in data["questions"] if question["id"]==str(right.id))
    right.prompt="Changed externally";right.correct_index=1-right.correct_index;db.commit()
    stored=client.get(f"/quiz-results/{data['id']}").json()
    assert next(q for q in stored["questions"] if q["id"]==str(right.id))==historical
    assert client.post(f"/quizzes/{quiz['id']}/submissions",json=payload).json()==data
    assert client.post(f"/quizzes/{quiz['id']}/submissions",json={**payload,"request_id":str(uuid4())}).status_code==409
    assert len(client.get(f"/quiz-results/{data['id']}?wrong_only=true").json()["questions"])==1
    revised=client.post(f"/quizzes/{quiz['id']}/revisions",json={**quiz_payload(document),"title":"Version two"})
    assert revised.status_code==201 and revised.json()["id"]!=quiz["id"]
    assert client.get(f"/quiz-results/{data['id']}").json()["score"]==1


def test_quiz_invalid_answers_no_client_score_and_unanswered_are_wrong(learning_client):
    client,db,_,document,*_=learning_client
    quiz=client.post("/quizzes",json=quiz_payload(document)).json()
    exam=client.get(f"/quizzes/{quiz['id']}").json()
    base={"request_id":str(uuid4()),"revision":exam["revision"],"answers":{}}
    for changes in ({"score":2},{"answers":{exam["questions"][0]["id"]:True}},{"answers":{str(uuid4()):0}},{"answers":{exam["questions"][0]["id"]:99}}):
        assert client.post(f"/quizzes/{quiz['id']}/submissions",json={**base,**changes}).status_code==422
    result=client.post(f"/quizzes/{quiz['id']}/submissions",json=base).json()
    assert result["score"]==0 and len(client.get(f"/quiz-results/{result['id']}?wrong_only=true").json()["questions"])==2


def test_summary_quiz_and_result_are_hidden_from_other_account(learning_client):
    client,db,_,document,app,owner,other=learning_client
    summary=client.post(f"/documents/{document.id}/summaries",json={}).json()
    quiz=client.post("/quizzes",json=quiz_payload(document)).json()
    exam=client.get(f"/quizzes/{quiz['id']}").json()
    result=client.post(f"/quizzes/{quiz['id']}/submissions",json={"request_id":str(uuid4()),"revision":exam["revision"],"answers":{}}).json()
    app.dependency_overrides[get_current_user]=lambda:SimpleNamespace(id=other)
    for path in (f"/summaries/{summary['id']}",f"/quizzes/{quiz['id']}",f"/quiz-results/{result['id']}"):
        assert client.get(path).status_code==404
    assert client.post(f"/summaries/{summary['id']}/advance").status_code==404
    assert client.get("/quizzes").json()==[] and client.get("/quiz-results").json()==[]
    assert client.post("/quizzes",json=quiz_payload(document)).status_code==404


def test_ai_quiz_validates_source_and_does_not_auto_save(learning_client,monkeypatch):
    client,db,_,document,*_=learning_client
    chunk=db.scalars(select(DocumentChunk).where(DocumentChunk.document_id==document.id)).first()
    monkeypatch.setattr(quizzes,"complete_chat",lambda *_:json.dumps({"questions":[{"prompt":f"AI Q {index}?","options":["A","B","C","D"],"correct_index":0,"explanation":"From source","chunk_id":str(chunk.id)} for index in range(5)]}))
    generated=client.post(f"/documents/{document.id}/quiz-suggestions",json={"page_start":1,"page_end":1,"count":5})
    assert generated.status_code==200,generated.text
    assert generated.json()["questions"][0]["source_page"]==1
    assert db.scalars(select(Quiz)).all()==[]
    long=client.post(f"/documents/{document.id}/quiz-suggestions",json={"count":5})
    assert long.status_code==200 and long.json()["source_sampled"] is True
    monkeypatch.setattr(quizzes,"complete_chat",lambda *_:json.dumps({"questions":[{"prompt":"Bad","options":["A","B"],"correct_index":0,"explanation":"Fake","chunk_id":str(uuid4())}]}))
    assert client.post(f"/documents/{document.id}/quiz-suggestions",json={"page_start":1,"page_end":1}).status_code==502


def test_quiz_provider_failure_logs_safe_correlation_metadata(learning_client,monkeypatch,caplog):
    client,db,_,document,*_=learning_client
    from app.services.gemini_provider import http_error
    def fail(_messages):
        raise http_error(429)
    monkeypatch.setattr(quizzes,"complete_chat",fail)
    with caplog.at_level(logging.WARNING,logger=quizzes.logger.name):
        response=client.post(f"/documents/{document.id}/quiz-suggestions",json={"page_start":1,"page_end":1,"count":5})
    assert response.status_code==429
    match=re.search(r"Mã kiểm tra ([a-f0-9]{32})",response.json()["detail"])
    assert match
    assert f"request_id={match.group(1)}" in caplog.text
    assert "stage=provider" in caplog.text and "kind=upstream_rate_limit" in caplog.text
    assert "status=429" in caplog.text and "upstream_status=429" in caplog.text and "elapsed_ms=" in caplog.text
    assert "Content page 1." not in caplog.text
    assert db.scalars(select(Quiz)).all()==[]


def test_new_quiz_results_feed_snapshot_statistics_even_after_question_edits(learning_client):
    client,db,subject,document,*_=learning_client
    quiz=client.post("/quizzes",json=quiz_payload(document)).json()
    exam=client.get(f"/quizzes/{quiz['id']}").json()
    result=client.post(f"/quizzes/{quiz['id']}/submissions",json={"request_id":str(uuid4()),"revision":exam["revision"],"answers":{}})
    assert result.status_code==200
    for question in db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id==UUID(quiz["id"]))).all():question.source_page=3
    db.commit()
    stats=client.get(f"/flashcards/weaknesses?subject_id={subject.id}").json()
    assert stats["total_incorrect"]==2 and {group["source_page"] for group in stats["groups"]}=={1,2}


def test_legacy_result_does_not_invent_historical_answers(learning_client):
    client,db,_,document,_,owner,_=learning_client
    quiz=client.post("/quizzes",json=quiz_payload(document)).json()
    result=QuizResult(quiz_id=UUID(quiz["id"]),user_id=owner,answers={},score=1,total=2)
    db.add(result);db.commit()
    response=client.get(f"/quiz-results/{result.id}").json()
    assert response["score"]==1 and response["snapshot_available"] is False and response["questions"]==[]


def test_quiz_author_returns_validated_editable_copy_and_requires_owner(learning_client):
    client,db,_,document,app,owner,other=learning_client
    quiz=client.post("/quizzes",json=quiz_payload(document)).json()
    author=client.get(f"/quizzes/{quiz['id']}/author")
    assert author.status_code==200,author.text
    assert len(author.json()["questions"])==2 and "correct_index" in author.json()["questions"][0]
    app.dependency_overrides[get_current_user]=lambda:SimpleNamespace(id=other)
    assert client.get(f"/quizzes/{quiz['id']}/author").status_code==404


def test_all_new_endpoints_require_login_without_database_write(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import create_app
    from app.api.dependencies import get_db
    app=create_app();app.dependency_overrides[get_db]=lambda:object()
    identifier=uuid4()
    with TestClient(app) as client:
        for path in ("/quizzes","/quiz-results",f"/summaries/{identifier}",f"/documents/{identifier}/summaries",f"/quizzes/{identifier}/author"):
            assert client.get(path).status_code==401
        assert client.post(f"/summaries/{identifier}/advance").status_code==401


def test_summary_hierarchical_reduce_and_blank_pages_are_explicit(learning_client,monkeypatch):
    client,db,_,document,*_=learning_client
    monkeypatch.setattr(summaries,"GROUP_CHARS",4000)
    document.page_count=4;db.commit()
    phases=[]
    def complete(messages):
        phases.append(json.loads(messages[1]["content"])["phase"])
        return summary_completion(messages)
    monkeypatch.setattr(summaries,"complete_chat",complete)
    job=client.post(f"/documents/{document.id}/summaries",json={}).json()
    assert job["pages_without_text"]==[4] and job["total_batches"]==9
    for _ in range(job["maximum_calls"]):
        result=client.post(f"/summaries/{job['id']}/advance")
        assert result.status_code==200,result.text
        job=result.json()
        if job["status"]=="completed":break
    assert job["status"]=="completed" and phases.count("reduce_all_previous_sections")==4


def test_summary_filesystem_lock_and_provider_error_do_not_advance_progress(learning_client,monkeypatch):
    client,db,_,document,_,owner,_=learning_client
    job=client.post(f"/documents/{document.id}/summaries",json={}).json()
    path=summaries.artifact_path(owner,job["id"])
    with summaries.exclusive(path):
        assert client.post(f"/summaries/{job['id']}/advance").status_code==409
    def fail(_):raise AIProviderError("Rate limited",status_code=429)
    monkeypatch.setattr(summaries,"complete_chat",fail)
    assert client.post(f"/summaries/{job['id']}/advance").status_code==429
    status=client.get(f"/summaries/{job['id']}").json()
    assert status["completed_batches"]==0 and status["successful_calls"]==0
    assert not path.with_suffix(".lock").exists()
