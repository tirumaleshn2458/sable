from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_frontend_path_is_resolved_from_repository_root() -> None:
    settings = Settings(
        app_env="development",
        frontend_dist_path=Path("frontend/dist"),
    )
    assert settings.frontend_dist_path.is_absolute()
    assert settings.frontend_dist_path.parts[-2:] == ("frontend", "dist")


def test_openai_mode_requires_key_and_models() -> None:
    with pytest.raises(ValidationError, match="OpenAI mode requires"):
        Settings(
            llm_mode="openai",
            openai_api_key="",
            openai_model="",
            openai_safety_model="",
        )


def test_openai_mode_accepts_key_and_models() -> None:
    settings = Settings(
        llm_mode="openai",
        openai_api_key="test-key",
        openai_model="generation-model",
        openai_safety_model="safety-model",
    )
    assert settings.llm_mode == "openai"


def test_default_openai_model_supports_structured_outputs() -> None:
    settings = Settings(_env_file=None)
    assert settings.openai_model == "gpt-5.6-luna"
    assert settings.openai_safety_model == "gpt-5.6-luna"


@pytest.mark.parametrize(("app_env", "llm_mode"), [("pilot", "mock"), ("production", "api")])
def test_deployed_environments_cannot_activate_catalog_generation(
    app_env: str, llm_mode: str
) -> None:
    with pytest.raises(ValidationError, match="require LLM_MODE=openai"):
        Settings(
            app_env=app_env,
            llm_mode=llm_mode,
            anthropic_api_key="key",
            claude_model="model",
            claude_safety_model="safety",
            user_code_pepper="x" * 32,
            session_secret="y" * 32,
            allowed_hosts=["example.com"],
            smtp_host="smtp.example.com" if app_env == "production" else "",
            smtp_from_email="sable@example.com" if app_env == "production" else "",
        )


def test_deployed_environment_cannot_log_generated_task_text() -> None:
    with pytest.raises(ValidationError, match="may only be enabled in local development"):
        Settings(
            app_env="pilot",
            llm_mode="openai",
            openai_api_key="test-key",
            openai_model="generation-model",
            openai_safety_model="safety-model",
            sable_log_generated_task_text=True,
            user_code_pepper="x" * 32,
            session_secret="y" * 32,
            allowed_hosts=["example.com"],
        )
