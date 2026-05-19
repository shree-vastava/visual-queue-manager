from pydantic_settings import BaseSettings
from pathlib import Path


class Settings(BaseSettings):
    APP_NAME: str = "Visual Queue Manager"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True
    DEBUG: bool = True

    # Database
    DATABASE_URL: str = "sqlite:///./queue_manager.db"

    # CORS
    CORS_ORIGINS: list[str] = ["http://localhost:5173"]

    # Queue defaults
    DEFAULT_MAX_COUNTERS: int = 10
    NOTIFY_WHEN_AHEAD: int = 3  # notify when X people ahead

    # Wait time prediction
    DEFAULT_SERVICE_TIME_MINUTES: float = 5.0

    # AI Configuration
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    GEMINI_BASE_URL: str = "https://generativelanguage.googleapis.com/v1beta"
    # Gemini prediction
    GEMINI_PREDICTION_ENABLED: bool = True
    GEMINI_PREDICTION_TIMEOUT: float = 3.0  # seconds
    GEMINI_PREDICTION_CACHE_TTL: int = 30  # seconds

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()