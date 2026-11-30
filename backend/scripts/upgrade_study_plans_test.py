"""Explicit post-review upgrade of an isolated TEST target, never production."""
import argparse
from pathlib import Path
import sys

sys.stdout.reconfigure(encoding="utf-8")
BACKEND=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BACKEND))

from alembic import command
from alembic.config import Config
from testing.database import STUDY_PLAN_SCHEMA_REVISION, TestDatabaseSafetyError, assert_supported_test_schema, create_test_engine


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--apply-reviewed-migration",action="store_true")
    args=parser.parse_args()
    if not args.apply_reviewed_migration:
        print("No migration performed. Review docs/STUDY_PLANS_REPORT.md and explicitly approve the TEST upgrade first.")
        return 2
    try:
        engine=create_test_engine()
    except TestDatabaseSafetyError as error:
        print(str(error));return 2
    try:
        with engine.begin() as connection:
            # Do not implicitly apply an unapproved pending Flashcard migration.
            revision=assert_supported_test_schema(connection,require_flashcards=True)
            if revision==STUDY_PLAN_SCHEMA_REVISION:
                print("TEST study plan schema already applied; no changes performed.");return 0
            config=Config(str(BACKEND/"alembic.ini"))
            config.set_main_option("script_location",str(BACKEND/"migrations"))
            config.attributes["connection"]=connection
            command.upgrade(config,STUDY_PLAN_SCHEMA_REVISION)
            assert_supported_test_schema(connection,require_study_plans=True)
        print("Reviewed study plan migration applied to the confirmed TEST target only.")
        return 0
    except TestDatabaseSafetyError as error:
        print(str(error));return 2
    except Exception as error:
        print("TEST upgrade failed:",type(error).__name__);return 2
    finally:
        engine.dispose()


if __name__=="__main__":
    raise SystemExit(main())
