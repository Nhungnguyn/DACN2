"""Manual development server for a separately confirmed TEST database only."""

import argparse
import secrets
import sys
from pathlib import Path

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
)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18000)
    args = parser.parse_args()
    try:
        engine = create_test_engine()
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    try:
        with engine.connect() as connection:
            assert_supported_test_schema(connection,
                require_flashcards=settings.flashcards_enabled,
                require_study_plans=settings.study_plans_enabled)
        root = (BACKEND / ".test-artifacts" / "manual-backend").resolve()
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
        uvicorn.run(app, host=args.host, port=args.port, access_log=False)
        return 0
    except Exception as error:
        print("Test backend unavailable:", type(error).__name__)
        return 2
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
