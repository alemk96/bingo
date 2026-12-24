from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configurazione applicativa caricata da variabili d'ambiente o file .env."""

    environment: str = "development"
    database_url: str = "sqlite:///./bingo_dev.db"
    postgres_host: str | None = None
    postgres_port: int = 5432
    postgres_user: str | None = None
    postgres_password: str | None = None
    postgres_db: str | None = None
    redis_url: str = "redis://localhost:6379/0"
    session_secret: str = "dev-secret-change-in-production"
    session_cookie_name: str = "bingo_session"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    rate_limit_per_minute: int = 120
    lobby_ttl_hours: int = 72
    session_inactivity_days: int = 3

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
