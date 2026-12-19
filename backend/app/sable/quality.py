import re

from app.sable.models import (
    ApprovedAction,
    MeaningfulOutcomeType,
    Stage,
)

INTERFACE_PATTERN = re.compile(
    r"\b(sable|this plan|the plan|plan screen|keep(?:ing)? the plan visible|"
    r"reset,? shift,? and forward|stage labels?|task cards?|checkbox(?:es)?)\b",
    re.I,
)
PLACEHOLDER_PATTERN = re.compile(
    r"\{[^{}]+\}|\b(confirmed (?:next |work |study |shopping |travel |exercise |"
    r"household )?responsibility|first concrete part|next useful step|current activity|"
    r"suitable location|next responsibility)\b",
    re.I,
)
MEANINGLESS_POSTURE_PATTERN = re.compile(
    r"^\s*(rest (?:both |your )?(?:hands?|arms?)|sit quietly|sit still|stand still|"
    r"hold (?:an?|the|your)|keep holding|maintain (?:this|the) position|"
    r"open (?:both |your )?hands?|place (?:both |your )?hands?)\b",
    re.I,
)
PURE_OBSERVATION_PATTERN = re.compile(
    r"^\s*(look(?: at)?|observe|watch|read (?:the )?(?:labels?|screen|plan|task card))\b",
    re.I,
)
COUNT_OR_WAIT_PATTERN = re.compile(r"^\s*(count|wait|remain still)\b", re.I)
MOVEMENT_ONLY_PATTERN = re.compile(
    r"^\s*(rest|sit|stand|hold|keep|turn|raise|lower|open (?:both |your )?hands?|"
    r"place (?:both |your )?hands?|walk|stretch)\b",
    re.I,
)
USEFUL_COMPLETION_PATTERN = re.compile(
    r"\b(less tense|less rushed|slower|outside|no longer|changed|reached|playing|"
    r"complete|completed|saved|chosen|fixed|identified|documented|active|enabled|"
    r"scheduled|set for|ready to use|looser|more comfortable|easier|settled|steady|"
    r"relaxed|released|unclenched|supported|new spot|different spot|in place|"
    r"in your basket|confirmed|can explain|started|finished)\b",
    re.I,
)


def semantic_text_rejection_reasons(
    instruction: str,
    done_when: str,
    meaningful_outcome_type: MeaningfulOutcomeType = MeaningfulOutcomeType.PRACTICAL_RESULT,
) -> tuple[str, ...]:
    reasons: list[str] = []
    text = f"{instruction} {done_when}"
    if INTERFACE_PATTERN.search(text):
        reasons.append("app_centered_instruction")
    if PLACEHOLDER_PATTERN.search(text):
        reasons.append("generic_placeholder")
    if MEANINGLESS_POSTURE_PATTERN.search(instruction):
        reasons.append("meaningless_posture")
    if (
        PURE_OBSERVATION_PATTERN.search(instruction)
        and meaningful_outcome_type != MeaningfulOutcomeType.ENTERTAINMENT_STARTED
    ):
        reasons.append("pure_observation")
    if COUNT_OR_WAIT_PATTERN.search(instruction):
        reasons.append("passive_counting_or_waiting")
    if MOVEMENT_ONLY_PATTERN.search(instruction) and not USEFUL_COMPLETION_PATTERN.search(
        done_when
    ):
        reasons.append("completion_restates_movement")
    return tuple(dict.fromkeys(reasons))


def semantic_action_rejection_reasons(action: ApprovedAction) -> tuple[str, ...]:
    reasons: list[str] = []
    if action.self_referential:
        reasons.append("self_referential")
    if action.contains_placeholder:
        reasons.append("contains_placeholder")
    if not getattr(action, "meaningful_outcome_type", None):
        reasons.append("meaningful_outcome_missing")
    reasons.extend(
        semantic_text_rejection_reasons(
            action.instruction,
            action.done_when,
            action.meaningful_outcome_type,
        )
    )
    if not action.creates_state_ids:
        reasons.append("useful_state_missing")
    return tuple(dict.fromkeys(reasons))


def semantic_sequence_rejection_reasons(
    actions: tuple[ApprovedAction, ApprovedAction, ApprovedAction],
) -> tuple[str, ...]:
    reasons = [reason for action in actions for reason in semantic_action_rejection_reasons(action)]
    reset, shift, forward = actions
    if Stage.RESET not in reset.eligible_stages or reset.meaningful_outcome_type not in {
        MeaningfulOutcomeType.PHYSICAL_COMFORT,
        MeaningfulOutcomeType.LOCATION_CHANGE,
        MeaningfulOutcomeType.PRACTICAL_RESULT,
    }:
        reasons.append("reset_has_no_useful_state")
    if Stage.SHIFT not in shift.eligible_stages or shift.meaningful_outcome_type not in {
        MeaningfulOutcomeType.LOCATION_CHANGE,
        MeaningfulOutcomeType.ACTIVITY_STARTED,
        MeaningfulOutcomeType.PHYSICAL_COMFORT,
        MeaningfulOutcomeType.PRACTICAL_RESULT,
        MeaningfulOutcomeType.CREATIVE_RESULT,
        MeaningfulOutcomeType.SOCIAL_CONNECTION,
        MeaningfulOutcomeType.ENTERTAINMENT_STARTED,
    }:
        reasons.append("shift_has_no_real_change")
    if Stage.FORWARD not in forward.eligible_stages or forward.meaningful_outcome_type not in {
        MeaningfulOutcomeType.ACTIVITY_STARTED,
        MeaningfulOutcomeType.RESPONSIBILITY_PROGRESS,
        MeaningfulOutcomeType.PRACTICAL_RESULT,
        MeaningfulOutcomeType.CREATIVE_RESULT,
        MeaningfulOutcomeType.SOCIAL_CONNECTION,
        MeaningfulOutcomeType.ENTERTAINMENT_STARTED,
    }:
        reasons.append("forward_has_no_useful_outcome")
    if not set(reset.creates_state_ids).intersection(shift.starts_from_state_ids):
        reasons.append("reset_shift_state_disconnected")
    if not set(shift.creates_state_ids).intersection(forward.starts_from_state_ids):
        reasons.append("shift_forward_state_disconnected")
    return tuple(dict.fromkeys(reasons))
