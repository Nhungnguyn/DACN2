from concurrent.futures import ThreadPoolExecutor
import time
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core import database
from app.services import document_summary, quiz_learning, rag_chat
from app.services.ai_provider import AIProviderError
from testing.gemini_demo import DemoScope, install_demo_routes
from testing.gemini_demo_ledger import ACTIVE_OPERATION
from testing.gemini_multi_ledger import MultiLedger
from testing.local_app import local_test_app
from testing.pdf_fixture import pdf_bytes


def test_persistent_document_owner_and_global_caps_are_atomic(tmp_path, monkeypatch):
    monkeypatch.setattr("testing.gemini_multi_ledger.TOTAL_LIMITS", {"embedding": 5, "chat": 5})
    monkeypatch.setattr("testing.gemini_multi_ledger.OWNER_LIMITS", {"embedding": 3, "chat": 3})
    path = tmp_path / "multi.db"
    ledger = MultiLedger(path, "approved-test", initialize=True)
    owner, other = uuid4(), uuid4()
    scopes = [DemoScope(i, uuid4(), "pdf", "chunks") for i in (owner, owner, other)]
    for scope, limit in zip(scopes, (2, 3, 3)):
        ledger.approve(scope, "test-only", limit, 1)
    first, second, third = [ledger.document(scope.owner, scope.document)[1] for scope in scopes]

    def reserve(budget):
        try:
            budget.reserve("embedding", 1)
            return True
        except AIProviderError as error:
            assert error.status_code == 429
            return False

    with ThreadPoolExecutor(max_workers=8) as pool:
        assert sum(pool.map(reserve, [first] * 5)) == 2
        assert sum(pool.map(reserve, [second] * 5)) == 1
        assert sum(pool.map(reserve, [third] * 5)) == 2
    reopened = MultiLedger(path, "approved-test")
    assert reopened.status()["remaining"]["embedding"] == 0
    assert reopened.document(owner, scopes[1].document)[1].status()["remaining"]["embedding"] == 0
    with pytest.raises(ValueError):
        reopened.approve(scopes[0], "new-reference", 3, 3)


def test_two_pdfs_switch_independently_and_second_approval_is_live_without_restart(tmp_path, monkeypatch):
    with local_test_app(tmp_path) as app:
        ledger = MultiLedger(tmp_path / "multi.db", "synthetic-test", initialize=True)
        close = install_demo_routes(app, database.engine, None, ledger)

        def reserve_then(kind, operation):
            def call(*args, **kwargs):
                context = ACTIVE_OPERATION.get()
                context.budget.reserve(kind, 1)
                context.reserved = True
                return operation(*args, **kwargs)
            return call

        monkeypatch.setattr(rag_chat, "embed_texts", reserve_then("embedding", rag_chat.embed_texts))
        for module in (rag_chat, document_summary, quiz_learning):
            monkeypatch.setattr(module, "complete_chat", reserve_then("chat", module.complete_chat))
        try:
            with TestClient(app) as client:
                def register(name):
                    account = client.post("/auth/register", json={"email": f"{name}@example.com", "display_name": name,
                        "password": "Unit-test-fixture-password-42!"}).json()
                    return UUID(account["user"]["id"]), {"Authorization": "Bearer " + account["access_token"]}

                owner, headers = register("student")
                _, other = register("outsider")
                subject = client.post("/subjects", headers=headers, json={"name": "Synthetic TEST"}).json()["id"]
                first, second = [client.post(f"/subjects/{subject}/documents", headers=headers, files={"file": (
                    name + ".pdf", pdf_bytes(text), "application/pdf")}).json()["id"] for name, text in (
                        ("Alpha", "The first fictitious launch code is ALPHA-123."),
                        ("Beta", "The second fictitious launch code is BETA-456."))]

                def approve(identifier):
                    with Session(database.engine) as db:
                        scope, _ = DemoScope.inspect(db, owner, UUID(identifier), tmp_path)
                    ledger.approve(scope, "test-only", 5, 5)

                def index(identifier):
                    path = f"/documents/{identifier}/index-job"
                    assert client.post(path, headers=headers).status_code == 202
                    for _ in range(100):
                        status = client.get(path, headers=headers).json()
                        if status["status"] == "completed":
                            assert status["embedded_chunk_count"] == 1
                            return
                        assert status["status"] != "stopped", status
                        time.sleep(.02)
                    pytest.fail("Index worker did not complete")

                approve(first)
                assert client.get(f"/documents/{first}/index-job").status_code == 401
                assert client.post(f"/documents/{first}/index-job", headers=other).status_code == 404
                assert client.get(f"/documents/{second}/index-job", headers=headers).status_code == 403
                assert client.post(f"/documents/{second}/quiz-suggestions", headers=headers, json={"count": 5}).status_code == 403
                approve(second)
                sources = client.get(f"/subjects/{subject}/chat-sources", headers=headers)
                assert sources.status_code == 200 and sources.json()["can_ask"]
                assert "có thể chat bằng các đoạn văn bản" in sources.json()["message"]
                embedding_before = ledger.status()["remaining"]["embedding"]
                partial = client.post("/chat/ask", headers=headers, json={"subject_id": subject,
                    "question": "What is the launch code?"})
                assert partial.status_code == 200, partial.text
                assert partial.json()["citations"][0]["document_id"] in {first, second}
                assert ledger.status()["remaining"]["embedding"] == embedding_before
                index(first)
                index(second)
                index(first)

                def ask(identifier, code):
                    result = client.post("/chat/ask", headers=headers, json={"document_id": identifier,
                                                                          "question": "What is the launch code?"})
                    assert result.status_code == 200, result.text
                    body = result.json()
                    assert code in body["answer"]
                    assert body["citations"][0]["document_id"] == identifier
                    return body["conversation_id"]

                one = ask(first, "ALPHA-123")
                two = ask(second, "BETA-456")
                assert one != two
                assert client.get(f"/chat/conversations/{one}", headers=other).status_code == 404
                assert client.post("/chat/ask", headers=other, json={"conversation_id": two, "question": "Code?"}).status_code == 404
                quiz = client.post(f"/documents/{second}/quiz-suggestions", headers=headers, json={"count": 10})
                assert quiz.status_code == 200 and len(quiz.json()["questions"]) == 10
                start = client.post(f"/documents/{first}/summaries", headers=headers, json={})
                advance = client.post(f"/summaries/{start.json()['id']}/advance", headers=headers, json={"expected_successful_calls": 0})
                assert advance.status_code == 200 and advance.json()["status"] == "completed"
                status = client.get("/test/gemini-demo/status", headers=headers).json()["documents"]
                assert status[first]["remaining"] == status[second]["remaining"] == {"embedding": 3, "chat": 2}
        finally:
            close()
