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
    max_universal_upload_bytes: int = 250 * 1024 * 1024
    max_profile_image_bytes: int = 2 * 1024 * 1024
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
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_model: str = "llama-3.3-70b-versatile"
    ai_timeout_seconds: float = 30.0
    fx_api_url: str = "https://api.frankfurter.app/latest"
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8080/api/v1/oauth/google/callback"
    linkedin_client_id: str = ""
    linkedin_client_secret: str = ""
    linkedin_redirect_uri: str = "http://localhost:8080/api/v1/oauth/linkedin/callback"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_use_ssl: bool = False
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_sender_email: str = ""
    smtp_sender_name: str = "FinForge"
    email_verification_base_url: str = "http://localhost:8080/verify-email"
    require_email_verification: bool = False

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
