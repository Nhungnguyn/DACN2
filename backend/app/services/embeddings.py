from app.core.config import settings
from app.services.ai_provider import AIProviderError, create_embeddings


def embed_texts(texts: list[str], *, task_type: str = 'RETRIEVAL_DOCUMENT') -> list[list[float]]:
    if not texts:
        return []
    vectors = create_embeddings(texts, task_type=task_type)
    if any(len(vector) != settings.embedding_dimensions for vector in vectors):
        raise AIProviderError("Kích thước embedding không khớp cấu hình.")
    return vectors
