"""Verify committed lesson content with two successive TEST FastAPI processes."""

import hashlib
import json
import os
import secrets
import socket
import subprocess
import sys
import time
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def application(storage):
    from fastapi import Depends, Header, HTTPException
    from sqlalchemy.orm import Session

    from app.api.dependencies import get_current_user, get_db
    from app.core.config import settings
    from app.core import database
    from app.main import create_app
    from app.models.study_plans import StudyLessonContent
    from sqlalchemy import String, func, select
    from testing.database import assert_supported_test_schema, create_test_engine

    settings.ai_enabled = False
    settings.flashcards_ai_enabled = False
    settings.study_plans_enabled = True
    settings.study_goals_enabled = True
    settings.storage_dir = storage
    settings.jwt_secret_key = secrets.token_urlsafe(48)
    engine = create_test_engine()
    with engine.connect() as connection:
        assert_supported_test_schema(connection, require_study_curriculum=True)
    database.engine = engine
    app = create_app()

    def test_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = test_session

    @app.get("/__lesson_restart_probe__")
    def process_identity(x_probe_token: str = Header(default="")):
        require_probe_token(x_probe_token)
        return {"process": os.getpid()}

    def require_probe_token(token):
        marker = os.getenv("STUDYAI_LESSON_PROBE_TOKEN", "")
        if not marker or not secrets.compare_digest(token, marker):
            raise HTTPException(404)

    @app.post("/__lesson_restart_probe__/stop")
    def stop_probe(x_probe_token: str = Header(default="")):
        require_probe_token(x_probe_token)
        app.state.probe_server.should_exit = True
        return {"stopping": True}

    @app.get("/__lesson_restart_probe__/{task_id}")
    def verify_row(task_id: str, user=Depends(get_current_user), db=Depends(get_db)):
        from uuid import UUID

        row = db.execute(select(StudyLessonContent.content, func.pg_typeof(StudyLessonContent.content).cast(String))
                         .where(StudyLessonContent.task_id == UUID(task_id), StudyLessonContent.user_id == user.id)).one()
        return {"type": row[1], "content_sha256": digest(row[0]), "process": os.getpid(),
                "draft_directory_present": (storage / ".study-curricula").exists()}

    return app


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def checked(response, expected=200):
    if response.status_code != expected:
        raise RuntimeError(f"{response.request.method} {response.request.url.path}: HTTP {response.status_code}")
    return response.json()


def seed(storage, credentials):
    from fastapi.testclient import TestClient

    from app.services.study_curriculum import MAP_SYSTEM
    from app.services.study_plans import clock
    from testing.curriculum_fixture import lesson_fixture, topic_fixture
    from testing.pdf_fixture import pdf_bytes

    app = application(storage)
    with TestClient(app) as client:
        auth = checked(client.post("/auth/register", json={**credentials, "display_name": "Kiểm thử lưu bài TEST"}), 201)
        client.headers["Authorization"] = "Bearer " + auth["access_token"]
        subject = checked(client.post("/subjects", json={"name": "Kiểm thử bền vững nội dung"}), 201)
        doc = checked(client.post(f"/subjects/{subject['id']}/documents", files={
            "file": ("kiem-thu-luu-bai.pdf", pdf_bytes("A transaction groups database changes into a single atomic operation."), "application/pdf"),
        }), 201)
        payload = {"title": "Kiểm thử khởi động lại TEST", "subject_id": subject["id"], "document_ids": [doc["id"]],
                   "exam_date": (clock().date() + timedelta(days=7)).isoformat(), "daily_minutes": 30, "timezone": "UTC",
                   "goal": {"target_score_tenths": 80, "knowledge_level": "developing"}}
        quote = checked(client.post("/study/curricula/quote", json=payload))

        def generate(messages, **kwargs):
            data = json.loads(messages[-1]["content"])
            if messages[0]["content"] == MAP_SYSTEM:
                return json.dumps({"topics": [topic_fixture(data["chunks"][0], "transaction")]})
            return json.dumps({"lessons": [lesson_fixture(data["sources"][0], data["topics"][0])]})

        app.state.curriculum_generate = generate
        app.state.curriculum_scope = quote["scope_digest"]
        app.state.curriculum_call_limit = quote["generation_calls"]
        draft = checked(client.post("/study/curricula", json=payload))
        path = f"/study/curricula/{draft['id']}"
        analyzed = checked(client.post(path + "/advance", json={"expected_successful_calls": 0}))
        if analyzed["phase"] != "lesson" or not analyzed["topics"]:
            raise RuntimeError(analyzed["error"] or "Fixture topic did not pass validation.")
        drafted = checked(client.post(path + "/advance", json={"expected_successful_calls": 1, "confirm_topics": True}))
        if drafted["status"] != "completed":
            raise RuntimeError(drafted["error"] or "Fixture lesson did not pass validation.")
        plan = checked(client.post(path + "/publish", json={"lessons": [{"title": "Bài học giao dịch TEST", "minutes": 10}]}), 201)
        task, = checked(client.get(f"/study/plans/{plan['id']}/tasks"))
        task_id = task["id"]
        lesson = checked(client.patch(f"/study/tasks/{task_id}/lesson",
                                      json={"explanation": "Nội dung tổng hợp dùng để kiểm tra lưu JSONB trên Neon TEST."}))
        return {"task_id": task_id, "lesson_sha256": digest(lesson)}


def read_from_server(storage, credentials, task_id):
    import httpx

    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    command = [sys.executable, str(Path(__file__).resolve()), "--serve", str(storage), str(port)]
    marker = secrets.token_urlsafe(24)
    log = storage.with_suffix(".log")
    with log.open("wb") as output, subprocess.Popen(command, cwd=ROOT, stdout=output, stderr=subprocess.STDOUT,
                                                    env=os.environ | {"STUDYAI_LESSON_PROBE_TOKEN": marker}) as server:
        try:
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=10, trust_env=False) as client:
                deadline = time.monotonic() + 25
                while time.monotonic() < deadline and server.poll() is None:
                    try:
                        identity = client.get("/__lesson_restart_probe__", headers={"X-Probe-Token": marker})
                        if identity.status_code == 200:
                            break
                    except httpx.ConnectError:
                        time.sleep(0.2)
                else:
                    raise RuntimeError(f"The isolated TEST backend did not start. Local log: {log}")
                token = checked(client.post("/auth/login", json=credentials))["access_token"]
                client.headers["Authorization"] = "Bearer " + token
                row = checked(client.get(f"/__lesson_restart_probe__/{task_id}"))
                lesson = checked(client.get(f"/study/tasks/{task_id}/lesson"))
                return row | {"lesson_sha256": digest(lesson)}
        finally:
            if server.poll() is None:
                try:
                    httpx.post(f"http://127.0.0.1:{port}/__lesson_restart_probe__/stop",
                               headers={"X-Probe-Token": marker}, timeout=3, trust_env=False)
                    server.wait(timeout=8)
                except (httpx.HTTPError, subprocess.TimeoutExpired):
                    server.terminate()
            server.wait(timeout=10)


def main():
    if os.getenv("STUDYAI_VERIFY_NEON_LESSON_RESTART") != "1":
        raise SystemExit("Requires explicit TEST-only opt-in.")
    os.environ.update(AI_ENABLED="false", GEMINI_API_KEY="", AI_API_KEY="")
    if len(sys.argv) > 1 and sys.argv[1] == "--serve":
        import uvicorn

        storage = Path(sys.argv[2]).resolve()
        if not storage.is_relative_to(ROOT / ".test-artifacts"):
            raise SystemExit("Storage must stay inside .test-artifacts.")
        app = application(storage)
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=int(sys.argv[3]), log_level="error"))
        app.state.probe_server = server
        server.run()
        return

    tag = uuid4().hex
    root = ROOT / ".test-artifacts" / f"lesson-restart-{tag}"
    root.mkdir(parents=True, exist_ok=False)
    credentials = {"email": f"lesson-restart-{tag}@example.com", "password": secrets.token_urlsafe(30)}
    original = seed(root / "write", credentials)
    first = read_from_server(root / "first-read", credentials, original["task_id"])
    second = read_from_server(root / "second-read", credentials, original["task_id"])
    assert first["process"] != second["process"]
    assert first["type"] == second["type"] == "jsonb"
    assert not first["draft_directory_present"] and not second["draft_directory_present"]
    assert first["content_sha256"] == second["content_sha256"]
    assert original["lesson_sha256"] == first["lesson_sha256"] == second["lesson_sha256"]
    summary = {"result": "PASS", "revision": "20261216_0005", "storage": "Neon TEST JSONB",
               "restarted_fastapi": True, "generated_input": "synthetic fixture", "live_gemini_calls": 0,
               "task_id": original["task_id"], "content_sha256": second["content_sha256"]}
    (root / "result.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary | {"artifact": str(root / "result.json")}, indent=2))


if __name__ == "__main__":
    main()
