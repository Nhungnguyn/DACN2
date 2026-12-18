"""Exercise the installed official SDK against httpx.MockTransport, never Google."""
import json
import math
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from google.genai import types
from pgvector import Vector
from sqlalchemy.dialects import postgresql

from app.core.config import settings
from app.main import create_app
from app.api.dependencies import get_current_user
from app.services import ai_provider, gemini_provider, embedding_identity, rag_chat
from app.services.ai_provider import AIProviderError
from app.services.embeddings import embed_texts
from app.services.vector_retrieval import RetrievalScope, retrieval_statement


@pytest.fixture
def gemini(monkeypatch):
    monkeypatch.setattr(settings, 'ai_provider', 'gemini')
    monkeypatch.setattr(settings, 'ai_enabled', True)
    monkeypatch.setattr(settings, 'gemini_api_key', 'unit-test-only-key')
    monkeypatch.setattr(settings, 'gemini_embed_dimension', 768)
    monkeypatch.setattr(settings, 'gemini_chat_model', 'gemini-2.5-flash')
    original = gemini_provider.genai.Client
    calls = []
    options_seen = []
    reply = {'body': {'candidates': [{'finishReason': 'STOP', 'content': {'parts': [
        {'text': '{"answer":"Nội dung tiếng Việt","citations":[]}'}], 'role': 'model'}}]}, 'status': 200}
    def handler(request):
        calls.append((request.url.path, json.loads(request.content)))
        if reply.get('exception') is not None:
            raise reply['exception']
        return httpx.Response(reply['status'], json=reply['body'])
    def factory(**kwargs):
        options_seen.append(kwargs)
        kwargs['http_options'] = kwargs['http_options'].model_copy(update={
            'httpx_client': httpx.Client(transport=httpx.MockTransport(handler))})
        return original(**kwargs)
    monkeypatch.setattr(gemini_provider.genai, 'Client', factory)
    return reply, calls, options_seen


@pytest.mark.parametrize('model', ['gemini-2.5-flash', 'gemini-3.5-flash-lite'])
def test_sdk_chat_uses_gemini_json_and_system_instruction_without_openai_parameters(gemini, monkeypatch, model):
    monkeypatch.setattr(settings, 'gemini_chat_model', model)
    _, calls, options = gemini
    output = ai_provider.complete_chat([{'role':'system','content':'Chỉ dựa trên PDF'},
        {'role':'user','content':'Câu hỏi tiếng Việt'}])
    assert json.loads(output)['answer'] == 'Nội dung tiếng Việt'
    path, payload = calls[0]
    assert f'{model}:generateContent' in path
    assert payload['generationConfig']['responseMimeType'] == 'application/json'
    assert payload['systemInstruction']['parts'][0]['text'] == 'Chỉ dựa trên PDF'
    assert payload['contents'][0]['role'] == 'user'
    assert not {'reasoning','store','max_tokens','response_format'} & payload.keys()
    assert not {'temperature','topP','topK','candidateCount','thinkingConfig'} & payload['generationConfig'].keys()
    assert options[0]['vertexai'] is False
    assert options[0]['http_options'].timeout == settings.ai_timeout_seconds * 1000
    assert options[0]['http_options'].retry_options.attempts == 1


def test_gemini_short_output_cap_and_prefill_guard(gemini, monkeypatch):
    monkeypatch.setattr(settings, 'gemini_chat_model', 'gemini-3.5-flash-lite')
    gemini_provider.complete([{'role':'user','content':'Trả JSON ngắn.'}], max_output_tokens=128)
    assert gemini[1][0][1]['generationConfig']['maxOutputTokens'] == 128
    count = len(gemini[1])
    with pytest.raises(AIProviderError, match='prefill'):
        gemini_provider.complete([{'role':'user','content':'question'}, {'role':'assistant','content':'partial'}])
    with pytest.raises(AIProviderError):
        gemini_provider.complete([{'role':'user','content':'question'}], max_output_tokens=True)
    assert len(gemini[1]) == count


def test_sdk_embedding_document_and_query_have_distinct_task_types_and_normalized_768_vectors(gemini):
    reply, calls, _ = gemini
    reply['body'] = {'embeddings':[{'values':[2.0]*768}]}
    doc = embed_texts(['Khái niệm cơ sở dữ liệu'])
    query = embed_texts(['Cơ sở dữ liệu là gì?'], task_type='RETRIEVAL_QUERY')
    assert len(doc[0]) == len(query[0]) == 768
    assert math.isclose(sum(v*v for v in doc[0]), 1, abs_tol=1e-12)
    for (path, body), task in zip(calls, ['RETRIEVAL_DOCUMENT','RETRIEVAL_QUERY']):
        assert 'gemini-embedding-001:batchEmbedContents' in path
        assert body['requests'][0]['taskType'] == task
        assert body['requests'][0]['outputDimensionality'] == 768
        assert 'autoTruncate' not in body['requests'][0]


def test_sdk_embedding_batches_preserve_input_order(gemini, monkeypatch):
    reply, calls, _ = gemini
    monkeypatch.setattr(settings, 'ai_embedding_batch_size', 1)
    reply['body'] = {'embeddings':[{'values':[1.0]*768}]}
    assert len(ai_provider.create_embeddings(['first', 'second'])) == 2
    assert [body['requests'][0]['content']['parts'][0]['text'] for _, body in calls] == ['first','second']


@pytest.mark.parametrize('status', [400,401,403,404,429,500,503])
def test_sdk_errors_are_sanitized_and_never_retried_or_fallback_to_openai(gemini, status):
    reply, calls, _ = gemini
    reply.update(status=status, body={'error':{'code':status,'message':'private-provider-detail-unit-test-only-key','status':'RESOURCE_EXHAUSTED'}})
    with pytest.raises(AIProviderError) as raised:
        ai_provider.complete_chat([{'role':'user','content':'test'}])
    expected_status = 429 if status == 429 else 502 if status in (400,401,403,404) else 503
    expected_kind = ('upstream_rate_limit' if status == 429 else
                     'upstream_request' if status in (400,404) else
                     'upstream_access' if status in (401,403) else 'upstream_unavailable')
    assert raised.value.status_code == expected_status
    assert raised.value.upstream_status == status
    assert raised.value.kind == expected_kind
    assert 'private-provider' not in str(raised.value) and 'unit-test-only-key' not in str(raised.value)
    assert len(calls) == 1


@pytest.mark.parametrize(('exception','expected_status','expected_kind'), [
    (httpx.ReadTimeout('test timeout'),504,'timeout'),
    (httpx.ConnectError('test network failure'),503,'network'),
])
def test_sdk_timeout_and_network_errors_are_classified_without_retry(gemini,exception,expected_status,expected_kind):
    reply,calls,_=gemini
    reply['exception']=exception
    with pytest.raises(AIProviderError) as raised:
        ai_provider.complete_chat([{'role':'user','content':'test'}])
    assert raised.value.status_code==expected_status
    assert raised.value.kind==expected_kind
    assert raised.value.upstream_status is None
    assert len(calls)==1


def test_invalid_key_400_is_classified_without_logging_raw_provider_details(gemini, caplog):
    reply, calls, _ = gemini
    reply.update(status=400, body={"error": {"code": 400, "message": "API key expired. private-provider-detail",
                                            "details": [{"reason": "API_KEY_INVALID", "metadata": {"key": "unit-test-only-key"}}]}})
    with pytest.raises(AIProviderError) as raised:
        gemini_provider.complete([{"role": "user", "content": "test"}])
    assert raised.value.kind == "upstream_access"
    assert raised.value.upstream_status == 400
    assert "hết hạn" in str(raised.value)
    assert len(calls) == 1
    assert "kind=upstream_access" in caplog.text
    for sensitive in ("private-provider-detail", "unit-test-only-key"):
        assert sensitive not in caplog.text
        assert sensitive not in str(raised.value)


def test_check_gemini_requires_opt_in_and_reads_only_one_model_page(monkeypatch):
    from contextlib import nullcontext
    from scripts import check_gemini

    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "ai_enabled", True)
    monkeypatch.setattr(settings, "gemini_api_key", "never-print-this-key")
    calls = []

    def list_models(*, config):
        calls.append("list")
        assert config == {"page_size": 100}
        return SimpleNamespace(page=[SimpleNamespace(name=f"models/{settings.gemini_chat_model}")])

    monkeypatch.setattr(gemini_provider, "client", lambda: nullcontext(SimpleNamespace(models=SimpleNamespace(list=list_models))))
    monkeypatch.setattr(gemini_provider, "complete", lambda *_, **__: calls.append("generate") or '{"ok":true}')
    monkeypatch.setattr(gemini_provider, "embeddings", lambda *_, **__: calls.append("embed") or [[1.0] * 768])
    assert check_gemini.run()["live_calls_attempted"] == 0
    assert "blocked" in check_gemini.run(allow_live=True)
    assert not calls
    report = check_gemini.run(allow_live=True, confirm_free_tier=True)
    assert calls == ["list", "generate", "embed"]
    assert report["live_calls_attempted"] == 3
    assert report["checks"]["list_models"]["chat_listed_on_first_page"]
    assert report["checks"]["embedding"]["dimension"] == 768
    assert "never-print-this-key" not in json.dumps(report)


@pytest.mark.parametrize('body', [
    {'candidates': []},
    {'candidates':[{'finishReason':'MAX_TOKENS','content':{'parts':[{'text':'{"answer":"partial"}'}]}}]},
    {'candidates':[{'finishReason':'SAFETY'}]},
    {'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':'secret thought','thought':True}]}}]},
])
def test_sdk_rejects_incomplete_blocked_or_thought_only_output(gemini, body):
    gemini[0]['body'] = body
    with pytest.raises(AIProviderError):
        ai_provider.complete_chat([{'role':'user','content':'test'}])


@pytest.mark.parametrize('body', [
    {'embeddings':[]}, {'embeddings':[{'values':[1.0]*3}]},
    {'embeddings':[{'values':[0.0]*768}]},
    {'embeddings':[{'values':[1.0]*768, 'statistics':{'truncated':True}}]},
])
def test_sdk_rejects_invalid_embeddings(gemini, body):
    gemini[0]['body'] = body
    with pytest.raises(AIProviderError):
        ai_provider.create_embeddings(['text'])


def test_disabled_or_missing_key_never_constructs_client(monkeypatch):
    monkeypatch.setattr(settings, 'ai_provider', 'gemini')
    monkeypatch.setattr(gemini_provider.genai, 'Client', lambda **_: pytest.fail('No client allowed'))
    for enabled, key in [(False,'key'),(True,None)]:
        monkeypatch.setattr(settings, 'ai_enabled', enabled)
        monkeypatch.setattr(settings, 'gemini_api_key', key)
        with pytest.raises(AIProviderError):
            ai_provider.create_embeddings(['document'])
        with pytest.raises(AIProviderError):
            ai_provider.complete_chat([{'role':'user','content':'test'}])


def test_status_uses_selected_provider_without_exposing_key(gemini):
    app = create_app()
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=uuid4())
    with TestClient(app) as client:
        response = client.get('/chat/status')
    assert response.status_code == 200
    assert response.json()['configured'] and response.json()['chat_model'] == 'gemini-2.5-flash'
    assert response.json()['embedding_dimensions'] == 768
    assert 'unit-test-only-key' not in response.text
    assert gemini[1] == []


def test_vector_768_float32_roundtrip_and_cosine_query_owner_filter(gemini):
    values = [1 / math.sqrt(768)]*768
    restored = Vector.from_binary(Vector(values).to_binary()).to_list()
    assert len(restored) == 768 and all(math.isfinite(v) for v in restored)
    query = retrieval_statement(user_id=uuid4(), scope=RetrievalScope('document',uuid4()), query_embedding=restored)
    sql = str(query.compile(dialect=postgresql.dialect()))
    assert '<=>' in sql and 'document_chunks.user_id' in sql and 'documents.user_id' in sql


def test_embedding_identity_blocks_same_dimension_different_model_and_unknown_vectors(gemini, monkeypatch, tmp_path):
    monkeypatch.setattr(settings, 'storage_dir', tmp_path)
    owner, doc = uuid4(), uuid4()
    chunk = SimpleNamespace(id=uuid4(), text='Nội dung PDF', embedding=[1/math.sqrt(768)]*768)
    with pytest.raises(HTTPException) as error:
        embedding_identity.verify(owner, doc, [chunk])
    assert error.value.status_code == 409
    embedding_identity.record(owner, doc, [chunk])
    chunk.embedding = Vector.from_binary(Vector(chunk.embedding).to_binary()).to_list()
    embedding_identity.verify(owner, doc, [chunk])
    monkeypatch.setattr(settings, 'gemini_embed_model', 'different-model')
    with pytest.raises(HTTPException):
        embedding_identity.verify(owner, doc, [chunk])
    monkeypatch.setattr(settings, 'gemini_embed_model', 'gemini-embedding-001')
    chunk.text += ' modified'
    with pytest.raises(HTTPException):
        embedding_identity.verify(owner, doc, [chunk])
    assert 'unit-test-only-key' not in next(tmp_path.rglob('*.json')).read_text()


def test_indexing_rejects_unknown_vectors_before_generating_missing(gemini, monkeypatch, tmp_path):
    monkeypatch.setattr(settings,'storage_dir',tmp_path)
    doc = SimpleNamespace(id=uuid4(), status='ready')
    chunks = [SimpleNamespace(id=uuid4(),text='Existing',embedding=[1.0]*768),
              SimpleNamespace(id=uuid4(),text='Missing',embedding=None)]
    db = SimpleNamespace(scalars=lambda _:SimpleNamespace(all=lambda:chunks), commit=lambda:pytest.fail('No write'))
    monkeypatch.setattr(rag_chat,'owned_document',lambda *_,**__:doc)
    with pytest.raises(HTTPException) as error:
        rag_chat.index_document(db,user=SimpleNamespace(id=uuid4()),document_id=doc.id)
    assert error.value.status_code == 409 and gemini[1] == [] and chunks[1].embedding is None


def test_mock_provider_is_offline_deterministic_and_does_not_invent_citations(monkeypatch):
    monkeypatch.setattr(settings,'ai_provider','mock')
    monkeypatch.setattr(settings,'ai_enabled',True)
    assert ai_provider.create_embeddings(['test']) == ai_provider.create_embeddings(['test'])
    assert json.loads(ai_provider.complete_chat([{'role':'user','content':'test'}]))['citations'] == []
