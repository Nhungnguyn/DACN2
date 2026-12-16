from fastapi.testclient import TestClient
from pgvector.sqlalchemy import Vector
from sqlalchemy import ForeignKeyConstraint, UniqueConstraint
from sqlalchemy.dialects.postgresql import CITEXT

from app.core.database import normalized_database_url
from app.db.base import Base
import app.models  # noqa: F401
from app.main import create_app


def test_neon_url_gets_ssl_without_exposing_credentials() -> None:
    url = normalized_database_url(
        "postgresql://student:secret@ep-example.us-east-2.aws.neon.tech/studyai"
    )
    assert url.startswith("postgresql+psycopg://")
    assert "sslmode=require" in url
    assert "secret" in url


def test_non_neon_url_keeps_explicit_ssl_settings() -> None:
    url = normalized_database_url(
        "postgresql://student:secret@localhost/studyai?sslmode=verify-full"
    )
    assert "sslmode=verify-full" in url
    assert "require" not in url


def test_models_define_expected_tables_and_unbounded_vector() -> None:
    assert set(Base.metadata.tables) == {
        "users",
        "refresh_tokens",
        "subjects",
        "documents",
        "document_chunks",
        "conversations",
        "messages",
        "quizzes",
        "quiz_questions",
        "quiz_results",
        "flashcard_decks",
        "flashcards",
        "flashcard_reviews",
        "study_plans",
        "study_tasks",
        "study_sessions",
        "study_goals",
        "study_lesson_contents",
    }
    embedding_type = Base.metadata.tables["document_chunks"].c.embedding.type
    assert isinstance(embedding_type, Vector)
    assert embedding_type.dim is None
    assert isinstance(Base.metadata.tables["users"].c.email.type, CITEXT)
    refresh_tokens = Base.metadata.tables["refresh_tokens"]
    assert any(
        isinstance(constraint, UniqueConstraint)
        and tuple(constraint.columns.keys()) == ("token_hash",)
        for constraint in refresh_tokens.constraints
    )
    assert any(
        isinstance(constraint, ForeignKeyConstraint)
        and tuple(element.parent.name for element in constraint.elements)
        == ("user_id",)
        and all(element.ondelete == "CASCADE" for element in constraint.elements)
        for constraint in refresh_tokens.constraints
    )


def test_database_health_is_safe_when_database_is_not_configured(monkeypatch) -> None:
    from app.core import database

    monkeypatch.setattr(database, "engine", None)
    with TestClient(create_app()) as client:
        response = client.get("/health/db")

    assert response.status_code == 503
    assert response.json() == {
        "configured": False,
        "connected": False,
        "status": "disabled",
    }
    assert "DATABASE_URL" not in response.text


def test_documents_enforce_owner_subject_relation() -> None:
    constraints = Base.metadata.tables["documents"].constraints
    assert any(
        isinstance(constraint, ForeignKeyConstraint)
        and tuple(element.parent.name for element in constraint.elements)
        == ("subject_id", "user_id")
        for constraint in constraints
    )
