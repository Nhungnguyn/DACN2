"""Development E2E server: real Neon, existing schema, one rollback transaction.

Not a production entrypoint. Only binds 127.0.0.1. No migrations/DDL.
Connection close also rolls back the outer transaction if the test is interrupted.
"""

import os
import secrets
import sys
import threading
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import uvicorn
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.core.config import settings
from testing.database import assert_supported_test_schema, create_test_engine
from app.main import create_app


def main() -> None:
    if os.environ.get("STUDYAI_BROWSER_TEST") != "1":
        raise SystemExit("Test server requires explicit STUDYAI_BROWSER_TEST=1")
    engine = create_test_engine()
    artifacts = Path(os.environ["STUDYAI_BROWSER_ARTIFACTS"]).resolve()
    allowed = (BACKEND / ".test-artifacts").resolve()
    if not artifacts.is_relative_to(allowed):
        raise SystemExit("Refusing artifacts path outside test directory")
    artifacts.mkdir(parents=True, exist_ok=True)
    settings.storage_dir = artifacts / "storage"
    settings.jwt_secret_key = secrets.token_urlsafe(48)
    # Test-only 3-second access lifetime exercises automatic client refresh.
    settings.jwt_access_token_minutes = 0.05
    # Fixture contains actual PDF text, not a mock extraction result.
    from testing.pdf_fixture import pdf_bytes
    (artifacts / "studyai-browser-test.pdf").write_bytes(pdf_bytes("StudyAI browser upload integration verified."))
    lock = threading.Lock()
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            assert_supported_test_schema(connection)
            with Session(bind=connection, join_transaction_mode="create_savepoint") as session:
                def test_session():
                    with lock:
                        yield session
                application = create_app()
                application.dependency_overrides[get_db] = test_session
                uvicorn.run(application, host="127.0.0.1", port=18000, access_log=False, log_level="warning")
        finally:
            if transaction.is_active:
                transaction.rollback()


if __name__ == "__main__":
    main()
