"""Safe preflight: only prints status, never URLs, roles, passwords or secrets."""

import sys
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import inspect, text

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from testing.database import (
    BASE_TABLES,
    FLASHCARD_SCHEMA_REVISION,
    STUDY_GOAL_SCHEMA_REVISION,
    STUDY_LESSON_SCHEMA_REVISION,
    STUDY_PLAN_SCHEMA_REVISION,
    TestDatabaseSafetyError,
    assert_supported_test_schema,
    create_test_engine,
    test_database_url,
)
from app.core.config import settings
from app.services.storage import document_path
from fastapi import HTTPException


def migration_audit(connection) -> None:
    schema = connection.scalar(text("SELECT current_schema()"))
    if schema != "public":
        raise TestDatabaseSafetyError("Expected the public TEST schema for these migrations.")
    inspector = inspect(connection)
    for table in ("subjects", "documents", "quizzes"):
        unique_keys = [item["column_names"] for item in inspector.get_unique_constraints(table)]
        if ["id", "user_id"] not in unique_keys:
            raise TestDatabaseSafetyError(f"Missing ownership key on {table}; stop before migration.")
    can_create = connection.scalar(text("SELECT has_schema_privilege(current_schema(), 'CREATE')"))
    referenced = ("users", "subjects", "documents", "document_chunks", "quizzes", "quiz_questions")
    can_reference = all(connection.scalar(text("SELECT has_table_privilege(:table, 'REFERENCES')"), {"table": table})
                        for table in referenced)
    print("PostgreSQL major version:", int(connection.scalar(text("SHOW server_version_num"))) // 10000)
    print("Required DDL privileges on the TEST schema:", bool(can_create and can_reference))
    if not (can_create and can_reference):
        raise TestDatabaseSafetyError("The configured TEST role cannot create all reviewed foreign keys.")

    print("Baseline row counts:")
    for table in BASE_TABLES:
        print(f"  {table}: {connection.scalar(text(f'SELECT count(*) FROM public.{table}'))}")

    root = Path(__file__).resolve().parents[1] / ".test-artifacts" / "manual-backend" / "storage"
    unavailable = 0
    total = 0
    with patch.object(settings, "storage_dir", root):
        for owner, relative, size in connection.execute(text("SELECT user_id, storage_path, size_bytes FROM public.documents")):
            total += 1
            try:
                path = document_path(relative, owner, create_root=False)
                if not path.is_file() or path.stat().st_size != size:
                    unavailable += 1
            except (HTTPException, OSError):
                unavailable += 1
    print(f"PDF files present with matching byte size in TEST storage: {total - unavailable}/{total}")


def main() -> int:
    try:
        test_database_url()
        print("Test target configured, explicitly confirmed, and distinct from the application database.")
        if "--config-only" in sys.argv:
            return 0
        engine = create_test_engine()
        try:
            with engine.connect() as connection:
                audit = "--migration-audit" in sys.argv
                if audit:
                    connection.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
                    connection.execute(text("SET LOCAL statement_timeout = '20s'"))
                revision = assert_supported_test_schema(
                    connection,
                    require_flashcards="--require-flashcards" in sys.argv,
                    require_study_plans="--require-study-plans" in sys.argv,
                    require_study_goals="--require-study-goals" in sys.argv,
                    require_study_curriculum="--require-study-curriculum" in sys.argv,
                )
                names = set(inspect(connection).get_table_names())
                print("Test schema revision:", revision)
                print("Application tables:", len(names - {"alembic_version"}))
                print(
                    "Flashcard migration applied:",
                    revision in {
                        FLASHCARD_SCHEMA_REVISION, STUDY_PLAN_SCHEMA_REVISION, STUDY_GOAL_SCHEMA_REVISION,
                        STUDY_LESSON_SCHEMA_REVISION,
                    },
                )
                print("Study plan migration applied:", revision in {STUDY_PLAN_SCHEMA_REVISION, STUDY_GOAL_SCHEMA_REVISION, STUDY_LESSON_SCHEMA_REVISION})
                print("Study goal migration applied:", revision in {STUDY_GOAL_SCHEMA_REVISION, STUDY_LESSON_SCHEMA_REVISION})
                print("Study lesson content migration applied:", revision == STUDY_LESSON_SCHEMA_REVISION)
                if audit:
                    migration_audit(connection)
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
