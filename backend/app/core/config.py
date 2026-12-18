"""Cấu hình ứng dụng đọc biến môi trường; không khởi tạo kết nối lúc import."""

from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

APP_TITLE = "Tu Hoc AI API"
APP_VERSION = "0.1.0"
SERVICE_NAME = "study-assistant-api"
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str | None = None
    jwt_secret_key: str | None = None
    jwt_access_token_minutes: int = 15
    jwt_refresh_token_days: int = 30
    storage_dir: Path = BACKEND_DIR / "storage"
    pdf_max_bytes: int = Field(default=20 * 1024 * 1024, ge=1024, le=20 * 1024 * 1024)
    pdf_max_pages: int = Field(default=100, ge=1, le=100)
    pdf_processing_timeout_seconds: int = Field(default=30, ge=5, le=120)
    ai_enabled: bool = False
    ai_provider: Literal['openai', 'gemini', 'mock'] = 'openai'
    gemini_api_key: str | None = Field(default=None, repr=False)
    gemini_chat_model: str = 'gemini-3.5-flash-lite'
    gemini_embed_model: str = 'gemini-embedding-001'
    gemini_embed_dimension: int = Field(default=768, ge=128, le=3072)
    flashcards_enabled: bool = False
    study_plans_enabled: bool = False
    study_goals_enabled: bool = False
    study_gemini_enabled: bool = False
    flashcards_ai_enabled: bool = False
    ai_api_key: str | None = None
    ai_api_base_url: str = "https://api.openai.com/v1"
    ai_embedding_model: str = "text-embedding-3-small"
    ai_embedding_dimensions: int = Field(default=1536, ge=1, le=8192)
    ai_embedding_batch_size: int = Field(default=32, ge=1, le=128)
    ai_chat_model: str = "gpt-4o-mini"
    ai_chat_api: str = "responses"
    ai_timeout_seconds: int = Field(default=45, ge=5, le=120)
    rag_top_k: int = Field(default=6, ge=1, le=12)
    rag_max_cosine_distance: float = Field(default=0.7, ge=0, le=2)
    rag_context_max_chars: int = Field(default=12000, ge=1000, le=30000)

    @property
    def embedding_model(self) -> str:
        return self.gemini_embed_model if self.ai_provider == 'gemini' else ('mock-sha256-v1' if self.ai_provider == 'mock' else self.ai_embedding_model)

    @property
    def embedding_dimensions(self) -> int:
        return self.gemini_embed_dimension if self.ai_provider == 'gemini' else self.ai_embedding_dimensions

    @property
    def chat_model(self) -> str:
        return self.gemini_chat_model if self.ai_provider == 'gemini' else ('mock' if self.ai_provider == 'mock' else self.ai_chat_model)

    @property
    def chat_api(self) -> str:
        return self.ai_chat_api if self.ai_provider == 'openai' else self.ai_provider

    @property
    def ai_configured(self) -> bool:
        key = self.gemini_api_key if self.ai_provider == 'gemini' else self.ai_api_key
        return self.ai_provider == 'mock' or bool(key and key.strip())

    cors_origins: list[str] = [
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:8083",
        "http://127.0.0.1:8083",
        "http://localhost:19006",
        "http://127.0.0.1:19006",
    ]


settings = Settings()
