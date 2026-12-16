"""Opt-in UI test server. SQLite + mock AI/vector adapters, never Neon/Gemini."""
import os
import json
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))


def main():
    if os.environ.get("STUDYAI_LOCAL_E2E")!="1":
        raise SystemExit("Refusing test server without STUDYAI_LOCAL_E2E=1")
    target=Path(os.environ["STUDYAI_LOCAL_E2E_ROOT"]).resolve()
    if not target.is_relative_to((ROOT/".test-artifacts").resolve()):
        raise SystemExit("Refusing test files outside backend/.test-artifacts")
    # Prevent production connection/keys even during app imports. Overrides are
    # process-local; neither .env file is edited.
    os.environ.update(DATABASE_URL="",GEMINI_API_KEY="",AI_API_KEY="",AI_PROVIDER="mock",AI_ENABLED="false")
    from testing.local_app import local_test_app
    from testing.pdf_fixture import pdf_bytes
    from fastapi import HTTPException
    import uvicorn
    target.mkdir(parents=True,exist_ok=True)
    (target/"e2e-course.pdf").write_bytes(pdf_bytes("Primary keys identify unique rows. Foreign keys reference related records. StudyAI isolated integration test."))
    (target/"e2e-study-plan.pdf").write_bytes(pdf_bytes("A transaction groups database changes into one atomic operation."))
    with local_test_app(target) as app:
        def unapproved_generator(*args, **kwargs):
            raise AssertionError("Fixture scope must be approved before generation.")

        app.state.curriculum_generate = unapproved_generator
        app.state.curriculum_call_limit = 32

        @app.get("/__local_test_identity__")
        def identity():return {"marker":os.environ.get("STUDYAI_LOCAL_E2E_MARKER"),"database":"SQLite","ai":"mock"}

        @app.post("/__local_test_curriculum__")
        def curriculum_fixture(payload: dict[str, str]):
            marker = os.environ.get("STUDYAI_LOCAL_E2E_MARKER")
            if not marker or payload.get("marker") != marker:
                raise HTTPException(403)

            from app.services.study_curriculum import MAP_SYSTEM

            def generate(messages, *, max_output_tokens):
                data = json.loads(messages[-1]["content"])
                if messages[0]["content"] == MAP_SYSTEM:
                    source = data["chunks"][0]
                    return json.dumps({"topics": [{"title":"Giao dịch cơ sở dữ liệu",
                        "objective":"Giải thích cách giao dịch nhóm các thay đổi.",
                        "summary":"Một giao dịch gom các thay đổi thành một thao tác nguyên tử.",
                        "concepts":["transaction","tính nguyên tử"],
                        "evidence":[{"chunk_id":source["chunk_id"],"page_start":source["page_start"],
                                     "page_end":source["page_end"],"quote":source["text"][:24]}]}]})
                if messages[0]["content"].startswith("Tạo lộ trình học"):
                    source = data["sources"][0]
                    topic_source = data["topics"][0]["evidence"][0]
                    lesson = {"title":"Chủ đề giao dịch", "kind":"foundation",
                        "objective":"Nhận biết vai trò của giao dịch cơ sở dữ liệu",
                        "explanation":"Một giao dịch gom nhiều thay đổi liên quan để hệ quản trị xử lý như một đơn vị thống nhất. Khi có lỗi, giao dịch có thể hoàn tác thay vì để lại trạng thái dở dang.",
                        "concepts":["Giao dịch","Tính nguyên tử"], "example":None,
                        "takeaway":"Giao dịch giúp các thay đổi liên quan được xử lý thống nhất.",
                        "check_question":"Giao dịch giúp ích như thế nào?",
                        "check_answer":"Các thay đổi trên cơ sở dữ liệu.",
                        "source_refs":[source["ref"]], "topic_refs":[1], "requires":[],
                        "evidence":[{"ref":source["ref"],"page_start":source["page_start"],
                                     "page_end":source["page_end"],"quote":topic_source["quote"]}]}
                    if payload.get("variant") == "invalid-page":
                        lesson["evidence"][0]["page_end"] += 1
                    return json.dumps({"lessons":[lesson, {**lesson,"title":"Ôn tập tính nguyên tử","kind":"review"}]})
                raise AssertionError("Unexpected curriculum fixture prompt")

            app.state.curriculum_scope = payload["scope_digest"]
            app.state.curriculum_generate = generate
            app.state.curriculum_call_limit = 32
            return {"database": "SQLite", "ai": "mock"}

        uvicorn.run(app,host="127.0.0.1",port=18115,access_log=False,log_level="error")


if __name__=="__main__":main()
