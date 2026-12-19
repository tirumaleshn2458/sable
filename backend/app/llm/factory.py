from app.core.config import Settings
from app.llm.api_provider import ClaudeAPIProvider
from app.llm.base import LLMProvider
from app.llm.mock_provider import MockLLMProvider
from app.llm.openai_provider import OpenAIProvider
from app.llm.terminal_provider import ClaudeTerminalProvider


def create_provider(settings: Settings) -> LLMProvider:
    if settings.llm_mode == "mock":
        return MockLLMProvider()
    if settings.llm_mode == "terminal":
        return ClaudeTerminalProvider(
            settings.claude_terminal_command,
            settings.claude_terminal_timeout_seconds,
            settings.claude_terminal_model,
        )
    if settings.llm_mode == "api":
        return ClaudeAPIProvider(
            api_key=settings.anthropic_api_key,
            model=settings.claude_model,
            safety_model=settings.claude_safety_model,
            timeout_seconds=settings.llm_timeout_seconds,
        )
    return OpenAIProvider(
        api_key=settings.openai_api_key,
        model=settings.openai_model,
        safety_model=settings.openai_safety_model,
        timeout_seconds=settings.llm_timeout_seconds,
    )
