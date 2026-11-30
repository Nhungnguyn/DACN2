"""Opt-in PostgreSQL tests on isolated, already migrated TEST target only."""
import os
from datetime import datetime, timezone
from uuid import uuid4

import pytest

from test_neon_auth_integration import neon_client  # noqa: F401
from test_neon_library import pdf_bytes
from app.core.config import settings
from app.services import study_plans as service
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
    assert client.delete(f"/study/plans/{plan['id']}").status_code==404
    assert client.post("/study/plans",json=payload).status_code==404
