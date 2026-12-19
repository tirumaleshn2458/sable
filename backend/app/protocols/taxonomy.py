from enum import StrEnum


class SituationMode(StrEnum):
    WANT_TO_TEXT = "want_to_text"
    MISS_THEM = "miss_them"
    SAW_SOMETHING = "saw_something"
    REMINDED_OF_THEM = "reminded_of_them"
    CHECKING_PROFILE = "checking_profile"
    ANGRY_RESPONSE = "angry_response"
    WANT_CLOSURE = "want_closure"
    CANNOT_FOCUS = "cannot_focus"
    OTHER = "other"


class ImmediateObjective(StrEnum):
    PREVENT_CONTACT = "prevent_contact"
    DELAY_DECISION = "delay_decision"
    STOP_PROFILE_CHECKING = "stop_profile_checking"
    HANDLE_TRIGGER = "handle_trigger"
    REDUCE_IMPULSIVE_RESPONSE = "reduce_impulsive_response"
    SEPARATE_FACT_FROM_ASSUMPTION = "separate_fact_from_assumption"
    RETURN_TO_SLEEP = "return_to_sleep"
    RETURN_TO_WORK = "return_to_work"
    RETURN_TO_STUDY = "return_to_study"
    LEAVE_UNSAFE_CONTEXT = "leave_unsafe_context"
    PROCESS_UNSENT_EXPRESSION = "process_unsent_expression"
    PREPARE_FOR_UNCERTAINTY = "prepare_for_uncertainty"


class TriggerType(StrEnum):
    LATE_NIGHT = "late_night"
    SOCIAL_MEDIA = "social_media"
    SONG_OR_MEMORY = "song_or_memory"
    LONELINESS = "loneliness"
    ANGER = "anger"
    JEALOUSY = "jealousy"
    UNEXPECTED_CONTACT = "unexpected_contact"
    ANNIVERSARY_OR_DATE = "anniversary_or_date"
    PHYSICAL_PROXIMITY = "physical_proximity"
    UNKNOWN = "unknown"


class StateCue(StrEnum):
    LONELINESS = "loneliness"
    ANGER = "anger"
    SADNESS = "sadness"
    CONFUSION = "confusion"
    HIGH_URGE = "high_urge"
    RUMINATION = "rumination"
    UNCERTAINTY = "uncertainty"
    OVERWHELM = "overwhelm"


class Urgency(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class HistoryPattern(StrEnum):
    REPEATED_CONTACT_URGE = "repeated_contact_urge"
    REPEATED_PROFILE_CHECKING = "repeated_profile_checking"
    LATE_NIGHT_PATTERN = "late_night_pattern"
    SAME_TRIGGER_REPEATED = "same_trigger_repeated"
    SAME_PROTOCOL_REPEATED = "same_protocol_repeated"
    HUMAN_TASK_REPEATEDLY_SKIPPED = "human_task_repeatedly_skipped"
    WRITING_TASK_HELPFUL = "writing_task_helpful"
    SHORT_TASK_PREFERRED = "short_task_preferred"
    RETURN_AFTER_LONG_GAP = "return_after_long_gap"
    INCREASING_USAGE = "increasing_usage"
    DECREASING_USAGE = "decreasing_usage"


class Constraint(StrEnum):
    DIGITAL_ONLY = "digital_only"
    LIMITED_TIME = "limited_time"
    PUBLIC_ENVIRONMENT = "public_environment"
    NEEDS_SLEEP = "needs_sleep"
    NEEDS_WORK = "needs_work"
    NEEDS_STUDY = "needs_study"
    CURRENTLY_DRIVING = "currently_driving"
    BEEN_DRINKING = "been_drinking"
    HUMAN_SUPPORT_OKAY = "human_support_okay"


class TaskType(StrEnum):
    ACTION = "action"
    SHORT_TEXT = "short_text"
    LONG_TEXT = "long_text"
    UNSENT_MESSAGE = "unsent_message"
    LIST_BUILDER = "list_builder"
    SINGLE_SELECT = "single_select"
    MULTI_SELECT = "multi_select"
    TIMER = "timer"
    URGE_SCALE = "urge_scale"
    IF_THEN_PLAN = "if_then_plan"
    DIGITAL_REMINDER = "digital_reminder"
    RECONSIDER_TIME = "reconsider_time"
    HUMAN_OR_DIGITAL_CHOICE = "human_or_digital_choice"
