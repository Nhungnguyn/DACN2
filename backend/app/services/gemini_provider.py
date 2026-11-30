"""Gemini Developer API only. No client/network at import; no automatic retries."""
import math
from contextlib import contextmanager

import httpx
from google import genai
from google.genai import errors, types

from app.core.config import settings
from app.services.ai_provider import AIProviderError, require_ai_enabled


@contextmanager
def client():
    require_ai_enabled()
    if not settings.gemini_api_key or not settings.gemini_api_key.strip():
        raise AIProviderError('Chưa cấu hình GEMINI_API_KEY trên backend.')
    try:
        # Explicit API key and vertexai=False prevent ambient cloud credentials
        # from selecting Vertex AI or a different key. No fallback to OpenAI.
        with genai.Client(api_key=settings.gemini_api_key, vertexai=False,
            http_options=types.HttpOptions(timeout=settings.ai_timeout_seconds * 1000,
                retry_options=types.HttpRetryOptions(attempts=1))) as instance:
            yield instance
    except errors.APIError as error:
        code = error.code
        status = 429 if code == 429 else 503
        message = ('Gemini đã vượt quota hoặc giới hạn Free Tier; thử lại sau, không tự đổi sang dịch vụ trả phí.'
                   if code == 429 else 'Gemini từ chối yêu cầu hoặc tạm không khả dụng; kiểm tra key, model và quyền trên backend.')
        raise AIProviderError(message, status_code=status) from None
    except (httpx.TimeoutException, TimeoutError):
        raise AIProviderError('Gemini phản hồi quá thời gian chờ.', status_code=504) from None
    except (httpx.HTTPError, OSError, ValueError):
        raise AIProviderError('Không thể kết nối hoặc cấu hình Gemini không hợp lệ.') from None


def complete(messages, *, max_output_tokens: int = 8192):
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
    with client() as instance:
        response = instance.models.generate_content(model=settings.gemini_chat_model, contents=contents,
            config=types.GenerateContentConfig(system_instruction='\n'.join(system) or None,
                response_mime_type='application/json', max_output_tokens=max_output_tokens))
    # Do not persist truncated/blocked output, even if a partial JSON looks valid.
    candidates = response.candidates or []
    if not candidates or candidates[0].finish_reason != types.FinishReason.STOP:
        raise AIProviderError('Gemini chưa hoàn tất hoặc đã chặn nội dung; không lưu kết quả một phần.')
    content = candidates[0].content
    text = ''.join(part.text for part in (content.parts if content and content.parts else []) if part.text and not part.thought)
    if not text.strip() or len(text) > 100000:
        raise AIProviderError('Gemini trả về nội dung không hợp lệ.')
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
