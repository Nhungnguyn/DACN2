"""Gemini Developer API only. No client/network at import; no automatic retries."""
import json
import logging
import math
from contextlib import contextmanager

import httpx
from google import genai
from google.genai import errors, types

from app.core.config import settings
from app.services.ai_provider import AIProviderError, require_ai_enabled


logger = logging.getLogger(__name__)


def http_error(status: int, detail: str = '') -> AIProviderError:
    if status == 400:
        detail = detail.casefold()
        if any(marker in detail for marker in ('api_key_invalid', 'api key not valid', 'api key expired')):
            return AIProviderError('Khóa API Gemini không hợp lệ hoặc đã hết hạn. Hãy kiểm tra cấu hình của dự án.',
                                   status_code=502, kind='upstream_access', upstream_status=status)
        if 'too many states for serving' in detail:
            return AIProviderError('Gemini từ chối cấu trúc phản hồi vì quá phức tạp.',
                                   status_code=502, kind='upstream_request', upstream_status=status)
    if status == 429:
        return AIProviderError('Gemini đang giới hạn lượt gọi hoặc quota của dự án. Hãy kiểm tra hạn mức.',
                               status_code=429, kind='upstream_rate_limit', upstream_status=status)
    if status == 404:
        return AIProviderError('Không tìm thấy model Gemini đã cấu hình. Hãy kiểm tra model và quyền truy cập của dự án.',
                               status_code=502, kind='upstream_request', upstream_status=status)
    if status == 400:
        return AIProviderError('Gemini từ chối cấu hình yêu cầu. Hãy kiểm tra cấu hình ở backend.',
                               status_code=502, kind='upstream_request', upstream_status=status)
    if status in (401, 403):
        return AIProviderError('Gemini từ chối quyền truy cập. Hãy liên hệ người quản lý để kiểm tra quyền của dự án.',
                               status_code=502, kind='upstream_access', upstream_status=status)
    if 500 <= status <= 599:
        return AIProviderError('Dịch vụ Gemini tạm thời không khả dụng.',
                               status_code=503, kind='upstream_unavailable', upstream_status=status)
    return AIProviderError('Gemini từ chối yêu cầu.', status_code=502, kind='upstream_http', upstream_status=status)


@contextmanager
def client():
    require_ai_enabled()
    if not settings.gemini_api_key or not settings.gemini_api_key.strip():
        raise AIProviderError('Chưa cấu hình dịch vụ Gemini.', kind='configuration')
    try:
        # Explicit API key and vertexai=False prevent ambient cloud credentials
        # from selecting Vertex AI or a different key. No fallback to OpenAI.
        with genai.Client(api_key=settings.gemini_api_key, vertexai=False,
            http_options=types.HttpOptions(timeout=settings.ai_timeout_seconds * 1000,
                retry_options=types.HttpRetryOptions(attempts=1))) as instance:
            yield instance
    except errors.APIError as error:
        mapped = http_error(error.code, f'{error.message} {error.details}')
        logger.warning('Gemini API error: status=%s kind=%s', error.code, mapped.kind)
        raise mapped from None
    except httpx.HTTPStatusError as error:
        logger.warning('Gemini HTTP error: status=%s', error.response.status_code)
        raise http_error(error.response.status_code) from None
    except (httpx.TimeoutException, TimeoutError):
        logger.warning('Gemini timeout: timeout_seconds=%s', settings.ai_timeout_seconds)
        raise AIProviderError('Gemini phản hồi quá thời gian chờ.', status_code=504, kind='timeout') from None
    except (json.JSONDecodeError, UnicodeDecodeError):
        logger.warning('Gemini returned an undecodable response')
        raise AIProviderError('Gemini trả về phản hồi không đọc được.', kind='provider_response') from None
    except (httpx.HTTPError, OSError):
        logger.warning('Gemini network error')
        raise AIProviderError('Không thể kết nối với Gemini.', kind='network') from None
    except ValueError:
        logger.warning('Gemini SDK validation error')
        raise AIProviderError('Cấu hình hoặc phản hồi Gemini không hợp lệ.', kind='sdk_validation') from None


def complete(messages, *, max_output_tokens: int = 8192, record_usage=None, response_schema=None):
    if isinstance(max_output_tokens, bool) or not isinstance(max_output_tokens, int) or not 1 <= max_output_tokens <= 8192:
        raise AIProviderError('Giới hạn đầu ra Gemini không hợp lệ.')
    system = []
    contents = []
    for message in messages:
        role, text = message.get('role'), message.get('content')
        if role not in {'system', 'user', 'assistant'} or not isinstance(text, str):
            raise AIProviderError('Tin nhắn AI không hợp lệ.')
        if role == 'system':
            system.append(text)
        else:
            contents.append(types.Content(role='model' if role == 'assistant' else 'user', parts=[types.Part(text=text)]))
    if not contents:
        raise AIProviderError('Chưa có nội dung cho Gemini.')
    if contents[-1].role != 'user':
        raise AIProviderError('Yêu cầu Gemini phải kết thúc bằng tin nhắn người dùng, không dùng model prefill.')
    schema_options = {"response_json_schema": response_schema} if response_schema is not None else {}
    with client() as instance:
        response = instance.models.generate_content(model=settings.gemini_chat_model, contents=contents,
            config=types.GenerateContentConfig(system_instruction='\n'.join(system) or None,
                response_mime_type='application/json', max_output_tokens=max_output_tokens, **schema_options))
    # Do not persist truncated/blocked output, even if a partial JSON looks valid.
    candidates = response.candidates or []
    if record_usage is not None:
        metadata = response.usage_metadata
        finish = candidates[0].finish_reason if candidates else None
        record_usage({"prompt_tokens": metadata.prompt_token_count if metadata else None,
                      "answer_tokens": metadata.candidates_token_count if metadata else None,
                      "thinking_tokens": metadata.thoughts_token_count if metadata else None,
                      "total_tokens": metadata.total_token_count if metadata else None,
                      "finish_reason": getattr(finish, "value", None)})
    if candidates and candidates[0].finish_reason == types.FinishReason.MAX_TOKENS:
        raise AIProviderError('Gemini chạm giới hạn đầu ra và dừng giữa chừng.', kind='output_limit')
    if not candidates or candidates[0].finish_reason != types.FinishReason.STOP:
        raise AIProviderError('Gemini chưa hoàn tất hoặc đã chặn nội dung; không lưu kết quả một phần.', kind='provider_response')
    content = candidates[0].content
    text = ''.join(part.text for part in (content.parts if content and content.parts else []) if part.text and not part.thought)
    if not text.strip() or len(text) > 100000:
        raise AIProviderError('Gemini trả về nội dung không hợp lệ.', kind='provider_response')
    return text


def embeddings(texts, *, task_type):
    if task_type not in {'RETRIEVAL_DOCUMENT', 'RETRIEVAL_QUERY'}:
        raise ValueError('Unsupported embedding task type.')
    vectors = []
    with client() as instance:
        for offset in range(0, len(texts), settings.ai_embedding_batch_size):
            batch = texts[offset:offset + settings.ai_embedding_batch_size]
            response = instance.models.embed_content(model=settings.gemini_embed_model, contents=batch,
                config=types.EmbedContentConfig(task_type=task_type,
                    output_dimensionality=settings.gemini_embed_dimension))
            items = response.embeddings
            if not items or len(items) != len(batch):
                raise AIProviderError('Gemini trả về sai số lượng embedding.')
            for item in items:
                if item.statistics and item.statistics.truncated:
                    raise AIProviderError('Gemini đã cắt bớt đầu vào embedding; không lưu vector thiếu nội dung.')
                values = item.values
                if not values or len(values) != settings.gemini_embed_dimension or any(
                    isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in values):
                    raise AIProviderError('Gemini trả về embedding sai dimension hoặc không hợp lệ.')
                norm = math.sqrt(sum(v*v for v in values))
                if not norm or not math.isfinite(norm):
                    raise AIProviderError('Gemini trả về embedding có norm không hợp lệ.')
                # gemini-embedding-001 reduced dimensions require L2 normalization.
                vectors.append([float(v/norm) for v in values])
    return vectors
