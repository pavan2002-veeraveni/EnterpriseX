from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "postgresql://erp_user:erp_password@localhost:5432/enterprisex"
    BACKEND_URL: str = "http://localhost:4000"
    ANALYTICS_API_KEY: str = "dev_analytics_key"
    LOG_LEVEL: str = "INFO"
    DEBUG: bool = False

settings = Settings()
