from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite+libsql://typeform-clone-vaibhav1751.aws-ap-south-1.turso.io?secure=true"
    turso_auth_token: str | None = None
    default_creator_email: str = "creator@example.com"
    default_creator_name: str = "Default Creator"
    frontend_origin: str = "http://localhost:3000"
    frontend_origins: str = "https://typeform-clone-ten-mu.vercel.app"
    public_base_url: str = "http://localhost:3000"
    frontend_revalidate_url: str = "http://localhost:3000/api/revalidate"
    revalidation_secret: str | None = None
    redis_url: str | None = None

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()

