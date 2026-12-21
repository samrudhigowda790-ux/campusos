from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_env: str = "development"
    app_name: str = "Campus OS API"
    cors_origins: str = "http://localhost:3000"

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""

    gemini_api_key: str = ""
    gemini_chat_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "gemini-embedding-001"

    groq_api_key: str = ""
    groq_chat_model: str = "openai/gpt-oss-20b"
    embedding_model: str = "BAAI/bge-base-en-v1.5"

    max_upload_size_mb: int = 15
    rate_limit_per_minute: int = 60

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_supabase_configured(self) -> bool:
        return bool(
            self.supabase_url
            and self.supabase_service_role_key
            and "your-project-id" not in self.supabase_url
        )

    @property
    def is_gemini_configured(self) -> bool:
        return bool(self.gemini_api_key and "your-gemini-api-key" not in self.gemini_api_key)

    @property
    def is_groq_configured(self) -> bool:
        return bool(self.groq_api_key and "your-groq-api-key" not in self.groq_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
