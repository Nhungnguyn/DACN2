"""Flashcard integration tests require the isolated, migrated TEST database."""

import os
from uuid import UUID, uuid4

import pytest

from app.core.config import settings
from app.models.study import Quiz, QuizQuestion, QuizResult
from app.services import ai_provider
from testing.database import (
    FLASHCARD_SCHEMA_REVISION,
    STUDY_PLAN_SCHEMA_REVISION,
    TestDatabaseSafetyError,
    assert_supported_test_schema,
)
from test_neon_auth_integration import neon_client  # noqa: F401
from test_neon_library import pdf_bytes, subject  # noqa: F401

pytestmark = pytest.mark.skipif(
    os.getenv("STUDYAI_RUN_NEON_AUTH") != "1",
    reason="Opt-in isolated Neon integration test",
)


@pytest.fixture
def flashcard_client(neon_client, tmp_path, monkeypatch):
    client, db = neon_client
    try:
        revision = assert_supported_test_schema(db.connection(), require_flashcards=True)
    except TestDatabaseSafetyError as error:
        pytest.skip(str(error))
    assert revision in {FLASHCARD_SCHEMA_REVISION,STUDY_PLAN_SCHEMA_REVISION}

    monkeypatch.setattr(settings, "storage_dir", tmp_path)
    monkeypatch.setattr(settings, "flashcards_enabled", True)
    monkeypatch.setattr(settings, "flashcards_ai_enabled", False)
    monkeypatch.setattr(settings, "ai_enabled", False)
    monkeypatch.setattr(
        ai_provider,
        "urlopen",
        lambda *_args, **_kwargs: pytest.fail("Real AI provider access is forbidden."),
    )
    registered = client.post(
        "/auth/register",
        json={
            "email": f"flashcard-{uuid4().hex}@example.com",
            "display_name": "Flashcard integration test",
            "password": "Flashcard-test-password-2026!",
        },
    )
    assert registered.status_code == 201
    client.headers["Authorization"] = f"Bearer {registered.json()['access_token']}"
    return client, db


def create_deck(client, subject_id, *, document_id=None):
    response = client.post(
        "/flashcards/decks",
        json={
            "subject_id": subject_id,
            "document_id": document_id,
            "name": "Ôn tập chương 1",
            "description": "Thẻ do người học tự kiểm tra.",
        },
    )
    assert response.status_code == 201, response.json()
    return response.json()


def create_card(client, deck_id, *, source_document_id=None, source_page=None):
    response = client.post(
        f"/flashcards/decks/{deck_id}/cards",
        json={
            "question": "Khóa chính dùng để làm gì?",
            "answer": "Định danh duy nhất một bản ghi.",
            "topic": "Cơ sở dữ liệu",
            "source_document_id": source_document_id,
            "source_page": source_page,
        },
    )
    assert response.status_code == 201, response.json()
    return response.json()


def test_flashcard_crud_due_review_idempotency_and_history(flashcard_client):
    client, _ = flashcard_client
    subject_id = subject(client)["id"]
    deck = create_deck(client, subject_id)
    card = create_card(client, deck["id"])
    assert deck["card_count"] == 0
    assert client.get("/flashcards/cards", params={"deck_id": deck["id"]}).json()[0]["id"] == card["id"]
    assert client.get("/flashcards/cards", params={"due_only": "true"}).json()[0]["id"] == card["id"]

    updated = client.patch(
        f"/flashcards/cards/{card['id']}",
        json={
            "question": "Khóa chính định danh điều gì?",
            "answer": "Một bản ghi duy nhất.",
            "topic": "Cơ sở dữ liệu",
            "source_document_id": None,
            "source_chunk_id": None,
            "source_page": None,
            "expected_version": 0,
        },
    )
    assert updated.status_code == 200
    assert updated.json()["version"] == 1
    assert client.patch(
        f"/flashcards/cards/{card['id']}",
        json={
            "question": "Stale edit",
            "answer": "Must be rejected.",
            "expected_version": 0,
        },
    ).status_code == 409

    review_input = {
        "rating": "good",
        "expected_version": 1,
        "request_id": "review-retry-0001",
    }
    first = client.post(
        f"/flashcards/cards/{card['id']}/reviews", json=review_input
    )
    retry = client.post(
        f"/flashcards/cards/{card['id']}/reviews", json=review_input
    )
    assert first.status_code == 200
    assert retry.status_code == 200
    assert retry.json()["id"] == first.json()["id"]
    assert first.json()["interval_minutes"] == 1440
    assert client.get("/flashcards/cards", params={"due_only": "true"}).json() == []
    assert len(client.get("/flashcards/reviews", params={"card_id": card["id"]}).json()) == 1

    second = create_card(client, deck["id"])
    assert client.delete(f"/flashcards/cards/{second['id']}").status_code == 204
    renamed = client.patch(
        f"/flashcards/decks/{deck['id']}",
        json={"name": "Ôn tập đã sửa", "description": ""},
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Ôn tập đã sửa"
    assert client.delete(f"/flashcards/decks/{deck['id']}").status_code == 204


def test_flashcard_source_validation_and_ai_suggestions_stay_disabled(flashcard_client):
    client, _ = flashcard_client
    subject_id = subject(client)["id"]
    uploaded = client.post(
        f"/subjects/{subject_id}/documents",
        files={"file": ("source.pdf", pdf_bytes(), "application/pdf")},
    )
    assert uploaded.status_code == 201
    document_id = uploaded.json()["id"]
    deck = create_deck(client, subject_id, document_id=document_id)
    card = create_card(
        client,
        deck["id"],
        source_document_id=document_id,
        source_page=1,
    )
    assert card["source_document_id"] == document_id
    assert card["source_page"] == 1
    assert client.post(
        f"/flashcards/decks/{deck['id']}/suggestions", json={"count": 3}
    ).status_code == 503

    other_subject = subject(client, "Môn khác")
    other_document = client.post(
        f"/subjects/{other_subject['id']}/documents",
        files={"file": ("other.pdf", pdf_bytes(), "application/pdf")},
    )
    assert other_document.status_code == 201
    invalid = client.post(
        f"/flashcards/decks/{deck['id']}/cards",
        json={
            "question": "Không được gắn nguồn môn khác?",
            "answer": "Nguồn phải thuộc đúng bộ thẻ.",
            "source_document_id": other_document.json()["id"],
            "source_page": 1,
        },
    )
    assert invalid.status_code == 422


def test_account_cannot_read_or_change_another_users_flashcards(flashcard_client):
    client, _ = flashcard_client
    subject_id = subject(client)["id"]
    deck = create_deck(client, subject_id)
    card = create_card(client, deck["id"])
    other = client.post(
        "/auth/register",
        json={
            "email": f"other-flashcard-{uuid4().hex}@example.com",
            "display_name": "Other account",
            "password": "Other-flashcard-password-2026!",
        },
    )
    assert other.status_code == 201
    client.headers["Authorization"] = f"Bearer {other.json()['access_token']}"

    assert client.get(f"/flashcards/decks/{deck['id']}").status_code == 404
    assert client.get(f"/flashcards/cards/{card['id']}").status_code == 404
    assert client.get(
        "/flashcards/cards", params={"deck_id": deck["id"]}
    ).status_code == 404
    assert client.patch(
        f"/flashcards/cards/{card['id']}",
        json={
            "question": "No access",
            "answer": "No access",
            "expected_version": 0,
        },
    ).status_code == 404
    assert client.delete(f"/flashcards/cards/{card['id']}").status_code == 404
    assert client.post(
        f"/flashcards/cards/{card['id']}/reviews",
        json={
            "rating": "again",
            "expected_version": 0,
            "request_id": "foreign-review-001",
        },
    ).status_code == 404
    assert client.get("/flashcards/reviews").json() == []
    assert client.get(
        "/flashcards/weaknesses", params={"subject_id": subject_id}
    ).status_code == 404


def test_quiz_weakness_summary_uses_saved_results_and_related_cards(flashcard_client):
    client, db = flashcard_client
    subject_data = subject(client, "Sinh học")
    uploaded = client.post(
        f"/subjects/{subject_data['id']}/documents",
        files={"file": ("chapter.pdf", pdf_bytes(), "application/pdf")},
    )
    assert uploaded.status_code == 201
    document_id = UUID(uploaded.json()["id"])
    deck = create_deck(
        client, subject_data["id"], document_id=str(document_id)
    )
    card = create_card(
        client,
        deck["id"],
        source_document_id=str(document_id),
        source_page=1,
    )

    quiz = Quiz(
        document_id=document_id,
        user_id=UUID(client.get("/auth/me").json()["id"]),
        title="Kiểm tra chương",
        question_count=5,
    )
    db.add(quiz)
    db.flush()
    questions = [
        QuizQuestion(
            quiz_id=quiz.id,
            prompt=f"Câu {index + 1}",
            options=["Đúng", "Sai"],
            correct_index=0,
            source_page=1,
        )
        for index in range(5)
    ]
    db.add_all(questions)
    db.flush()
    wrong_answers = {str(question.id): 1 for question in questions}
    for _ in range(3):
        db.add(
            QuizResult(
                quiz_id=quiz.id,
                user_id=quiz.user_id,
                answers=wrong_answers,
                score=0,
                total=5,
            )
        )
    db.flush()

    response = client.get(
        "/flashcards/weaknesses",
        params={"subject_id": subject_data["id"]},
    )

    assert response.status_code == 200, response.json()
    result = response.json()
    assert result["attempt_count"] == 3
    assert result["total_correct"] == 0
    assert result["total_incorrect"] == 15
    assert len(result["groups"]) == 1
    group = result["groups"][0]
    assert group["subject_id"] == subject_data["id"]
    assert group["subject_name"] == "Sinh học"
    assert group["source_page"] == 1
    assert group["answered"] == 15
    assert group["incorrect"] == 15
    assert group["sufficient_data"] is True
    assert group["needs_review"] is True
    assert group["suggested_cards"][0]["id"] == card["id"]
