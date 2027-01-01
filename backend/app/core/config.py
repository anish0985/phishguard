"""Application configuration loaded from environment variables."""

import os
from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_SQLITE_URL = (
    "sqlite+aiosqlite:////tmp/phishguard_dev.db"
    if os.getenv("VERCEL")
    else "sqlite+aiosqlite:///./phishguard_dev.db"
)
_DEFAULT_SQLITE_SYNC_URL = (
    "sqlite:////tmp/phishguard_dev.db"
    if os.getenv("VERCEL")
    else "sqlite:///./phishguard_dev.db"
)


class Settings(BaseSettings):
    """Centralized typed configuration for the PhishGuard backend."""

    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    APP_NAME: str = "PhishGuard"
    ENVIRONMENT: Literal["development", "test", "production"] = "development"
    DEBUG: bool = False
    API_V1_PREFIX: str = "/api/v1"
    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_URL: str = "http://localhost:8000"
    CORS_ORIGINS: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    # Database (defaults to local SQLite for zero-config dev; override with PostgreSQL in .env/Docker)
    DATABASE_URL: str = _DEFAULT_SQLITE_URL
    DATABASE_URL_SYNC: str = _DEFAULT_SQLITE_SYNC_URL

    # Redis (set REDIS_URL=memory:// or a real redis:// URL)
    REDIS_URL: str = "redis://localhost:6379/0"

    # Auth & Security
    JWT_SECRET_KEY: str = "dev-insecure-jwt-secret-key-change-before-production-64bytes"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    PASSWORD_RESET_EXPIRE_MINUTES: int = 30
    EMAIL_VERIFICATION_EXPIRE_HOURS: int = 24

    TOTP_ENCRYPTION_KEY: str = ""
    CSRF_SECRET_KEY: str = "dev-insecure-csrf-secret-change-before-production"
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    REFRESH_COOKIE_NAME: str = "pg_refresh_token"
    CSRF_COOKIE_NAME: str = "pg_csrf_token"

    # Rate limits & Lockouts
    AUTH_RATE_LIMIT_MAX: int = 5
    AUTH_RATE_LIMIT_WINDOW_SECONDS: int = 900  # 15 minutes
    ACCOUNT_LOCKOUT_THRESHOLD: int = 5
    ACCOUNT_LOCKOUT_MINUTES: int = 15
    GUEST_FREE_SCANS_LIMIT: int = 3

    # Google OAuth2
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/google/callback"

    # Email / SMTP
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@phishguard.local"
    SMTP_USE_TLS: bool = True

    # ML & AI
    ANTHROPIC_API_KEY: str = ""
    CLAUDE_MODEL: str = "claude-3-5-haiku-latest"
    ML_MODEL_DIR: str = "./ml_pipeline/artifacts"
    USE_DISTILBERT: bool = True
    WHOIS_TIMEOUT_SECONDS: float = 2.0
    URL_INSPECT_TIMEOUT_SECONDS: float = 3.0

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                import json

                return list(json.loads(stripped))
            return [origin.strip() for origin in stripped.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
