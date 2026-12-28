from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env files."""

    app_name: str = "RESCUEMESH API"
    app_version: str = "0.1.0"
    database_url: str = "postgresql+psycopg://localhost:5432/rescuemesh"
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )
    llm_enabled: bool = False
    llm_api_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai"
    llm_api_key: str = ""
    llm_model: str = "gemini-3.5-flash-lite"
    llm_timeout_seconds: float = 10.0
    auth_secret_key: str = ""
    auth_token_ttl_hours: int = 12
    dev_operator_username: str = ""
    dev_operator_password: str = ""
    rate_limit_enabled: bool = True
    rate_limit_reports_per_minute: int = 30
    rate_limit_login_per_minute: int = 10
    spam_burst_threshold: int = 6

    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
