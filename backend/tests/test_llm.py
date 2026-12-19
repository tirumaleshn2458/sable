import asyncio
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.llm.api_provider import ClaudeAPIProvider
from app.llm.base import ProviderError
from app.llm.fallback import FIXED_INTERVENTION
from app.llm.mock_provider import MockLLMProvider
from app.llm.openai_provider import (
    SABLE_MAX_OUTPUT_TOKENS,
    OpenAIIncompleteResponseError,
    OpenAIProvider,
)
from app.llm.prompts import INTERVENTION_SYSTEM_PROMPT
from app.llm.terminal_provider import ClaudeTerminalProvider
from app.schemas.intervention import InterventionContext, InterventionResult

CONTEXT = InterventionContext(
    mode="want_to_text",
    time_bucket="late_night",
    session_frequency="low",
    weekly_opens="low",
    country_code="US",
)


@pytest.mark.asyncio
async def test_mock_provider_is_deterministic() -> None:
    provider = MockLLMProvider()
    assert (await provider.check_safety("crisis-test")).concern is True
    assert (await provider.check_safety("ordinary text")).concern is False
    assert await provider.generate_intervention(CONTEXT) == FIXED_INTERVENTION


@pytest.mark.asyncio
async def test_terminal_timeout_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    provider = ClaudeTerminalProvider("claude", 1)

    async def timeout(_prompt: str) -> str:
        raise TimeoutError

    monkeypatch.setattr(provider, "_invoke", timeout)
    assert (await provider.check_safety("private text")).concern is True
    assert await provider.generate_intervention(CONTEXT) == FIXED_INTERVENTION


@pytest.mark.asyncio
async def test_terminal_not_logged_in_returns_safe_reason_code(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = ClaudeTerminalProvider("claude", 1)

    async def not_logged_in(_prompt: str) -> str:
        raise ProviderError("Not logged in · Please run /login")

    monkeypatch.setattr(provider, "_invoke", not_logged_in)
    result = await provider.check_safety("ordinary text")

    assert result.concern is True
    assert result.reason_codes == ["claude_not_logged_in"]


@pytest.mark.asyncio
async def test_terminal_preflight_surfaces_login_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = ClaudeTerminalProvider("claude", 1)

    async def not_logged_in(_prompt: str) -> str:
        raise ProviderError("Not logged in · Please run /login")

    monkeypatch.setattr(provider, "_invoke", not_logged_in)

    with pytest.raises(ProviderError, match="Not logged in"):
        await provider.preflight()


class FakeMessages:
    async def create(self, **_kwargs: object) -> object:
        await asyncio.sleep(0)
        return SimpleNamespace(content=[SimpleNamespace(text="not-json")])


class StructuredSafetyMessages:
    async def create(self, **_kwargs: object) -> object:
        await asyncio.sleep(0)
        return SimpleNamespace(
            content=[
                SimpleNamespace(
                    text=(
                        '{"classification":"clear","route":"normal",'
                        '"reason_codes":[],"confidence":0.96}'
                    )
                )
            ]
        )


class StructuredSafetyResponses:
    async def create(self, **_kwargs: object) -> object:
        await asyncio.sleep(0)
        return SimpleNamespace(
            output_text=(
                '{"classification":"clear","route":"normal",'
                '"reason_codes":[],"confidence":0.96}'
            )
        )


class StructuredSequenceResponses:
    def __init__(self) -> None:
        self.kwargs: dict[str, object] = {}

    async def create(self, **kwargs: object) -> object:
        self.kwargs = kwargs
        await asyncio.sleep(0)
        return SimpleNamespace(
            output_text=(
                '{"status":"failure","safety":{"level":"clear","reason":null},'
                '"tasks":null,"question":null,"message":"No clear plan."}'
            ),
            model="model-snapshot",
            usage=SimpleNamespace(input_tokens=100, output_tokens=20),
        )


class IncompleteSequenceResponses:
    async def create(self, **_kwargs: object) -> object:
        await asyncio.sleep(0)
        return SimpleNamespace(
            status="incomplete",
            incomplete_details=SimpleNamespace(reason="max_output_tokens"),
            output_text='{"status":"tasks"',
        )


@pytest.mark.asyncio
async def test_api_malformed_json_fails_closed_and_falls_back() -> None:
    client = SimpleNamespace(messages=FakeMessages())
    provider = ClaudeAPIProvider("key", "model", "safety", 1, client=client)
    assert (await provider.check_safety("private text")).concern is True
    assert await provider.generate_intervention(CONTEXT) == FIXED_INTERVENTION


@pytest.mark.asyncio
async def test_api_accepts_structured_safety_response() -> None:
    client = SimpleNamespace(messages=StructuredSafetyMessages())
    provider = ClaudeAPIProvider("key", "model", "safety", 1, client=client)
    assert (await provider.check_safety("ordinary text")).concern is False


@pytest.mark.asyncio
async def test_openai_accepts_structured_safety_response() -> None:
    client = SimpleNamespace(responses=StructuredSafetyResponses())
    provider = OpenAIProvider("key", "model", "safety", 1, client=client)
    assert (await provider.check_safety("ordinary text")).concern is False


@pytest.mark.asyncio
async def test_openai_direct_sequence_uses_strict_bounded_output() -> None:
    responses = StructuredSequenceResponses()
    provider = OpenAIProvider(
        "key",
        "model",
        "safety",
        1,
        client=SimpleNamespace(responses=responses),
    )
    schema: dict[str, object] = {"type": "object"}
    result = await provider.generate_sable_sequence("instructions", "content", schema)
    assert '"status":"failure"' in result.text
    assert result.model == "model-snapshot"
    assert result.input_tokens == 100
    assert result.output_tokens == 20
    assert responses.kwargs["reasoning"] == {"effort": "low"}
    assert responses.kwargs["max_output_tokens"] == SABLE_MAX_OUTPUT_TOKENS
    assert responses.kwargs["store"] is False
    assert responses.kwargs["text"] == {
        "format": {
            "type": "json_schema",
            "name": "sable_direct_sequence_result",
            "schema": schema,
            "strict": True,
        }
    }


@pytest.mark.asyncio
async def test_openai_incomplete_sequence_is_detected_before_json_parsing() -> None:
    provider = OpenAIProvider(
        "key",
        "model",
        "safety",
        1,
        client=SimpleNamespace(responses=IncompleteSequenceResponses()),
    )

    with pytest.raises(
        OpenAIIncompleteResponseError,
        match="openai_incomplete_max_output_tokens",
    ):
        await provider.generate_sable_sequence("instructions", "content", {})


def test_intervention_prompt_is_plan_constrained() -> None:
    assert "immediate, action-based interventions" in INTERVENTION_SYSTEM_PROMPT
    assert "Preserve every protocol" in INTERVENTION_SYSTEM_PROMPT
    assert "20–50 words" in INTERVENTION_SYSTEM_PROMPT
    assert "exactly three connected, ordered steps" in INTERVENTION_SYSTEM_PROMPT


def test_intervention_contract_rejects_reordered_or_unsafe_tasks() -> None:
    payload = FIXED_INTERVENTION.model_dump()
    payload["tasks"] = list(reversed(payload["tasks"]))
    with pytest.raises(ValidationError):
        InterventionResult.model_validate(payload)

    payload = FIXED_INTERVENTION.model_dump()
    payload["note"] = "Text your ex now!"
    with pytest.raises(ValidationError):
        InterventionResult.model_validate(payload)
