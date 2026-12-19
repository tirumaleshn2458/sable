import asyncio
import json
import shlex

from app.ai.models import EnhancedInterventionDraft, PlannedGenerationInput
from app.llm.base import ProviderError
from app.llm.fallback import FIXED_INTERVENTION
from app.llm.parsing import parse_model_json
from app.llm.planned_parsing import parse_planned_intervention_json
from app.llm.prompts import (
    INTERVENTION_REPAIR_SYSTEM_PROMPT,
    INTERVENTION_SYSTEM_PROMPT,
    intervention_prompt,
    planned_intervention_prompt,
    repair_intervention_prompt,
    safety_prompt,
)
from app.schemas.intervention import InterventionContext, InterventionResult, SafetyResult


class ClaudeTerminalProvider:
    def __init__(self, command: str, timeout_seconds: float, model: str = "") -> None:
        base = shlex.split(command)
        if not base:
            raise ValueError("CLAUDE_TERMINAL_COMMAND cannot be empty")
        self.arguments = [*base, "-p", "--output-format", "json"]
        if model:
            self.arguments += ["--model", model]
        self.timeout_seconds = timeout_seconds
        self.lock = asyncio.Semaphore(1)

    async def _invoke(self, prompt: str) -> str:
        async with self.lock:
            process = await asyncio.create_subprocess_exec(
                *self.arguments,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            try:
                stdout, _stderr = await asyncio.wait_for(
                    process.communicate(input=prompt.encode()), timeout=self.timeout_seconds
                )
            except TimeoutError:
                process.kill()
                await process.wait()
                raise
            output = stdout.decode(errors="replace")
            if process.returncode != 0:
                try:
                    envelope = json.loads(output)
                    result = envelope.get("result") if isinstance(envelope, dict) else None
                    if isinstance(result, str):
                        raise ProviderError(result)
                except json.JSONDecodeError:
                    pass
                raise ProviderError("Claude terminal process failed")
            try:
                envelope = json.loads(output)
                if isinstance(envelope, dict) and envelope.get("is_error") is True:
                    result = envelope.get("result")
                    raise ProviderError(result if isinstance(result, str) else "Claude error")
                result = envelope.get("result") if isinstance(envelope, dict) else None
                return result if isinstance(result, str) else output
            except json.JSONDecodeError:
                return output

    async def preflight(self) -> None:
        await self._invoke('Return JSON only: {"ok": true}')

    async def check_safety(self, text: str) -> SafetyResult:
        for attempt in range(2):
            try:
                output = await self._invoke(safety_prompt(text))
                return _parse_safety(output)
            except TimeoutError:
                return SafetyResult(concern=True, reason_codes=["safety_provider_timeout"])
            except ProviderError as exc:
                return SafetyResult(concern=True, reason_codes=[_provider_reason(str(exc))])
            except Exception:
                if attempt == 1:
                    break
        return SafetyResult(concern=True, reason_codes=["safety_provider_failed"])

    async def generate_intervention(
        self, context: InterventionContext
    ) -> InterventionResult:
        for attempt in range(2):
            try:
                output = await self._invoke(intervention_prompt(context))
                return InterventionResult.model_validate(
                    parse_model_json(output, InterventionResult)
                )
            except TimeoutError:
                break
            except Exception:
                if attempt == 1:
                    break
        return FIXED_INTERVENTION.model_copy(deep=True)

    async def generate_planned_intervention(
        self, payload: PlannedGenerationInput
    ) -> EnhancedInterventionDraft:
        output = await self._invoke(
            f"{INTERVENTION_SYSTEM_PROMPT}\n\n{planned_intervention_prompt(payload)}"
        )
        return parse_planned_intervention_json(output, payload)

    async def repair_planned_intervention(
        self,
        payload: PlannedGenerationInput,
        invalid_response: dict[str, object],
        reason_codes: tuple[str, ...],
    ) -> EnhancedInterventionDraft:
        output = await self._invoke(
            f"{INTERVENTION_REPAIR_SYSTEM_PROMPT}\n\n"
            f"{repair_intervention_prompt(payload, invalid_response, reason_codes)}"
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


def _provider_reason(message: str) -> str:
    lowered = message.casefold()
    if "not logged in" in lowered or "login" in lowered:
        return "claude_not_logged_in"
    return "safety_provider_failed"
