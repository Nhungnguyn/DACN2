"""No external AI or database connections: mock the service boundaries."""

import json
from types import SimpleNamespace
from uuid import uuid4
from urllib.error import URLError

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.dialects import postgresql

from app.api.dependencies import get_current_user, get_db
from app.core.config import settings
from app.main import create_app
from app.models.study import Conversation, Message
from app.services import ai_provider, conversation_history, document_processing, rag_chat
from app.services.ai_provider import AIProviderError
from app.services.vector_retrieval import (
    RetrievalScope, RetrievedChunk, assert_scope_embedding_dimensions,
    retrieve_relevant_chunks, retrieval_statement,
)
from app.services.text_chunking import prepare_chunks


def source():
    return RetrievedChunk(id=uuid4(), document_id=uuid4(), title="Giáo trình",
        page_start=2, page_end=3, text="Cơ sở dữ liệu là tập dữ liệu có tổ chức.", distance=0.1)


def test_vietnamese_unicode_normalization_and_chunk_ids_are_deterministic():
    import unicodedata
    text = "Tài liệu môn học. " * 100
    first = prepare_chunks([unicodedata.normalize("NFD", text), "", "Trang ba"])
    second = prepare_chunks([text, "", "Trang ba"])
    assert first == second
    assert len({item["chunk_index"] for item in first}) == len(first)
    assert first[-1]["page_start"] == 3


def test_key_alone_never_authorizes_billable_requests(monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", False)
    monkeypatch.setattr(settings, "ai_api_key", "unit-test-key-must-never-leave-process")
    monkeypatch.setattr(ai_provider, "urlopen", lambda *_, **__: pytest.fail("AI is disabled"))
    with pytest.raises(AIProviderError, match="AI đang tắt"):
        ai_provider._post_json("/embeddings", {})


@pytest.mark.parametrize("failure,status", [(TimeoutError(), 504), (URLError("secret-provider-detail"), 503)])
def test_provider_network_failures_are_sanitized(monkeypatch, failure, status):
    monkeypatch.setattr(settings, "ai_enabled", True)
    monkeypatch.setattr(settings, "ai_api_key", "unit-only-key")
    monkeypatch.setattr(settings, "ai_api_base_url", "https://provider.example/v1")
    def fail(*_, **__):
        raise failure
    monkeypatch.setattr(ai_provider, "urlopen", fail)
    with pytest.raises(AIProviderError) as error:
        ai_provider._post_json("/embeddings", {})
    assert error.value.status_code == status
    assert "secret-provider-detail" not in str(error.value)
    assert "unit-only-key" not in str(error.value)


def test_responses_adapter_limits_output_and_disables_provider_storage(monkeypatch):
    monkeypatch.setattr(settings, "ai_chat_api", "responses")
    captured = {}
    def mock_post(path, payload):
        captured.update(path=path, payload=payload)
        return {"status": "completed", "output": [{"type": "message", "content": [
            {"type": "output_text", "text": '{"answer":"Có căn cứ","citations":[]}'}]}]}
    monkeypatch.setattr(ai_provider, "_post_json", mock_post)
    assert json.loads(ai_provider.complete_chat([{"role": "user", "content": "JSON?"}]))["answer"] == "Có căn cứ"
    assert captured["path"] == "/responses"
    assert captured["payload"]["store"] is False
    assert captured["payload"]["max_output_tokens"] == 1200


@pytest.mark.parametrize("result", [{"status":"incomplete", "output":[]}, {"status":"completed", "output":[]}, {"status":"completed", "output":"bad"}, {"status":"completed", "output":[{"type":"message", "content":None}]}])
def test_responses_adapter_rejects_incomplete_or_empty_output(monkeypatch, result):
    monkeypatch.setattr(settings, "ai_chat_api", "responses")
    monkeypatch.setattr(ai_provider, "_post_json", lambda *_: result)
    with pytest.raises(AIProviderError):
        ai_provider.complete_chat([])


@pytest.mark.parametrize("vector", [[0.0, 0.0], [True, 0.2], [float("inf"), 0.1]])
def test_embedding_provider_rejects_invalid_cosine_vectors(monkeypatch, vector):
    monkeypatch.setattr(settings, "ai_embedding_dimensions", 2)
    monkeypatch.setattr(ai_provider, "_post_json", lambda *_: {"data":[{"index":0,"embedding":vector}]})
    with pytest.raises(AIProviderError):
        ai_provider.create_embeddings(["text"])


def test_valid_citations_are_from_retrieved_sources_only(monkeypatch):
    item = source()
    monkeypatch.setattr(rag_chat, "complete_chat", lambda *_: json.dumps({
        "answer":"Nội dung có căn cứ.", "citations":[str(item.id), str(item.id)]}))
    answer, citations = rag_chat._generate_answer("Câu hỏi?", [item], [])
    assert answer == "Nội dung có căn cứ."
    assert citations == [item]


def test_uncited_answer_is_not_presented_as_fact(monkeypatch):
    monkeypatch.setattr(rag_chat, "complete_chat", lambda *_: '{"answer":"Unsupported claim", "citations":[]}')
    answer, citations = rag_chat._generate_answer("Question", [source()], [])
    assert answer == rag_chat.NO_EVIDENCE_ANSWER and citations == []


def test_history_context_is_bounded_and_excludes_system_messages(monkeypatch):
    captured = {}
    def completion(messages):
        captured.update(json.loads(messages[1]["content"]))
        return '{"answer":"No evidence", "citations":[]}'
    monkeypatch.setattr(rag_chat, "complete_chat", completion)
    history = [SimpleNamespace(role="system", content="private")]+[
        SimpleNamespace(role="user", content="x"*5000) for _ in range(20)]
    rag_chat._generate_answer("Question", [source()], history)
    assert sum(len(item["content"]) for item in captured["history"]) <= 6000
    assert all(item["role"] != "system" for item in captured["history"])


def test_retrieval_threshold_owner_and_context_budget(monkeypatch):
    monkeypatch.setattr(settings, "rag_context_max_chars", 12)
    monkeypatch.setattr(settings, "ai_embedding_dimensions", 2)
    rows = [SimpleNamespace(**{**vars(source()), "text":"x"*20, "distance":distance}) for distance in [0.95, 0.1, 0.2]]
    class Database:
        def execute(self, statement):
            compiled = statement.compile(dialect=postgresql.dialect())
            assert "<= " in str(compiled)
            assert "document_chunks.user_id" in str(compiled)
            assert "documents.user_id" in str(compiled)
            return SimpleNamespace(all=lambda: rows)
    result = retrieve_relevant_chunks(Database(), user_id=uuid4(),
        scope=RetrievalScope("document", uuid4()), query_embedding=[0.1, 0.2])
    assert len(result) == 1 and len(result[0].text) == 12


def test_mixed_dimensions_are_blocked_before_pgvector_distance():
    class Database:
        def scalar(self, statement):
            sql = str(statement.compile(dialect=postgresql.dialect()))
            assert "vector_dims" in sql and "vector_norm" in sql
            return 1
    with pytest.raises(HTTPException) as error:
        assert_scope_embedding_dimensions(Database(), uuid4(), RetrievalScope("document", uuid4()))
    assert error.value.status_code == 409


def test_retrieval_rejects_zero_query(monkeypatch):
    monkeypatch.setattr(settings, "ai_embedding_dimensions", 2)
    with pytest.raises(ValueError):
        retrieval_statement(user_id=uuid4(), scope=RetrievalScope("subject", uuid4()), query_embedding=[0,0])


def test_failed_batch_does_not_write_partial_embeddings(monkeypatch):
    monkeypatch.setattr(settings, "ai_embedding_dimensions", 2)
    monkeypatch.setattr(settings, "ai_embedding_batch_size", 1)
    chunks = [SimpleNamespace(text="one", embedding=None), SimpleNamespace(text="two", embedding=None)]
    document = SimpleNamespace(id=uuid4(), status="ready")
    monkeypatch.setattr(rag_chat, "owned_document", lambda *_, **__: document)
    def embed(_):
        raise AIProviderError("Rate limit", status_code=429)
    monkeypatch.setattr(rag_chat, "embed_texts", embed)
    db = SimpleNamespace(scalars=lambda *_: SimpleNamespace(all=lambda: chunks), commit=lambda: pytest.fail("No commit"))
    with pytest.raises(HTTPException) as error:
        rag_chat.index_document(db, user=SimpleNamespace(id=uuid4()), document_id=document.id)
    assert error.value.status_code == 429 and all(item.embedding is None for item in chunks)


def test_index_request_is_bounded_and_reports_partial_progress(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, 'storage_dir', tmp_path)
    monkeypatch.setattr(settings, "ai_embedding_dimensions", 2)
    monkeypatch.setattr(settings, "ai_embedding_batch_size", 1)
    chunks = [SimpleNamespace(id=uuid4(), text="one", embedding=None), SimpleNamespace(id=uuid4(), text="two", embedding=None)]
    document = SimpleNamespace(id=uuid4(), status="ready")
    monkeypatch.setattr(rag_chat, "owned_document", lambda *_, **__: document)
    calls = []
    monkeypatch.setattr(rag_chat, "embed_texts", lambda texts: calls.append(texts) or [[0.1,0.2]])
    db = SimpleNamespace(scalars=lambda *_: SimpleNamespace(all=lambda: chunks), commit=lambda: None)
    result = rag_chat.index_document(db, user=SimpleNamespace(id=uuid4()), document_id=document.id)
    assert calls == [["one"]]
    assert result["embedded_chunk_count"] == 1 and result["chunk_count"] == 2
    assert chunks[1].embedding is None


def test_existing_chunks_are_not_recreated_on_processing(monkeypatch):
    document = SimpleNamespace(id=uuid4())
    monkeypatch.setattr(document_processing, "owned_document", lambda *_, **__: document)
    monkeypatch.setattr(document_processing, "extract_pdf", lambda *_: pytest.fail("Never re-extract indexed chunks"))
    db = SimpleNamespace(scalar=lambda *_: 2)
    assert document_processing.process_document(db, user_id=uuid4(), document_id=document.id) is document


def test_conversation_turn_persists_only_validated_citation_ids():
    added = []
    conversation = Conversation(id=uuid4(), user_id=uuid4(), document_id=uuid4())
    item = source()
    db = SimpleNamespace(add=added.append, commit=lambda: None, refresh=lambda *_: None)
    result = conversation_history.save_turn(db, user_id=conversation.user_id,
        anchor_document_id=conversation.document_id, scope=RetrievalScope("document", conversation.document_id),
        question="Q", answer="A", citations=[item], conversation=conversation)
    assert result is conversation
    assert [(message.role, message.cited_chunk_ids) for message in added] == [("user", []), ("assistant", [item.id])]
    assert added[0].created_at < added[1].created_at


def test_foreign_conversation_is_hidden():
    owner = uuid4()
    class Database:
        def scalar(self, statement):
            compiled = statement.compile(dialect=postgresql.dialect())
            assert owner in compiled.params.values()
            return None
    with pytest.raises(HTTPException) as error:
        conversation_history.get_owned_conversation(Database(), uuid4(), owner)
    assert error.value.status_code == 404


def test_ai_status_requires_authentication_and_never_exposes_secrets(monkeypatch):
    app = create_app()
    app.dependency_overrides[get_db] = lambda: object()
    with TestClient(app) as client:
        assert client.get("/chat/status").status_code == 401
        assert client.post(f"/documents/{uuid4()}/process").status_code == 401
        app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=uuid4())
        monkeypatch.setattr(settings, "ai_api_key", "secret-unit-test-marker")
        monkeypatch.setattr(settings, "ai_enabled", False)
        response = client.get("/chat/status")
        assert response.status_code == 200 and response.json()["enabled"] is False
        assert response.json()["configured"] is True
        assert "secret-unit-test-marker" not in response.text
