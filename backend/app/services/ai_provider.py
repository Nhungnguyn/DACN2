import json
import math
from http.client import HTTPException as HTTPTransportError
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from app.core.config import settings


class _RejectRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        # Never forward API credentials to a redirect destination.
        return None


urlopen = build_opener(_RejectRedirect()).open


class AIProviderError(RuntimeError):
    def __init__(self, message: str, *, status_code: int = 503, kind: str = 'provider', upstream_status: int | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.kind = kind
        self.upstream_status = upstream_status


def require_ai_enabled() -> None:
    if not settings.ai_enabled:
        raise AIProviderError("AI đang tắt. Chỉ bật AI_ENABLED sau khi chủ dự án đồng ý mô hình và chi phí.", kind='disabled')


def _post_json(path: str, payload: dict) -> dict:
    require_ai_enabled()
    api_key = settings.ai_api_key
    if not api_key or not api_key.strip():
        raise AIProviderError("Dịch vụ AI chưa được cấu hình API key.")

    parsed_base = urlsplit(settings.ai_api_base_url)
    is_local_http = (
        parsed_base.scheme == "http"
        and parsed_base.hostname in {"localhost", "127.0.0.1", "::1"}
    )
    if parsed_base.scheme != "https" and not is_local_http:
        raise AIProviderError("Địa chỉ dịch vụ AI không an toàn.")
    if not parsed_base.netloc or parsed_base.username or parsed_base.password:
        raise AIProviderError("Địa chỉ dịch vụ AI không hợp lệ.")
    base_url = settings.ai_api_base_url.rstrip("/")

    request = Request(
        f"{base_url}/{path.lstrip('/')}",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=settings.ai_timeout_seconds) as response:
            raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise AIProviderError("Phản hồi dịch vụ AI vượt giới hạn.")
            result = json.loads(raw)
    except HTTPError as error:
        error.close()
        if error.code == 429:
            raise AIProviderError(
                "Dịch vụ AI đang giới hạn yêu cầu. Vui lòng thử lại sau.",
                status_code=429,
            ) from None
        if error.code in (401, 403):
            raise AIProviderError("Cấu hình xác thực dịch vụ AI chưa hợp lệ.") from None
        if error.code >= 500:
            raise AIProviderError(
                "Dịch vụ AI tạm thời không khả dụng.", status_code=503
            ) from None
        raise AIProviderError("Dịch vụ AI từ chối yêu cầu.") from None
    except TimeoutError:
        raise AIProviderError(
            "Dịch vụ AI phản hồi quá thời gian chờ.", status_code=504
        ) from None
    except (URLError, OSError, HTTPTransportError):
        raise AIProviderError(
            "Không thể kết nối dịch vụ AI.", status_code=503
        ) from None
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise AIProviderError("Dịch vụ AI trả về phản hồi không hợp lệ.") from None

    if not isinstance(result, dict):
        raise AIProviderError("Dịch vụ AI trả về phản hồi không hợp lệ.")
    return result


def create_embeddings(texts: list[str], *, task_type: str = 'RETRIEVAL_DOCUMENT') -> list[list[float]]:
    if not texts:
        return []
    if any(not text.strip() for text in texts):
        raise ValueError("Embedding input must not contain blank text.")
    if settings.ai_provider == 'gemini':
        from app.services.gemini_provider import embeddings
        return embeddings(texts, task_type=task_type)
    if settings.ai_provider == 'mock':
        require_ai_enabled()
        import hashlib
        vectors = []
        for text in texts:
            digest = hashlib.sha256(text.encode('utf-8')).digest()
            values = [(digest[i % 32] - 127.5) / 127.5 for i in range(settings.embedding_dimensions)]
            norm = math.sqrt(sum(x*x for x in values))
            vectors.append([x/norm for x in values])
        return vectors

    vectors: list[list[float]] = []
    batch_size = settings.ai_embedding_batch_size
    for offset in range(0, len(texts), batch_size):
        batch = texts[offset : offset + batch_size]
        result = _post_json(
            "/embeddings",
            {
                "model": settings.ai_embedding_model,
                "input": batch,
                "dimensions": settings.ai_embedding_dimensions,
            },
        )
        data = result.get("data")
        if not isinstance(data, list) or len(data) != len(batch):
            raise AIProviderError("Dịch vụ embedding trả về số vector không hợp lệ.")
        ordered: list[list[float] | None] = [None] * len(batch)
        for item in data:
            if not isinstance(item, dict):
                raise AIProviderError("Dịch vụ embedding trả về vector không hợp lệ.")
            index = item.get("index")
            values = item.get("embedding")
            if (
                not isinstance(index, int)
                or isinstance(index, bool)
                or not 0 <= index < len(batch)
                or ordered[index] is not None
                or not isinstance(values, list)
                or len(values) != settings.ai_embedding_dimensions
                or any(
                    isinstance(value, bool)
                    or not isinstance(value, (int, float))
                    or not math.isfinite(value)
                    for value in values
                )
            ):
                raise AIProviderError("Dịch vụ embedding trả về vector không hợp lệ.")
            ordered[index] = [float(value) for value in values]
            if not any(ordered[index]):
                raise AIProviderError("Dịch vụ embedding trả về vector rỗng có độ dài bằng không.")
        if any(vector is None for vector in ordered):
            raise AIProviderError("Dịch vụ embedding thiếu vector trong phản hồi.")
        vectors.extend(vector for vector in ordered if vector is not None)
    return vectors


def complete_chat(messages: list[dict[str, str]]) -> str:
    if settings.ai_provider == 'gemini':
        from app.services.gemini_provider import complete
        return complete(messages)
    if settings.ai_provider == 'mock':
        require_ai_enabled()
        return json.dumps({'answer': 'Mock provider: chưa có câu trả lời AI thật.', 'citations': []}, ensure_ascii=False)
    if settings.ai_chat_api == "responses":
        result = _post_json(
            "/responses",
            {
                "model": settings.ai_chat_model,
                "input": messages,
                "store": False,
                **({"reasoning": {"effort": "none"}} if settings.ai_chat_model.startswith(("gpt-5", "gpt-6", "o3", "o4")) else {}),
                "max_output_tokens": 1200,
                "text": {"format": {"type": "json_object"}},
            },
        )
        if result.get("status") != "completed":
            raise AIProviderError("Dịch vụ AI chưa hoàn tất câu trả lời.")
        output = result.get("output")
        if not isinstance(output, list):
            raise AIProviderError("Dịch vụ AI không trả về câu trả lời.")
        parts = []
        for item in output:
            if not isinstance(item, dict) or item.get("type") != "message":
                continue
            content_parts = item.get("content")
            if not isinstance(content_parts, list):
                raise AIProviderError("Dịch vụ AI trả về câu trả lời không hợp lệ.")
            for part in content_parts:
                if isinstance(part, dict) and part.get("type") == "output_text" and isinstance(part.get("text"), str):
                    parts.append(part["text"])
        content = "".join(parts)
        if not content.strip():
            raise AIProviderError("Dịch vụ AI trả về câu trả lời không hợp lệ.")
        return content
    if settings.ai_chat_api != "chat_completions":
        raise AIProviderError("AI_CHAT_API chưa hợp lệ.")
    result = _post_json(
        "/chat/completions",
        {
            "model": settings.ai_chat_model,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": 900,
            "response_format": {"type": "json_object"},
        },
    )
    choices = result.get("choices")
    if not isinstance(choices, list) or not choices:
        raise AIProviderError("Dịch vụ AI không trả về câu trả lời.")
    message = choices[0].get("message") if isinstance(choices[0], dict) else None
    content = message.get("content") if isinstance(message, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise AIProviderError("Dịch vụ AI trả về câu trả lời không hợp lệ.")
    return content
