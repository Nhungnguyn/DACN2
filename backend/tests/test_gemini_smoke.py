import pytest

from app.core.config import settings
from app.services.ai_provider import AIProviderError
from scripts import smoke_gemini as smoke


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setattr(settings, 'ai_provider', 'gemini')
    monkeypatch.setattr(settings, 'gemini_api_key', 'unit-only-secret')
    monkeypatch.setattr(settings, 'ai_enabled', True)
    monkeypatch.setattr(settings, 'gemini_embed_model', 'gemini-embedding-001')
    monkeypatch.setattr(settings, 'gemini_embed_dimension', 768)
    calls = []
    monkeypatch.setattr(smoke.gemini_provider, 'complete', lambda *a, **kw: calls.append(('chat', a, kw)) or '{"ok":true}')
    monkeypatch.setattr(smoke.gemini_provider, 'embeddings', lambda *a, **kw: calls.append(('embedding', a, kw)) or [[1.0]+[0.0]*767])
    return calls


@pytest.mark.parametrize('allow,confirm', [(False,False),(False,True),(True,False)])
def test_no_calls_without_both_explicit_confirmations(configured, allow, confirm):
    report = smoke.run(allow_live=allow, confirm_free_tier=confirm)
    assert report['live_calls_attempted'] == 0 and configured == []
    assert 'unit-only-secret' not in str(report)


def test_smoke_is_exactly_one_short_chat_and_one_embedding_without_database(configured):
    previous = settings.gemini_chat_model
    report = smoke.run(allow_live=True, confirm_free_tier=True)
    assert report['chat'] == report['embedding'] == 'PASS'
    assert report['live_calls_attempted'] == 2
    assert [call[0] for call in configured] == ['chat','embedding']
    assert configured[0][2]['max_output_tokens'] == 128
    assert len(configured[1][1][0]) == 1
    assert settings.gemini_chat_model == previous


def test_quota_stops_after_first_call_without_retry_or_embedding(configured, monkeypatch):
    def quota(*_, **__):
        configured.append('failed-chat')
        raise AIProviderError('Quota',status_code=429)
    monkeypatch.setattr(smoke.gemini_provider,'complete',quota)
    report = smoke.run(allow_live=True, confirm_free_tier=True)
    assert report['chat'] == 'FAIL' and report['embedding'] == 'NOT TESTED'
    assert report['live_calls_attempted'] == 1 and configured == ['failed-chat']


def test_embedding_failure_never_retries_or_leaks_sdk_error(configured, monkeypatch):
    def fail(*_, **__):
        raise RuntimeError('unit-only-secret')
    monkeypatch.setattr(smoke.gemini_provider,'embeddings',fail)
    report = smoke.run(allow_live=True, confirm_free_tier=True)
    assert report['chat'] == 'PASS' and report['embedding'] == 'FAIL'
    assert report['live_calls_attempted'] == 2 and 'unit-only-secret' not in str(report)


def test_missing_key_or_disabled_ai_prevents_calls(configured, monkeypatch):
    monkeypatch.setattr(settings,'ai_enabled',False)
    assert smoke.run(allow_live=True,confirm_free_tier=True)['live_calls_attempted'] == 0
    monkeypatch.setattr(settings,'ai_enabled',True)
    monkeypatch.setattr(settings,'gemini_api_key',None)
    assert smoke.run(allow_live=True,confirm_free_tier=True)['live_calls_attempted'] == 0
    assert configured == []
