import re
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SessionMode = Literal[
    "miss_them", "want_to_text", "saw_something", "reminded_of_them", "something_else"
]
TaskSlot = Literal["interrupt", "process", "act"]

DISALLOWED_LANGUAGE = (
    "therapy",
    "therapist",
    "treatment",
    "counselling",
    "diagnose",
    "stay strong",
    "everything happens for a reason",
    "you are healed",
    "contact your ex",
    "text your ex",
    "message your ex",
)
EMOJI_PATTERN = re.compile("[\U0001F000-\U0001FAFF\U00002600-\U000027BF]")


def validate_content(value: str) -> str:
    lowered = value.lower()
    if "!" in value:
        raise ValueError("Exclamation marks are not allowed")
    if EMOJI_PATTERN.search(value):
        raise ValueError("Emoji are not allowed")
    if any(item in lowered for item in DISALLOWED_LANGUAGE):
        raise ValueError("Disallowed language")
    return value.strip()


class SafetyResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    concern: bool
    route: Literal[
        "normal",
        "self_harm_support",
        "harm_to_others",
        "abuse_or_coercion",
        "external_danger",
        "medical_emergency",
        "driving_hold",
    ] = "normal"
    reason_codes: list[str] = Field(default_factory=list, max_length=10)


class InterventionContext(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: SessionMode
    time_bucket: Literal["morning", "afternoon", "evening", "late_night"]
    session_frequency: Literal["first", "low", "moderate", "high"]
    weekly_opens: Literal["none", "low", "moderate", "high"]
    country_code: Literal["US"]


class InterventionTask(BaseModel):
    model_config = ConfigDict(extra="forbid")
    slot: TaskSlot
    title: str = Field(min_length=2, max_length=60)
    instruction: str = Field(min_length=4, max_length=220)
    timer_seconds: int | None = Field(default=None, ge=10, le=1200)

    @field_validator("title", "instruction")
    @classmethod
    def content_rules(cls, value: str) -> str:
        return validate_content(value)


class InterventionResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    note: str = Field(min_length=10, max_length=240)
    tasks: list[InterventionTask] = Field(min_length=3, max_length=3)

    @field_validator("note")
    @classmethod
    def note_rules(cls, value: str) -> str:
        return validate_content(value)

    @model_validator(mode="after")
    def fixed_slots(self) -> Self:
        if [task.slot for task in self.tasks] != ["interrupt", "process", "act"]:
            raise ValueError("Tasks must contain the three fixed slots in order")
        return self
