from datetime import date,timedelta
from uuid import uuid4

from fastapi.testclient import TestClient

from testing.local_app import local_test_app
from testing.pdf_fixture import pdf_bytes


def test_real_http_auth_pdf_summary_quiz_flashcards_planner_and_restart(tmp_path):
    """Real FastAPI, JWT, Argon2, file and SQL. AI/vector distance are mocks."""
    with local_test_app(tmp_path) as app,TestClient(app) as client:
        users=[]
        for index in range(2):
            response=client.post("/auth/register",json={"email":f"student-{index}@example.com","display_name":f"Student {index}","password":"E2e-only-password-2026!"})
            assert response.status_code==201,response.text;users.append(response.json())
        client.headers["Authorization"]=f"Bearer {users[0]['access_token']}"
        assert client.patch("/auth/me",json={"display_name":"Updated student"}).status_code==200
        subject=client.post("/subjects",json={"name":"E2E course"}).json()
        changed=client.patch(f"/subjects/{subject['id']}",json={"name":"Updated course"})
        assert changed.status_code==200
        raw=pdf_bytes("StudyAI e2e SQL and document processing fixture.")
        document=client.post(f"/subjects/{subject['id']}/documents",files={"file":("course.pdf",raw,"application/pdf")})
        assert document.status_code==201,document.text
        doc=document.json();did=doc["id"]
        assert doc["status"]=="ready" and doc["chunk_count"]>0
        assert client.get(f"/documents/{did}/file").content==raw
        reply=client.post("/chat/ask",json={"document_id":did,"question":"Explain the fixture"})
        assert reply.status_code==200,reply.text
        assert reply.json()["citations"][0]["page_start"]==1
        assert "MOCK AI" in reply.json()["answer"]
        assert client.get(f"/documents/{did}").json()["embedded_chunk_count"]==0
        assert client.post(f"/documents/{did}/index").status_code==200
        job=client.post(f"/documents/{did}/summaries",json={}).json()
        for _ in range(job["maximum_calls"]):
            progress=client.post(f"/summaries/{job['id']}/advance")
            assert progress.status_code==200,progress.text
            job=progress.json()
            if job["status"]=="completed":break
        assert job["status"]=="completed" and job["sections"][0]["sources"][0]["page_start"]==1
        suggestions=client.post(f"/documents/{did}/quiz-suggestions",json={"count":5})
        assert suggestions.status_code==200,suggestions.text
        quiz=client.post("/quizzes",json={"title":"E2E quiz","document_id":did,"questions":suggestions.json()["questions"]}).json()
        exam=client.get(f"/quizzes/{quiz['id']}").json()
        answer_by_prompt={q["prompt"]:q["correct_index"] for q in suggestions.json()["questions"]}
        answers={q["id"]:answer_by_prompt[q["prompt"]] for q in exam["questions"][:3]}
        payload={"request_id":exam["submission_id"],"revision":exam["revision"],"answers":answers}
        result=client.post(f"/quizzes/{quiz['id']}/submissions",json=payload)
        assert result.status_code==200,result.text
        assert result.json()["correct_count"]==3 and result.json()["unanswered_count"]==2
        assert client.post(f"/quizzes/{quiz['id']}/submissions",json=payload).json()==result.json()
        assert len(client.get(f"/quiz-results/{result.json()['id']}?wrong_only=true").json()["questions"])==2
        assert client.get("/quiz-statistics").json()["attempt_count"]==1
        deck=client.post("/flashcards/decks",json={"subject_id":subject["id"],"document_id":did,"name":"E2E deck"})
        assert deck.status_code==201,deck.text
        card=client.post(f"/flashcards/decks/{deck.json()['id']}/cards",json={"question":"Q?","answer":"A","source_document_id":did,"source_page":1})
        assert card.status_code==201,card.text
        for rating in ("again","hard","good","easy"):
            current=client.get(f"/flashcards/cards/{card.json()['id']}").json()
            review=client.post(f"/flashcards/cards/{current['id']}/reviews",json={"rating":rating,"expected_version":current["version"],"request_id":str(uuid4())})
            assert review.status_code in (200,201),review.text
        plan=client.post("/study/plans",json={"subject_id":subject["id"],"document_ids":[did],"title":"Exam plan","exam_date":str(date.today()+timedelta(days=7)),"daily_minutes":30,"timezone":"Asia/Ho_Chi_Minh"})
        assert plan.status_code==201,plan.text
        tasks=client.get(f"/study/plans/{plan.json()['id']}/tasks").json()
        assert tasks
        complete=client.post(f"/study/tasks/{tasks[0]['id']}/progress",json={"status":"completed","expected_version":tasks[0]["version"],"request_id":str(uuid4()),"actual_minutes":5})
        assert complete.status_code in (200,201),complete.text
        assert client.get("/study/status").json()["goals_enabled"] is True
        goal = {"target_score_tenths": 85, "knowledge_level": "foundation"}
        personal_payload = {"subject_id":subject["id"],"document_ids":[did],"title":"Personal exam plan",
                            "exam_date":str(date.today()+timedelta(days=7)),"daily_minutes":30,"timezone":"Asia/Ho_Chi_Minh"}
        creation = client.post("/study/plans/preview", json={**personal_payload, "goal": goal})
        assert creation.status_code == 200, creation.text
        assert creation.json()["proposed"]
        assert len(client.get("/study/plans").json()) == 1
        personal = client.post("/study/plans",json={**personal_payload,"goal":goal,"preview_fingerprint":creation.json()["fingerprint"]})
        assert personal.status_code == 201, personal.text
        assert client.post("/study/plans", json={**personal_payload, "goal": goal,
                           "preview_fingerprint": creation.json()["fingerprint"]}).status_code == 409
        personal_path = f"/study/plans/{personal.json()['id']}"
        personal_tasks = client.get(f"{personal_path}/tasks").json()
        reading = [task for task in personal_tasks if task["activity"] == "read_pdf"]
        assert [(task["source_page"], task["duration_minutes"]) for task in reading] == [(1, 5)]
        edited = client.patch(personal_path,json={**personal_payload,"expected_version":personal.json()["version"]})
        assert edited.status_code == 200, edited.text
        assert edited.json()["goal"] == goal
        changed_goal = {**goal, "target_score_tenths": 95}
        revision = {**personal_payload, "daily_minutes": 40, "goal": changed_goal,
                    "expected_version": edited.json()["version"]}
        before_tasks = client.get(f"{personal_path}/tasks").json()
        preview = client.post(f"{personal_path}/preview", json=revision)
        assert preview.status_code == 200, preview.text
        assert preview.json()["previous"] and preview.json()["proposed"]
        assert client.get(f"{personal_path}/tasks").json() == before_tasks
        assert client.get(personal_path).json()["goal"] == goal
        mismatch = client.patch(personal_path, json={**revision, "daily_minutes": 41, "preview_fingerprint": preview.json()["fingerprint"]})
        assert mismatch.status_code == 409
        applied = client.patch(personal_path, json={**revision, "preview_fingerprint": preview.json()["fingerprint"]})
        assert applied.status_code == 200, applied.text
        assert applied.json()["goal"] == changed_goal
        assert client.delete(f"/documents/{did}").status_code==409
        client.headers["Authorization"]=f"Bearer {users[1]['access_token']}"
        assert client.get(personal_path).status_code == 404
        assert client.post(f"{personal_path}/preview", json=revision).status_code == 404
        assert client.post("/study/plans/preview", json=personal_payload).status_code == 404
        for path in (f"/documents/{did}",f"/subjects/{subject['id']}",f"/quizzes/{quiz['id']}",f"/summaries/{job['id']}",f"/flashcards/cards/{card.json()['id']}",f"/study/plans/{plan.json()['id']}"):
            assert client.get(path).status_code==404,path
    # New app and sessions over persisted test SQL/file storage, no reset.
    with local_test_app(tmp_path) as app,TestClient(app) as client:
        login=client.post("/auth/login",json={"email":"student-0@example.com","password":"E2e-only-password-2026!"})
        assert login.status_code==200
        session=login.json();assert session["user"]["display_name"]=="Updated student"
        client.headers["Authorization"]=f"Bearer {session['access_token']}"
        assert client.get(f"/documents/{did}/file").content==raw
        assert client.get(f"/summaries/{job['id']}").json()["status"]=="completed"
        assert client.get(personal_path).json()["goal"] == changed_goal
        assert client.get(f"/study/tasks/{tasks[0]['id']}").json()["status"] == "completed"
        refreshed=client.post("/auth/refresh",json={"refresh_token":session["refresh_token"]})
        assert refreshed.status_code==200,refreshed.text
        assert client.post("/auth/logout",json={"refresh_token":refreshed.json()["refresh_token"]}).status_code==204
        assert client.post("/auth/refresh",json={"refresh_token":refreshed.json()["refresh_token"]}).status_code==401
