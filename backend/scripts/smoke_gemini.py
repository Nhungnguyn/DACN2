"""Two-call live smoke test, gated explicitly. No PDF, database or file writes.

Default is configuration inspection only and never creates an SDK client.
"""
import argparse
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings
from app.services import gemini_provider
from app.services.ai_provider import AIProviderError


def run(*, allow_live=False, confirm_free_tier=False, chat_model='gemini-3.5-flash-lite'):
    report = {
        'mode': 'configuration-only',
        'provider': settings.ai_provider,
        'key_configured': bool(settings.gemini_api_key and settings.gemini_api_key.strip()),
        'ai_enabled': settings.ai_enabled,
        'configured_chat_model': settings.gemini_chat_model,
        'candidate_chat_model': chat_model,
        'embedding_model': settings.gemini_embed_model,
        'dimension': settings.gemini_embed_dimension,
        'live_calls_attempted': 0,
        'chat': 'NOT TESTED', 'embedding': 'NOT TESTED',
        'project_model_access': 'NOT TESTED', 'free_tier': 'NOT CONFIRMED',
    }
    if not allow_live:
        return report
    if not confirm_free_tier:
        report['blocked'] = 'Cần chủ dự án xác nhận Free Tier và quyền model trên đúng project trước khi gọi thật.'
        return report
    if (not report['key_configured'] or not settings.ai_enabled or settings.ai_provider != 'gemini'
        or settings.gemini_embed_model != 'gemini-embedding-001' or settings.gemini_embed_dimension != 768
        or chat_model != 'gemini-3.5-flash-lite'):
        report['blocked'] = 'Cấu hình smoke test chưa đúng: cần Gemini, key, AI_ENABLED=true, chat 3.5-flash-lite và embedding-001/768.'
        return report
    report['mode'] = 'live-smoke'
    report['free_tier'] = 'CONFIRMED BY USER; not verified by API'
    previous = settings.gemini_chat_model
    settings.gemini_chat_model = chat_model
    try:
        report['live_calls_attempted'] += 1
        raw = gemini_provider.complete([{'role':'user','content':'Chỉ trả JSON {"ok":true}.'}], max_output_tokens=128)
        parsed = json.loads(raw)
        if not isinstance(parsed, dict) or set(parsed) != {'ok'} or parsed['ok'] is not True:
            raise AIProviderError('Gemini trả JSON không đúng nội dung smoke test.')
        report['chat'] = 'PASS'
        report['project_model_access'] = 'PASS: generateContent accepted'
        report['chat_model_used'] = chat_model
        report['live_calls_attempted'] += 1
        vectors = gemini_provider.embeddings(['StudyAI: kiểm tra kết nối embedding.'], task_type='RETRIEVAL_DOCUMENT')
        if len(vectors) != 1 or len(vectors[0]) != 768 or not math.isclose(sum(v*v for v in vectors[0]), 1, abs_tol=1e-5):
            raise AIProviderError('Embedding smoke test không đúng dimension/norm.')
        report['embedding'] = 'PASS'
    except AIProviderError as error:
        report['error'] = str(error)  # Adapter messages are sanitized, not provider bodies.
        report['http_status'] = error.status_code
        report['chat' if report['chat'] != 'PASS' else 'embedding'] = 'FAIL'
    except Exception as error:
        # Never echo raw SDK responses, request headers, credentials or vectors.
        report['error_type'] = type(error).__name__
        report['chat' if report['chat'] != 'PASS' else 'embedding'] = 'FAIL'
    finally:
        settings.gemini_chat_model = previous
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--allow-live', action='store_true')
    parser.add_argument('--confirm-free-tier', action='store_true', help='Only after the owner confirms Free Tier and model access on the key project.')
    args = parser.parse_args()
    report = run(allow_live=args.allow_live, confirm_free_tier=args.confirm_free_tier)
    print(json.dumps(report, ensure_ascii=True, indent=2))
    return 2 if 'blocked' in report or report['chat'] == 'FAIL' or report['embedding'] == 'FAIL' else 0


if __name__ == '__main__':
    raise SystemExit(main())
