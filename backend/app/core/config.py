from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    app_env: Literal["development", "pilot", "production", "test"] = "development"
    llm_mode: Literal["mock", "terminal", "api", "openai"] = "mock"
    mongodb_uri: str = "mongodb://127.0.0.1:27017"
    mongodb_database: str = "sable"
    user_code_pepper: str = "development-pepper-change-before-deployment"
    session_secret: str = "development-session-secret-change-before-deployment"
    access_token_max_age_seconds: int = Field(default=900, ge=60, le=3_600)
    refresh_token_max_age_seconds: int = Field(default=2_592_000, ge=86_400, le=7_776_000)
    session_max_age_seconds: int = Field(default=28_800, ge=300, le=86_400)
    allowed_origins: list[str] | str = ["http://localhost:5173"]
    allowed_hosts: list[str] | str = ["localhost", "127.0.0.1", "testserver"]
    frontend_dist_path: Path = Path("frontend/dist")
    claude_terminal_command: str = "claude"
    claude_terminal_model: str = ""
    claude_terminal_timeout_seconds: float = Field(default=20, ge=1, le=60)
    anthropic_api_key: str = ""
    claude_model: str = ""
    claude_safety_model: str = ""
    openai_api_key: str = ""
    openai_model: str = "gpt-5.6-luna"
    openai_safety_model: str = "gpt-5.6-luna"
    llm_timeout_seconds: float = Field(default=20, ge=1, le=60)
    sable_log_generated_task_text: bool = False
    insecure_lan_cookies: bool = False
    google_oauth_client_ids: list[str] | str = []
    apple_oauth_client_ids: list[str] | str = []
    smtp_host: str = ""
    smtp_port: int = Field(default=587, ge=1, le=65_535)
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_use_tls: bool = True

    @field_validator(
        "allowed_origins",
        "allowed_hosts",
        "google_oauth_client_ids",
        "apple_oauth_client_ids",
        mode="before",
    )
    @classmethod
    def parse_origins(cls, value: object) -> object:
        if isinstance(value, str) and not value.startswith("["):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @model_validator(mode="after")
    def validate_deployment_secrets(self) -> "Settings":
        if not self.frontend_dist_path.is_absolute():
            repository_root = Path(__file__).resolve().parents[3]
            self.frontend_dist_path = repository_root / self.frontend_dist_path
        if self.app_env in {"pilot", "production"}:
            if len(self.user_code_pepper) < 32 or "change-before" in self.user_code_pepper:
                raise ValueError(
                    "USER_CODE_PEPPER must be a deployment secret of at least 32 characters"
                )
            if len(self.session_secret) < 32 or "change-before" in self.session_secret:
                raise ValueError(
                    "SESSION_SECRET must be a deployment secret of at least 32 characters"
                )
            if self.access_token_max_age_seconds >= self.refresh_token_max_age_seconds:
                raise ValueError("Access tokens must expire before refresh tokens")
        if self.app_env in {"pilot", "production"} and self.llm_mode != "openai":
            raise ValueError("Pilot and production require LLM_MODE=openai")
        if self.app_env in {"pilot", "production"} and self.sable_log_generated_task_text:
            raise ValueError(
                "SABLE_LOG_GENERATED_TASK_TEXT may only be enabled in local development"
            )
        if self.app_env == "production" and not (self.smtp_host and self.smtp_from_email):
            raise ValueError("Production requires SMTP_HOST and SMTP_FROM_EMAIL")
        if self.app_env in {"pilot", "production"} and (
            not self.allowed_hosts or "*" in self.allowed_hosts
        ):
            raise ValueError("ALLOWED_HOSTS must explicitly list deployment hosts")
        if self.llm_mode == "api" and not (
            self.anthropic_api_key and self.claude_model and self.claude_safety_model
        ):
            raise ValueError("API mode requires Anthropic credentials and model names")
        if self.llm_mode == "openai" and not (
            self.openai_api_key and self.openai_model and self.openai_safety_model
        ):
            raise ValueError("OpenAI mode requires an API key and model names")
        return self

    @property
    def secure_cookies(self) -> bool:
        # Production always requires secure transport. For pilot testing over a
        # plain-HTTP LAN address, INSECURE_LAN_COOKIES=true drops the Secure flag
        # so browsers will send the session cookie over http://<lan-ip>.
        if self.app_env == "production":
            return True
        if self.app_env == "pilot":
            return not self.insecure_lan_cookies
        return False


@lru_cache
def get_settings() -> Settings:
    return Settings()
