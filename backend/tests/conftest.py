"""Tests select providers explicitly and never inherit live AI credentials."""
import httpx
import pytest

from app.core.config import settings
from app.services import ai_provider


@pytest.fixture(autouse=True)
def isolated_ai_provider(monkeypatch):
    monkeypatch.setattr(settings, 'ai_provider', 'openai')
    monkeypatch.setattr(settings, 'gemini_api_key', None)
    def forbidden(*_, **__):
        pytest.fail('Real AI network is forbidden in tests; supply a mock transport.')
    monkeypatch.setattr(ai_provider, 'urlopen', forbidden)
    monkeypatch.setattr(httpx.HTTPTransport, 'handle_request', forbidden)
