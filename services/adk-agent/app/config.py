from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings loaded from environment variables or optional .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["development", "production"] = "development"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"

    gridatlas_api_url: str = "http://127.0.0.1:4000"
    adk_api_key: str = ""

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    rate_limit_per_minute: int = 20

    http_timeout_seconds: float = 10.0
    overpass_timeout_seconds: float = 8.0
    investigation_timeout_seconds: float = 60.0

    gee_project: str = ""
    google_application_credentials: str = ""

    overpass_api_url: str = "https://overpass-api.de/api/interpreter"
    open_meteo_api_url: str = "https://api.open-meteo.com/v1/forecast"

    trust_proxy_headers: bool = True

    def cors_origin_list(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        if self.environment == "production":
            return [origin for origin in origins if origin != "*"]
        return origins


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
