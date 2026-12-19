from app.ai.models import LabelSet
from app.protocols.taxonomy import (
    Constraint,
    HistoryPattern,
    ImmediateObjective,
    SituationMode,
    StateCue,
    TriggerType,
    Urgency,
)

OBJECTIVE_BY_MODE: dict[SituationMode, ImmediateObjective] = {
    SituationMode.WANT_TO_TEXT: ImmediateObjective.PREVENT_CONTACT,
    SituationMode.MISS_THEM: ImmediateObjective.DELAY_DECISION,
    SituationMode.SAW_SOMETHING: ImmediateObjective.HANDLE_TRIGGER,
    SituationMode.REMINDED_OF_THEM: ImmediateObjective.HANDLE_TRIGGER,
    SituationMode.CHECKING_PROFILE: ImmediateObjective.STOP_PROFILE_CHECKING,
    SituationMode.ANGRY_RESPONSE: ImmediateObjective.REDUCE_IMPULSIVE_RESPONSE,
    SituationMode.WANT_CLOSURE: ImmediateObjective.DELAY_DECISION,
    SituationMode.CANNOT_FOCUS: ImmediateObjective.RETURN_TO_WORK,
    SituationMode.OTHER: ImmediateObjective.DELAY_DECISION,
}


def infer_labels(
    mode: SituationMode,
    text: str,
    time_bucket: str,
    constraints: set[Constraint] | None = None,
    recent_modes: list[str] | None = None,
    recent_protocol_ids: list[str] | None = None,
) -> LabelSet:
    lowered = text.casefold()
    selected_constraints = list(constraints or set())
    triggers: list[TriggerType] = []
    cues: list[StateCue] = []
    patterns: list[HistoryPattern] = []

    if time_bucket == "late_night":
        triggers.append(TriggerType.LATE_NIGHT)
    if mode == SituationMode.CHECKING_PROFILE or "profile" in lowered or "instagram" in lowered:
        triggers.append(TriggerType.SOCIAL_MEDIA)
    if mode == SituationMode.REMINDED_OF_THEM or "song" in lowered or "memory" in lowered:
        triggers.append(TriggerType.SONG_OR_MEMORY)
    if "lonely" in lowered or "miss" in lowered:
        triggers.append(TriggerType.LONELINESS)
        cues.append(StateCue.LONELINESS)
    if "angry" in lowered or "mad" in lowered:
        triggers.append(TriggerType.ANGER)
        cues.append(StateCue.ANGER)
    if "sad" in lowered or "cry" in lowered:
        cues.append(StateCue.SADNESS)
    if "confused" in lowered or "why" in lowered:
        cues.append(StateCue.CONFUSION)
    if "can't stop" in lowered or "cannot stop" in lowered or "right now" in lowered:
        cues.append(StateCue.HIGH_URGE)
    if "thinking" in lowered or "over and over" in lowered:
        cues.append(StateCue.RUMINATION)

    urgency = Urgency.MEDIUM
    if any(phrase in lowered for phrase in ("about to", "right now", "can't stop", "cannot stop")):
        urgency = Urgency.HIGH
    elif len(lowered.strip()) < 15:
        urgency = Urgency.LOW

    mode_values = recent_modes or []
    if mode.value in mode_values:
        contact_modes = {
            SituationMode.WANT_TO_TEXT,
            SituationMode.MISS_THEM,
            SituationMode.WANT_CLOSURE,
        }
        if mode in contact_modes:
            patterns.append(HistoryPattern.REPEATED_CONTACT_URGE)
        if mode == SituationMode.CHECKING_PROFILE:
            patterns.append(HistoryPattern.REPEATED_PROFILE_CHECKING)
    if time_bucket == "late_night" and mode_values.count(mode.value) >= 2:
        patterns.append(HistoryPattern.LATE_NIGHT_PATTERN)
    if recent_protocol_ids and len(set(recent_protocol_ids[:3])) == 1:
        patterns.append(HistoryPattern.SAME_PROTOCOL_REPEATED)

    if not triggers:
        triggers.append(TriggerType.UNKNOWN)

    objective = OBJECTIVE_BY_MODE[mode]
    if mode == SituationMode.WANT_CLOSURE or any(
        phrase in lowered for phrase in ("need to ask why", "need closure", "why she", "why he")
    ):
        objective = ImmediateObjective.PREPARE_FOR_UNCERTAINTY
    elif any(phrase in lowered for phrase in ("tell her", "tell him", "exact message")):
        objective = ImmediateObjective.PROCESS_UNSENT_EXPRESSION
    elif any(
        phrase in lowered
        for phrase in ("with another", "losing control", "actually saw", "what it means")
    ):
        objective = ImmediateObjective.SEPARATE_FACT_FROM_ASSUMPTION
    if Constraint.NEEDS_SLEEP in selected_constraints:
        objective = ImmediateObjective.RETURN_TO_SLEEP
    elif Constraint.NEEDS_STUDY in selected_constraints:
        objective = ImmediateObjective.RETURN_TO_STUDY
    elif Constraint.NEEDS_WORK in selected_constraints:
        objective = ImmediateObjective.RETURN_TO_WORK
    elif Constraint.CURRENTLY_DRIVING in selected_constraints:
        objective = ImmediateObjective.LEAVE_UNSAFE_CONTEXT

    return LabelSet(
        mode=mode,
        objective=objective,
        triggers=list(dict.fromkeys(triggers))[:4],
        state_cues=list(dict.fromkeys(cues))[:4],
        urgency=urgency,
        history_patterns=list(dict.fromkeys(patterns))[:6],
        constraints=selected_constraints[:8],
    )
