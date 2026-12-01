"""Opt-in UI test server. SQLite + mock AI/vector adapters, never Neon/Gemini."""
import os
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
    import uvicorn
    target.mkdir(parents=True,exist_ok=True)
    (target/"e2e-course.pdf").write_bytes(pdf_bytes("Primary keys identify unique rows. Foreign keys reference related records. StudyAI isolated integration test."))
    with local_test_app(target) as app:
        @app.get("/__local_test_identity__")
        def identity():return {"marker":os.environ.get("STUDYAI_LOCAL_E2E_MARKER"),"database":"SQLite","ai":"mock"}
        uvicorn.run(app,host="127.0.0.1",port=18115,access_log=False,log_level="error")


if __name__=="__main__":main()
