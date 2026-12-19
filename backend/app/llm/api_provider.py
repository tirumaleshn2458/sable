import asyncio
import json
from typing import Any

from anthropic import AsyncAnthropic

from app.ai.models import EnhancedInterventionDraft, PlannedGenerationInput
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


class ClaudeAPIProvider:
    def __init__(
        self,
        api_key: str,
        model: str,
        safety_model: str,
        timeout_seconds: float,
        client: Any | None = None,
    ) -> None:
        self.client = client or AsyncAnthropic(api_key=api_key)
        self.model = model
        self.safety_model = safety_model
        self.timeout_seconds = timeout_seconds

    async def _message(self, model: str, system: str, content: str) -> str:
        response = await asyncio.wait_for(
            self.client.messages.create(
                model=model,
                max_tokens=900,
                temperature=0,
                system=system,
                messages=[{"role": "user", "content": content}],
            ),
            timeout=self.timeout_seconds,
        )
        blocks = getattr(response, "content", [])
        text = getattr(blocks[0], "text", None) if blocks else None
        if not isinstance(text, str):
            raise RuntimeError("Anthropic response contained no text")
        return text

    async def check_safety(self, text: str) -> SafetyResult:
        for attempt in range(2):
            try:
                output = await self._message(self.safety_model, SAFETY_SYSTEM_PROMPT, text)
                return _parse_safety(output)
            except Exception:
                if attempt == 1:
                    return SafetyResult(concern=True, reason_codes=["safety_provider_failed"])
        return SafetyResult(concern=True, reason_codes=["safety_provider_failed"])

    async def generate_intervention(
        self, context: InterventionContext
    ) -> InterventionResult:
        for attempt in range(2):
            try:
                output = await self._message(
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
        output = await self._message(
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
        output = await self._message(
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
