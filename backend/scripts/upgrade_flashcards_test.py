"""Explicitly invoked AFTER review, isolated TEST database only. Never auto-run."""
import argparse
from pathlib import Path
import sys

sys.stdout.reconfigure(encoding="utf-8")
BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from alembic import command
from alembic.config import Config
from testing.database import FLASHCARD_SCHEMA_REVISION, STUDY_PLAN_SCHEMA_REVISION, TestDatabaseSafetyError, assert_supported_test_schema, create_test_engine


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply-reviewed-migration", action="store_true")
    args = parser.parse_args()
    if not args.apply_reviewed_migration:
        print("No migration performed. Review docs/FLASHCARDS_REPORT.md first; explicit --apply-reviewed-migration is required.")
        return 2
    try:
        engine = create_test_engine()
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    try:
        with engine.begin() as connection:
            revision = assert_supported_test_schema(connection)
            if revision in {FLASHCARD_SCHEMA_REVISION,STUDY_PLAN_SCHEMA_REVISION}:
                print("TEST flashcard schema is already applied; no changes performed.")
                return 0
            config = Config(str(BACKEND / "alembic.ini"))
            config.set_main_option("script_location", str(BACKEND / "migrations"))
            # env.py must use this confirmed TEST connection, never DATABASE_URL.
            config.attributes["connection"] = connection
            command.upgrade(config, FLASHCARD_SCHEMA_REVISION)
            assert_supported_test_schema(connection, require_flashcards=True)
        print("Reviewed migration applied to the confirmed TEST database only.")
        return 0
    except Exception as error:
        print("TEST migration failed:", type(error).__name__, "No connection string printed.")
        return 2
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
