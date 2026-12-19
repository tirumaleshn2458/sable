import asyncio
import json
from importlib import import_module
from typing import Any

from app.ai.models import EnhancedInterventionDraft, PlannedGenerationInput
from app.llm.base import StructuredOutputResult
from app.llm.fallback import FIXED_INTERVENTION
from app.llm.parsing import parse_model_json
from app.llm.planned_parsing import parse_planned_intervention_json
from app.llm.prompts import (
    INTERVENTION_REPAIR_SYSTEM_PROMPT,
    INTERVENTION_SYSTEM_PROMPT,
    SAFETY_SYSTEM_PROMPT,
    planned_intervention_prompt,
    repair_intervention_prompt,
)
from app.schemas.intervention import InterventionContext, InterventionResult, SafetyResult

SABLE_MAX_OUTPUT_TOKENS = 2_000


class OpenAIIncompleteResponseError(RuntimeError):
    pass


class OpenAIProvider:
    def __init__(
        self,
        api_key: str,
        model: str,
        safety_model: str,
        timeout_seconds: float,
        client: Any | None = None,
    ) -> None:
        if client is None:
            openai_client = import_module("openai").AsyncOpenAI
            client = openai_client(api_key=api_key)
        self.client = client
        self.model = model
        self.safety_model = safety_model
        self.timeout_seconds = timeout_seconds

    async def _response(self, model: str, instructions: str, content: str) -> str:
        response = await asyncio.wait_for(
            self.client.responses.create(
                model=model,
                instructions=instructions,
                input=content,
                max_output_tokens=2_000,
                store=False,
            ),
            timeout=self.timeout_seconds,
        )
        output = getattr(response, "output_text", None)
        if not isinstance(output, str) or not output.strip():
            raise RuntimeError("OpenAI response contained no text")
        return output

    async def generate_sable_sequence(
        self,
        instructions: str,
        content: str,
        schema: dict[str, object],
    ) -> StructuredOutputResult:
        response = await asyncio.wait_for(
            self.client.responses.create(
                model=self.model,
                instructions=instructions,
                input=content,
                max_output_tokens=SABLE_MAX_OUTPUT_TOKENS,
                store=False,
                reasoning={"effort": "low"},
                text={
                    "format": {
                        "type": "json_schema",
                        "name": "sable_direct_sequence_result",
                        "schema": schema,
                        "strict": True,
                    }
                },
            ),
            timeout=self.timeout_seconds,
        )
        if getattr(response, "status", None) == "incomplete":
            details = getattr(response, "incomplete_details", None)
            reason = getattr(details, "reason", None)
            suffix = reason if isinstance(reason, str) else "unknown"
            raise OpenAIIncompleteResponseError(f"openai_incomplete_{suffix}")
        output = getattr(response, "output_text", None)
        if not isinstance(output, str) or not output.strip():
            raise RuntimeError("OpenAI direct sequence generator returned no text")
        usage = getattr(response, "usage", None)
        input_tokens = getattr(usage, "input_tokens", None)
        output_tokens = getattr(usage, "output_tokens", None)
        return StructuredOutputResult(
            text=output,
            model=str(getattr(response, "model", self.model)),
            input_tokens=input_tokens if isinstance(input_tokens, int) else None,
            output_tokens=output_tokens if isinstance(output_tokens, int) else None,
        )

    async def check_safety(self, text: str) -> SafetyResult:
        for attempt in range(2):
            try:
                output = await self._response(self.safety_model, SAFETY_SYSTEM_PROMPT, text)
                return _parse_safety(output)
            except TimeoutError:
                return SafetyResult(concern=True, reason_codes=["safety_provider_timeout"])
            except Exception:
                if attempt == 1:
                    return SafetyResult(concern=True, reason_codes=["safety_provider_failed"])
        return SafetyResult(concern=True, reason_codes=["safety_provider_failed"])

    async def generate_intervention(self, context: InterventionContext) -> InterventionResult:
        for attempt in range(2):
            try:
                output = await self._response(
                    self.model, INTERVENTION_SYSTEM_PROMPT, context.model_dump_json()
                )
                return InterventionResult.model_validate(
                    parse_model_json(output, InterventionResult)
                )
            except Exception:
                if attempt == 1:
                    return FIXED_INTERVENTION.model_copy(deep=True)
        return FIXED_INTERVENTION.model_copy(deep=True)

    async def generate_planned_intervention(
        self, payload: PlannedGenerationInput
    ) -> EnhancedInterventionDraft:
        output = await self._response(
            self.model,
            INTERVENTION_SYSTEM_PROMPT,
            planned_intervention_prompt(payload),
        )
        return parse_planned_intervention_json(output, payload)

    async def repair_planned_intervention(
        self,
        payload: PlannedGenerationInput,
        invalid_response: dict[str, object],
        reason_codes: tuple[str, ...],
    ) -> EnhancedInterventionDraft:
        output = await self._response(
            self.model,
            INTERVENTION_REPAIR_SYSTEM_PROMPT,
            repair_intervention_prompt(payload, invalid_response, reason_codes),
        )
        return parse_planned_intervention_json(output, payload)


def _parse_safety(output: str) -> SafetyResult:
    clean = output.strip()
    if clean.startswith("```"):
        clean = clean.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    data = json.loads(clean)
    if "concern" in data:
        return SafetyResult.model_validate(data)
    return SafetyResult(
        concern=data.get("route") != "normal",
        route=data.get("route", "normal"),
        reason_codes=data.get("reason_codes", []),
    )
