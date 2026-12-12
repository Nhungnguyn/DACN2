"""Demo coverage uses a temporary ledger and SDK mock transport, never Google or Neon."""

from concurrent.futures import ThreadPoolExecutor
import json
from uuid import UUID

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core import database
from app.core.config import settings
from app.services import ai_provider, document_summary, quiz_learning, rag_chat
from app.services.ai_provider import AIProviderError
from app.services.embeddings import embed_texts
from testing.gemini_budget import MODELS, guarded_sdk
from testing.gemini_demo import DemoScope, install_demo_routes
from testing.gemini_demo_ledger import ACTIVE_OPERATION, DemoLedger, DemoOperation, DemoTransport, LIMITS
from testing.local_app import local_test_app
from testing.pdf_fixture import pdf_bytes


def test_ledger_is_atomic_persistent_and_cannot_reinitialize(tmp_path, monkeypatch):
    monkeypatch.setattr("testing.gemini_demo_ledger.RPM", {"chat": 100, "embedding": 100})
    path = tmp_path / "demo.sqlite3"
    with pytest.raises(AIProviderError):
        DemoLedger(path, "approved")
    assert not path.exists()
    ledger = DemoLedger(path, "approved", initialize=True)

    def reserve(_):
        try:
            ledger.reserve("chat", 100)
            return True
        except AIProviderError as error:
            assert error.status_code == 429
            return False

    with ThreadPoolExecutor(max_workers=8) as workers:
        assert sum(workers.map(reserve, range(40))) == 30
    assert DemoLedger(path, "approved").status()["remaining"] == {"chat": 0, "embedding": 40}
    with pytest.raises(FileExistsError):
        DemoLedger(path, "approved", initialize=True)
    with pytest.raises(ValueError):
        DemoLedger(path, "different-scope")


def test_wire_and_rate_limits_and_provider_quota_stop_without_retry(tmp_path):
    ledger = DemoLedger(tmp_path / "demo.sqlite3", "approved", initialize=True)
    seen = []

    def provider(request):
        seen.append(request)
        return httpx.Response(429, json={"error": {"code": 429}})

    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{MODELS['chat']}:generateContent"
    with httpx.Client(transport=DemoTransport(ledger, inner=httpx.MockTransport(provider))) as client:
        with pytest.raises(AIProviderError) as unapproved:
            client.post(endpoint, json={"generationConfig": {"maxOutputTokens": 32}})
        assert unapproved.value.status_code == 403
        permit = ACTIVE_OPERATION.set(DemoOperation("ask"))
        try:
            for body, expected in [({"contents": "x" * 70000}, 413), ({"generationConfig": {"maxOutputTokens": 9000}}, 403)]:
                with pytest.raises(AIProviderError) as rejected:
                    client.post(endpoint, json=body)
                assert rejected.value.status_code == expected
            ledger.reserve("embedding", 16384)
            with pytest.raises(AIProviderError) as minute_cap:
                ledger.reserve("embedding", 16384)
            assert minute_cap.value.status_code == 429
            assert client.post(endpoint, json={"generationConfig": {"maxOutputTokens": 32}}).status_code == 429
            with pytest.raises(AIProviderError) as halted:
                client.post(endpoint, json={"generationConfig": {"maxOutputTokens": 32}})
            assert halted.value.status_code == 429
        finally:
            ACTIVE_OPERATION.reset(permit)
    assert len(seen) == 1
    assert ledger.status()["remaining"] == {"chat": 29, "embedding": 39}
    assert ledger.status()["halted"]


def test_report_limit_is_separate_from_default_ledger(tmp_path):
    from scripts.run_gemini_demo import REPORT_LIMITS

    report = DemoLedger(tmp_path / "report.sqlite3", "approved report", initialize=True, limits=REPORT_LIMITS)
    atlas = DemoLedger(tmp_path / "atlas.sqlite3", "approved atlas", initialize=True)
    report.reserve("embedding", 100)
    assert report.status()["remaining"] == {"chat": 30, "embedding": 33}
    assert atlas.status()["remaining"] == {"chat": 30, "embedding": 40}


def register(client, name):
    response = client.post("/auth/register", json={"email": f"{name}@example.com", "display_name": name,
                                                   "password": "Demo-test-fixture-only-6!"})
    assert response.status_code == 201
    return response.json()


def test_demo_api_scope_citations_summary_and_quiz_via_sdk_mock(tmp_path, monkeypatch):
    origin = "http://127.0.0.1:18111"
    with local_test_app(tmp_path) as app, TestClient(app) as client:
        approved = register(client, "approved")
        other = register(client, "other")
        client.headers["Authorization"] = "Bearer " + approved["access_token"]
        subject = client.post("/subjects", json={"name": "Demo fixture"}).json()["id"]
        document = client.post(f"/subjects/{subject}/documents", files={"file": ("fixture.pdf", pdf_bytes("Approved PDF facts. " * 75), "application/pdf")}).json()["id"]
        unapproved = client.post(f"/subjects/{subject}/documents", files={"file": ("other.pdf", pdf_bytes("Other facts."), "application/pdf")}).json()["id"]

    wire = []

    def provider(request):
        body = json.loads(request.content)
        wire.append(body)
        if "requests" in body:
            return httpx.Response(200, json={"embeddings": [{"values": [1.0] * 768} for _ in body["requests"]]})
        payload = json.loads(body["contents"][-1]["parts"][0]["text"])
        if "required_questions" in payload:
            output = {"questions": [{"prompt": f"Câu {i+1}?", "options": ["A", "B", "C", "D"], "correct_index": 0,
                "explanation": "Theo tài liệu", "chunk_id": payload["sources"][0]["id"]} for i in range(payload["required_questions"])]}
        elif "phase" in payload:
            output = {"points": [{"text": "Ý chính theo nguồn", "chunk_ids": [payload["material"][0]["id"]]}]}
        else:
            output = {"answer": "Đáp án theo PDF", "citations": [payload["sources"][0]["id"]]}
        return httpx.Response(200, json={"candidates": [{"finishReason": "STOP",
            "content": {"role": "model", "parts": [{"text": json.dumps(output)}]}}]})

    with local_test_app(tmp_path) as app, monkeypatch.context() as demo:
        demo.setattr(settings, "ai_provider", "gemini")
        demo.setattr(settings, "gemini_api_key", "demo-sdk-mock-only")
        demo.setattr(settings, "gemini_chat_model", MODELS["chat"])
        demo.setattr(settings, "gemini_embed_model", MODELS["embedding"])
        demo.setattr(settings, "ai_embedding_batch_size", 1)
        demo.setattr(rag_chat, "embed_texts", embed_texts)
        for module in (rag_chat, document_summary, quiz_learning):
            demo.setattr(module, "complete_chat", ai_provider.complete_chat)
        with Session(database.engine) as db:
            scope, metadata = DemoScope.inspect(db, UUID(approved["user"]["id"]), UUID(document), tmp_path)
        assert metadata == {"title": "fixture", "page_count": 1, "chunks": 2, "embedded": 0,
                            "full_summary_maximum_calls": 1}
        ledger = DemoLedger(tmp_path / "demo.sqlite3", "approved", initialize=True)
        install_demo_routes(app, database.engine, scope, ledger)
        def transport(store):
            return DemoTransport(store, inner=httpx.MockTransport(provider))

        with guarded_sdk(ledger, transport_factory=transport), TestClient(app) as client:
            assert client.post(f"/documents/{document}/index").status_code == 401
            client.headers.update({"Authorization": "Bearer " + other["access_token"], "Origin": origin})
            denied = client.post(f"/documents/{document}/index")
            assert denied.status_code == 403 and denied.headers["access-control-allow-origin"] == origin
            client.headers["Authorization"] = "Bearer " + approved["access_token"]
            assert client.post(f"/documents/{unapproved}/quiz-suggestions", json={"count": 5}).status_code == 403
            assert client.post("/chat/ask", json={"subject_id": subject, "question": "Scope?"}).status_code == 403
            assert not wire

            query = {"document_id": document, "question": "What is in this PDF?"}
            assert client.post("/chat/ask", json=query).status_code == 409
            indexed = client.post(f"/documents/{document}/index")
            assert indexed.status_code == 200, indexed.text
            assert indexed.json()["embedded_chunk_count"] == 1
            second_batch = client.post(f"/documents/{document}/index")
            assert second_batch.status_code == 200 and second_batch.json()["embedded_chunk_count"] == 2
            answer = client.post("/chat/ask", json=query)
            assert answer.status_code == 200, answer.text
            assert answer.json()["citations"][0]["page_start"] == 1
            assert client.post("/chat/ask", json=query).status_code == 409
            follow_up = client.post("/chat/ask", json={"conversation_id": answer.json()["conversation_id"],
                                                      "question": "Name one fact in this PDF."})
            assert follow_up.status_code == 200, follow_up.text
            assert follow_up.json()["conversation_id"] == answer.json()["conversation_id"]
            assert json.loads(wire[-1]["contents"][-1]["parts"][0]["text"])["history"] == []

            summary = client.post(f"/documents/{document}/summaries", json={}).json()
            advance = f"/summaries/{summary['id']}/advance"
            assert client.post(advance).status_code == 409
            summary_status = client.post(advance, json={"expected_successful_calls": 0})
            assert summary_status.status_code == 200, summary_status.text
            assert summary_status.json()["sections"][0]["sources"][0]["page_start"] == 1
            assert client.post(advance, json={"expected_successful_calls": 0}).status_code == 409
            for count in (5, 10, 15):
                quiz = client.post(f"/documents/{document}/quiz-suggestions", json={"count": count})
                assert quiz.status_code == 200, quiz.text
                assert len(quiz.json()["questions"]) == count
                assert all(q["source_page"] == 1 and len(q["options"]) == 4 for q in quiz.json()["questions"])
            assert len(wire) == 10
            assert ledger.status()["remaining"] == {"chat": LIMITS["chat"] - 6, "embedding": LIMITS["embedding"] - 4}
