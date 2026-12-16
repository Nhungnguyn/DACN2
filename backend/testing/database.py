"""Fail closed before integration tests can write to a production target."""

import os
from urllib.parse import unquote

from dotenv import dotenv_values
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

from app.core.config import BACKEND_DIR, settings
from app.core.database import normalized_database_url


class TestDatabaseSafetyError(RuntimeError):
    __test__ = False
    pass


BASE_SCHEMA_REVISION = "20261127_0001"
FLASHCARD_SCHEMA_REVISION = "20261130_0002"
STUDY_PLAN_SCHEMA_REVISION = "20261130_0003"
STUDY_GOAL_SCHEMA_REVISION = "20261216_0004"
STUDY_LESSON_SCHEMA_REVISION = "20261216_0005"
BASE_TABLES = (
    "users", "refresh_tokens", "subjects", "documents", "document_chunks",
    "conversations", "messages", "quizzes", "quiz_questions", "quiz_results",
)
FLASHCARD_TABLES = ("flashcard_decks", "flashcards", "flashcard_reviews")
STUDY_PLAN_TABLES = ("study_plans", "study_tasks", "study_sessions")
STUDY_GOAL_TABLES = ("study_goals",)
STUDY_LESSON_TABLES = ("study_lesson_contents",)
SCHEMA_TABLES_BY_REVISION = {
    BASE_SCHEMA_REVISION: BASE_TABLES,
    FLASHCARD_SCHEMA_REVISION: BASE_TABLES + FLASHCARD_TABLES,
    STUDY_PLAN_SCHEMA_REVISION: BASE_TABLES + FLASHCARD_TABLES + STUDY_PLAN_TABLES,
    STUDY_GOAL_SCHEMA_REVISION: BASE_TABLES + FLASHCARD_TABLES + STUDY_PLAN_TABLES + STUDY_GOAL_TABLES,
    STUDY_LESSON_SCHEMA_REVISION: (
        BASE_TABLES + FLASHCARD_TABLES + STUDY_PLAN_TABLES + STUDY_GOAL_TABLES + STUDY_LESSON_TABLES
    ),
}
SCHEMA_TABLE_COUNTS = {
    BASE_SCHEMA_REVISION: 10,
    FLASHCARD_SCHEMA_REVISION: 13,
    STUDY_PLAN_SCHEMA_REVISION: 16,
    STUDY_GOAL_SCHEMA_REVISION: 17,
    STUDY_LESSON_SCHEMA_REVISION: 18,
}


def schema_tables(revision: str) -> tuple[str, ...]:
    tables = SCHEMA_TABLES_BY_REVISION.get(revision)
    if tables is None:
        raise TestDatabaseSafetyError("Test schema revision is unsupported; no writes performed.")
    return tables


def assert_supported_test_schema(connection, *, require_flashcards: bool = False, require_study_plans: bool = False,
                                 require_study_goals: bool = False, require_study_curriculum: bool = False) -> str:
    revision = connection.scalar(text("SELECT version_num FROM alembic_version"))
    table_count = len(set(inspect(connection).get_table_names()) - {"alembic_version"})
    expected_count = SCHEMA_TABLE_COUNTS.get(revision)
    if expected_count is None or table_count != expected_count:
        raise TestDatabaseSafetyError(
            "Test schema revision/table count is unsupported; no writes performed."
        )
    if require_flashcards and revision not in {
        FLASHCARD_SCHEMA_REVISION, STUDY_PLAN_SCHEMA_REVISION, STUDY_GOAL_SCHEMA_REVISION, STUDY_LESSON_SCHEMA_REVISION,
    }:
        raise TestDatabaseSafetyError(
            "Flashcard tests require the reviewed flashcard migration on the TEST database."
        )
    if require_study_plans and revision not in {STUDY_PLAN_SCHEMA_REVISION, STUDY_GOAL_SCHEMA_REVISION, STUDY_LESSON_SCHEMA_REVISION}:
        raise TestDatabaseSafetyError("Study plan tests require the reviewed study plan migration on the TEST database.")
    if require_study_goals and revision not in {STUDY_GOAL_SCHEMA_REVISION, STUDY_LESSON_SCHEMA_REVISION}:
        raise TestDatabaseSafetyError("Personalized goals require the reviewed study goals migration on the TEST database.")
    if require_study_curriculum and revision != STUDY_LESSON_SCHEMA_REVISION:
        raise TestDatabaseSafetyError("Topic-based lesson persistence requires the new lesson-content migration on the TEST database.")
    return revision


def database_identity(raw: str) -> tuple[str, int, str]:
    try:
        url = make_url(raw.strip())
        if not url.drivername.startswith("postgresql") and url.drivername != "postgres":
            raise ValueError()
        host = (url.host or "").lower().rstrip(".").replace("-pooler.", ".")
        database = unquote(url.database or "")
        if not host or not database:
            raise ValueError()
        return host, url.port or 5432, database
    except Exception:
        raise TestDatabaseSafetyError("Test database URL không hợp lệ; không kết nối hoặc in URL.") from None


def validate_test_target(test_url: str | None, production_url: str | None, confirmed: bool) -> str:
    if not test_url:
        raise TestDatabaseSafetyError("NOT TESTED: cần TEST_DATABASE_URL trong backend/.env.test cho database/branch test riêng.")
    if not confirmed:
        raise TestDatabaseSafetyError("Cần TEST_DATABASE_CONFIRMED=true sau khi xác nhận đây là database/branch test riêng.")
    target = database_identity(test_url)
    if production_url and target == database_identity(production_url):
        raise TestDatabaseSafetyError("Từ chối: test trỏ tới cùng database đang dùng, kể cả URL pooled/direct hoặc role khác.")
    return test_url


def test_database_url() -> str:
    values = dotenv_values(BACKEND_DIR / ".env.test", encoding="utf-8-sig")
    raw = os.environ.get("TEST_DATABASE_URL") or values.get("TEST_DATABASE_URL")
    confirmation = os.environ.get("TEST_DATABASE_CONFIRMED") or values.get("TEST_DATABASE_CONFIRMED") or ""
    return validate_test_target(raw, settings.database_url, confirmation.lower() == "true")


def create_test_engine():
    return create_engine(normalized_database_url(test_database_url()), pool_pre_ping=True,
        hide_parameters=True, connect_args={"connect_timeout": 10})
