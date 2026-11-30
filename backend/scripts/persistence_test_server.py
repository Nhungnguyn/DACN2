"""Test-only HTTP server with committed writes, always on a separately confirmed DB."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import uvicorn
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.core.config import BACKEND_DIR, settings
from app.main import create_app
from testing.database import create_test_engine


def main() -> None:
    if os.environ.get("STUDYAI_PERSISTENCE_TEST") != "1":
        raise SystemExit("Test entrypoint requires explicit opt-in")
    engine = create_test_engine()
    path = Path(os.environ["STUDYAI_PERSISTENCE_STORAGE"]).resolve()
    if not path.is_relative_to((BACKEND_DIR / ".test-artifacts").resolve()):
        raise SystemExit("Refusing storage outside test artifacts")
    settings.storage_dir = path

    def session_dependency():
        with Session(engine) as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_db] = session_dependency
    try:
        uvicorn.run(app, host="127.0.0.1", port=int(os.environ["STUDYAI_PERSISTENCE_PORT"]), access_log=False, log_level="error")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
