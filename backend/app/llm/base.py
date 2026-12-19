from dataclasses import dataclass
from typing import Protocol

from app.ai.models import EnhancedInterventionDraft, PlannedGenerationInput
from app.schemas.intervention import InterventionContext, InterventionResult, SafetyResult


class LLMProvider(Protocol):
    async def check_safety(self, text: str) -> SafetyResult: ...

    async def generate_intervention(
        self, context: InterventionContext
    ) -> InterventionResult: ...

    async def generate_planned_intervention(
        self, payload: PlannedGenerationInput
    ) -> EnhancedInterventionDraft: ...

    async def repair_planned_intervention(
        self,
        payload: PlannedGenerationInput,
        invalid_response: dict[str, object],
        reason_codes: tuple[str, ...],
    ) -> EnhancedInterventionDraft: ...


class ProviderError(RuntimeError):
    pass


@dataclass(frozen=True)
class StructuredOutputResult:
    text: str
    model: str
    input_tokens: int | None = None
    output_tokens: int | None = None
