"""Manual development server for a separately confirmed TEST database only."""

import argparse
from contextlib import ExitStack
import hashlib
import json
import secrets
import sys
import threading
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import uvicorn
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.core import database
from app.core.config import settings
from app.main import create_app
from testing.database import (
    TestDatabaseSafetyError,
    assert_supported_test_schema,
    create_test_engine,
    database_identity,
    test_database_url,
)
from testing.gemini_budget import Budget, guarded_sdk, install_test_routes, read_status, synthetic_pdf
from unittest.mock import patch

TEST_ROOT = BACKEND / ".test-artifacts" / "manual-backend"
BUDGET_FILE = TEST_ROOT / "gemini-iphone-2e-1c.sqlite3"
APPROVED_PDF = BACKEND / ".test-artifacts" / "live-rag-1facdbfd04f24186bf0b0308cf44d1ee" / "synthetic-two-pages.pdf"


def run_device_server(app, host, port, seconds):
    """Bound the lifetime of a live device session, even if the operator disconnects."""
    server = uvicorn.Server(uvicorn.Config(app, host=host, port=port, access_log=False, workers=1))
    def expire():
        settings.ai_enabled = False
        server.should_exit = True
    timer = threading.Timer(seconds, expire)
    timer.daemon = True
    timer.start()
    try:
        server.run()
    finally:
        timer.cancel()
        settings.ai_enabled = False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18000)
    parser.add_argument("--gemini-budget-2e-1c", action="store_true", help="Persistent TEST-only HTTP limit: 2 embedding + 1 chat; synthetic PDF only")
    parser.add_argument("--enable-gemini", action="store_true", help="Explicitly enable AI only inside the guarded TEST process")
    parser.add_argument("--local-gemini", action="store_true", help="Enable Gemini for normal StudyAI workflows on localhost using the separate database")
    parser.add_argument("--gemini-budget-status", action="store_true", help="Read local counters only; no DB connection, no AI")
    parser.add_argument("--device-test-seconds", type=int, default=600, help="Live guarded device session lifetime, 60-900 seconds; default 600")
    args = parser.parse_args()
    if args.gemini_budget_status:
        print(json.dumps(read_status(BUDGET_FILE), ensure_ascii=False))
        return 0
    if args.local_gemini and (args.host != "127.0.0.1" or args.gemini_budget_2e_1c or args.enable_gemini):
        parser.error("--local-gemini requires 127.0.0.1 and cannot be combined with guarded device mode")
    if args.enable_gemini and not args.gemini_budget_2e_1c:
        print("Refusing AI without the TEST HTTP budget guard.")
        return 2
    if not 60 <= args.device_test_seconds <= 900:
        print("Device session lifetime must be 60-900 seconds.")
        return 2
    if settings.ai_enabled and not (args.enable_gemini or args.local_gemini):
        print("Refusing inherited AI_ENABLED=true. Choose an explicit Gemini mode to enable AI.")
        return 2
    if (args.enable_gemini or args.local_gemini) and not (settings.gemini_api_key or "").strip():
        print("Missing backend Gemini key. AI remains off.")
        return 2
    try:
        engine = create_test_engine()
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    try:
        with engine.connect() as connection:
            assert_supported_test_schema(connection,
                require_flashcards=settings.flashcards_enabled,
                require_study_plans=settings.study_plans_enabled,
                require_study_goals=settings.study_goals_enabled)
        budget = None
        if args.gemini_budget_2e_1c:
            approved_hash = synthetic_pdf(APPROVED_PDF)
            target_hash = hashlib.sha256(repr(database_identity(test_database_url())).encode()).hexdigest()
            profile = f"iphone-rag-2e-1c:v1:{target_hash}:{approved_hash}"
            budget = Budget(BUDGET_FILE, profile)
            if args.enable_gemini:
                budget.require_remaining(embedding=1, chat=1)
        root = TEST_ROOT.resolve()
        if not root.is_relative_to(BACKEND.resolve()):
            print("Refusing storage outside backend directory.")
            return 2
        root.mkdir(parents=True, exist_ok=True)
        key_file = root / "jwt-test.key"
        if not key_file.exists():
            with key_file.open("x", encoding="utf-8") as output:
                output.write(secrets.token_urlsafe(48))
        settings.jwt_secret_key = key_file.read_text(encoding="utf-8").strip()
        settings.storage_dir = root / "storage"
        database.engine = engine  # Health checks must also read TEST, not the application's DB.

        def session_dependency():
            with Session(engine) as session:
                yield session

        app = create_app()
        app.dependency_overrides[get_db] = session_dependency
        print("TEST BACKEND: separate DB, separate signing key and persistent test storage.")
        print("Records remain in the TEST database for review. No automatic deletion/reset.")
        if budget is not None:
            install_test_routes(app, engine, budget, approved_hash, APPROVED_PDF)
        with ExitStack() as stack:
            if budget is not None:
                stack.enter_context(patch.multiple(settings, ai_enabled=args.enable_gemini, ai_provider='gemini',
                    gemini_chat_model='gemini-3.5-flash-lite', gemini_embed_model='gemini-embedding-001',
                    gemini_embed_dimension=768))
                stack.enter_context(guarded_sdk(budget))
                print("TEST HTTP guard active: 2 embedding + 1 chat. Persistent counters; no automatic reset or retry.")
                print(json.dumps(budget.status(), ensure_ascii=False))
                print("AI_ENABLED in this process:", settings.ai_enabled)
            if args.local_gemini:
                stack.enter_context(patch.multiple(settings, ai_enabled=True, ai_provider="gemini", study_gemini_enabled=True))
                print("LOCAL STUDYAI: Gemini enabled for normal document, chat and quiz workflows.")
            if args.enable_gemini:
                print("Live TEST session auto-stops after seconds:", args.device_test_seconds)
                run_device_server(app, args.host, args.port, args.device_test_seconds)
            else:
                uvicorn.run(app, host=args.host, port=args.port, access_log=False, workers=1)
        return 0
    except Exception as error:
        print("Test backend unavailable:", type(error).__name__)
        return 2
    finally:
        settings.ai_enabled = False
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
