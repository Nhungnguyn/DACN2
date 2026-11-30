"""Safe preflight: only prints status, never URLs, roles, passwords or secrets."""

import sys
from pathlib import Path

from sqlalchemy import inspect

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from testing.database import (
    FLASHCARD_SCHEMA_REVISION,
    STUDY_PLAN_SCHEMA_REVISION,
    TestDatabaseSafetyError,
    assert_supported_test_schema,
    create_test_engine,
    test_database_url,
)


def main() -> int:
    try:
        test_database_url()
        print("Test target configured, explicitly confirmed, and distinct from the application database.")
        if "--config-only" in sys.argv:
            return 0
        engine = create_test_engine()
        try:
            with engine.connect() as connection:
                revision = assert_supported_test_schema(
                    connection,
                    require_flashcards="--require-flashcards" in sys.argv,
                    require_study_plans="--require-study-plans" in sys.argv,
                )
                names = set(inspect(connection).get_table_names())
                print("Test schema revision:", revision)
                print("Application tables:", len(names - {"alembic_version"}))
                print(
                    "Flashcard migration applied:",
                    revision in {FLASHCARD_SCHEMA_REVISION,STUDY_PLAN_SCHEMA_REVISION},
                )
                print("Study plan migration applied:",revision == STUDY_PLAN_SCHEMA_REVISION)
                return 0
        finally:
            engine.dispose()
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    except Exception as error:
        print("Test preflight failed:", type(error).__name__)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
