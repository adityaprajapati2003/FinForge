from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = ""
    mongodb_uri: str = ""
    mongodb_database: str = "fundability"
    redis_url: str = ""
    jwt_secret_key: str = ""
    jwt_expiry_minutes: int = 30
    upload_dir: str = "var/uploads"
    max_upload_bytes: int = 20 * 1024 * 1024
    retention_days: int = 365
    model_dir: str = "models"
    model_version: str = "1.0.0"
    cors_origins: str = "http://localhost:5173"
    ai_provider: str = ""
    ollama_base_url: str = ""
    ollama_model: str = ""
    xai_api_key: str = ""
    xai_base_url: str = "https://api.x.ai/v1"
    xai_model: str = ""
    ai_timeout_seconds: float = 30.0

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
