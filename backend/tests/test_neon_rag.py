"""Real pgvector/SQL tests, only on a separately confirmed test database.

AI is mocked, and network provider access is forbidden even if local keys exist.
"""
import json
import os
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select

from test_neon_auth_integration import neon_client  # noqa: F401
from test_neon_library import library_client, pdf_bytes, subject  # noqa: F401
from app.core.config import settings
from app.models.study import DocumentChunk, Message
from app.services import ai_provider, rag_chat
from app.services.ai_provider import AIProviderError

pytestmark = pytest.mark.skipif(os.getenv("STUDYAI_RUN_NEON_AUTH") != "1", reason="Opt-in isolated PostgreSQL RAG test")


@pytest.fixture
def rag_client(library_client, monkeypatch):
    client, db, root, owner_id = library_client
    monkeypatch.setattr(settings, "ai_enabled", False)
    monkeypatch.setattr(settings, "ai_embedding_dimensions", 3)
    monkeypatch.setattr(ai_provider, "urlopen", lambda *_, **__: pytest.fail("Real AI network forbidden"))
    monkeypatch.setattr(rag_chat, "embed_texts", lambda texts, **kwargs: [[1.0,0.0,0.0] for _ in texts])
    def completion(messages):
        payload = json.loads(messages[1]["content"])
        return json.dumps({"answer":"Theo tài liệu: StudyAI database testing text.",
            "citations":[payload["sources"][0]["id"]]})
    monkeypatch.setattr(rag_chat, "complete_chat", completion)
    sid = subject(client)["id"]
    response = client.post(f"/subjects/{sid}/documents", files={"file":("rag.pdf",pdf_bytes(),"application/pdf")})
    assert response.status_code == 201
    return client, db, response.json()["id"], sid


def test_pgvector_index_reprocess_chat_history_and_cross_account_isolation(rag_client):
    client, db, did, sid = rag_client
    before = client.get(f"/documents/{did}/chunks").json()
    assert client.post(f"/documents/{did}/process").status_code == 200
    assert client.get(f"/documents/{did}/chunks").json() == before
    indexed = client.post(f"/documents/{did}/index")
    assert indexed.status_code == 200
    assert indexed.json()["embedded_chunk_count"] == len(before)
    assert client.post(f"/documents/{did}/index").json() == indexed.json()
    vectors = db.scalars(select(DocumentChunk.embedding).where(DocumentChunk.document_id == UUID(did))).all()
    assert vectors and all(list(vector) == [1.0,0.0,0.0] for vector in vectors)
    response = client.post("/chat/ask", json={"question":"Nội dung là gì?", "subject_id":sid})
    assert response.status_code == 200, response.json()
    result = response.json()
    assert result["citations"][0]["chunk_id"] == before[0]["id"]
    assert result["citations"][0]["page_start"] == 1
    cid = result["conversation_id"]
    history = client.get(f"/chat/conversations/{cid}").json()
    assert [item["role"] for item in history["messages"]] == ["user", "assistant"]
    assert history["messages"][1]["sources"] == result["citations"]
    assert client.post("/chat/ask", json={"question":"Giải thích thêm", "conversation_id":cid}).status_code == 200
    assert len(client.get(f"/chat/conversations/{cid}").json()["messages"]) == 4
    assert any(item["id"] == cid for item in client.get("/chat/conversations").json())
    other = client.post("/auth/register", json={"email":f"rag-other-{uuid4().hex}@example.com", "display_name":"Other", "password":"Rag-test-password-2026!"})
    assert other.status_code == 201
    client.headers["Authorization"] = f"Bearer {other.json()['access_token']}"
    assert client.get(f"/chat/conversations/{cid}").status_code == 404
    assert client.get("/chat/conversations").json() == []
    assert client.post(f"/documents/{did}/process").status_code == 404
    assert client.post(f"/documents/{did}/index").status_code == 404
    assert client.post("/chat/ask", json={"question":"Q", "conversation_id":cid}).status_code == 404
    assert client.post("/chat/ask", json={"question":"Q", "document_id":did}).status_code == 404


def test_no_evidence_does_not_call_chat_provider(rag_client, monkeypatch):
    client, db, did, _ = rag_client
    assert client.post(f"/documents/{did}/index").status_code == 200
    monkeypatch.setattr(rag_chat, "embed_texts", lambda _, **kwargs: [[-1.0,0.0,0.0]])
    monkeypatch.setattr(rag_chat, "complete_chat", lambda _: pytest.fail("No context, no chat call"))
    result = client.post("/chat/ask", json={"question":"Unrelated question", "document_id":did})
    assert result.status_code == 200
    assert result.json()["answer"] == rag_chat.NO_EVIDENCE_ANSWER
    assert result.json()["citations"] == []


def test_subject_chat_uses_two_postgres_pdfs_and_excludes_other_subject(rag_client, monkeypatch):
    client, _, first, subject_id = rag_client
    other_subject = subject(client, "Outside subject")["id"]

    def upload(destination, filename):
        response = client.post(f"/subjects/{destination}/documents", files={"file": (filename, pdf_bytes(), "application/pdf")})
        assert response.status_code == 201, response.text
        document_id = response.json()["id"]
        assert client.post(f"/documents/{document_id}/index").status_code == 200
        return document_id

    second = upload(subject_id, "second.pdf")
    outside = upload(other_subject, "outside.pdf")
    assert client.post(f"/documents/{first}/index").status_code == 200
    monkeypatch.setattr(settings, "rag_top_k", 8)
    candidates = {}

    def completion(messages):
        sources = json.loads(messages[1]["content"])["sources"]
        candidates.update({source["id"]: source for source in sources})
        return json.dumps({"answer": "Thông tin được tìm thấy trong cả hai nguồn.", "citations": list(candidates)})

    monkeypatch.setattr(rag_chat, "complete_chat", completion)
    response = client.post("/chat/ask", json={"question": "Đối chiếu hai tài liệu của môn.", "subject_id": subject_id})
    assert response.status_code == 200, response.text
    cited = {cite["document_id"] for cite in response.json()["citations"]}
    assert cited == {first, second}
    assert outside not in cited
    assert client.get(f"/chat/conversations/{response.json()['conversation_id']}").json()["messages"][-1]["sources"] == response.json()["citations"]


def test_provider_failure_does_not_save_incomplete_turn(rag_client, monkeypatch):
    client, db, did, _ = rag_client
    assert client.post(f"/documents/{did}/index").status_code == 200
    before = db.scalar(select(func.count()).select_from(Message))
    def fail(_):
        raise AIProviderError("Dịch vụ AI đang giới hạn yêu cầu.", status_code=429)
    monkeypatch.setattr(rag_chat, "complete_chat", fail)
    response = client.post("/chat/ask", json={"question":"Q", "document_id":did})
    assert response.status_code == 429
    assert db.scalar(select(func.count()).select_from(Message)) == before
