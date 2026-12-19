from app.sable.models import ApprovedAction, FilterContext, Stage, WritingMode
from app.sable.quality import semantic_action_rejection_reasons

MOVEMENT_BLOCKS = {
    "short_walk": {"movement_all", "movement_walking"},
    "seated_stretch": {"movement_all", "movement_stretching"},
    "exercise_reentry": {"movement_all", "movement_exercise"},
}
SOCIAL_MECHANISMS = {"short_message", "short_call", "social_presence"}


def structured_context_ids(context: FilterContext) -> set[str]:
    session = context.session
    return {
        f"crisis:{session.crisis_type_id}",
        f"location:{session.location_id}",
        f"social:{session.social_setting_id}",
        f"trigger:{session.trigger_channel}",
        f"privacy:{context.privacy}",
        f"transport:{context.transport_state}",
    }


def action_rejection_reasons(
    action: ApprovedAction,
    context: FilterContext,
    stage: Stage | None = None,
) -> tuple[str, ...]:
    reasons: list[str] = []
    profile = context.profile
    session = context.session
    blocked = set(profile.blocked_ids)
    authorized = set(profile.authorized_mechanism_ids)
    affordances = set(session.explicit_affordance_ids)
    runtime = set(session.runtime_fact_ids)
    context_ids = structured_context_ids(context)

    if blocked.intersection(action.blocked_ids):
        reasons.append("blocked_id")
    if action.authorization_mode == "profile_required" and not set(
        action.required_authorization_ids
    ).issubset(authorized):
        reasons.append("authorization_missing")
    if action.authorization_mode == "current_activity":
        activity_id = session.current_activity.get("id")
        if (
            session.current_activity.get("trigger_related")
            or activity_id not in action.supported_activity_ids
        ):
            reasons.append("current_activity_mismatch")
    if action.authorization_mode == "next_responsibility":
        responsibility_id = session.next_responsibility.get("id")
        if responsibility_id not in action.supported_responsibility_ids:
            reasons.append("responsibility_mismatch")
    if not set(action.required_affordance_ids).issubset(affordances):
        reasons.append("missing_affordance")
    if not set(action.required_runtime_fact_ids).issubset(runtime):
        reasons.append("missing_runtime_fact")
    if not set(action.required_context_ids).issubset(context_ids):
        reasons.append("context_mismatch")
    if action.required_any_context_ids and not set(
        action.required_any_context_ids
    ).intersection(context_ids):
        reasons.append("context_mismatch")
    if session.trigger_channel in action.blocked_trigger_channels:
        reasons.append("trigger_conflict")
    if session.trigger_visibility not in action.allowed_trigger_visibility:
        reasons.append("trigger_visibility")
    if context.privacy not in action.allowed_privacy:
        reasons.append("privacy")
    if context.transport_state not in action.allowed_transport_states:
        reasons.append("transport")
    if MOVEMENT_BLOCKS.get(action.mechanism_id, set()).intersection(blocked):
        reasons.append("movement")
    if action.mechanism_id in SOCIAL_MECHANISMS and "people_all" in blocked:
        reasons.append("social")
    if action.estimated_duration_seconds > profile.preferred_duration.maximum_seconds:
        reasons.append("duration")
    if action.setup_seconds > 60 and "setup_preparation" in blocked:
        reasons.append("setup")
    if action.step_count > 2 and "setup_multiple_steps" in blocked:
        reasons.append("step_count")
    if action.action_id in context.history.disliked_action_ids:
        reasons.append("disliked")
    if not action.observable_completion:
        reasons.append("completion_not_observable")
    if stage is not None and stage not in action.eligible_stages:
        reasons.append("wrong_stage")
    reasons.extend(_writing_reasons(action, context))
    reasons.extend(semantic_action_rejection_reasons(action))
    return tuple(dict.fromkeys(reasons))


def _writing_reasons(action: ApprovedAction, context: FilterContext) -> list[str]:
    writing = action.writing
    if writing.mode == WritingMode.NONE:
        return []
    profile = context.profile
    reasons: list[str] = []
    if writing.scope == "personal":
        if profile.personal_writing_blocked:
            reasons.append("personal_writing_blocked")
        if writing.type_id not in profile.personal_writing_authorization_ids:
            reasons.append("writing_type_not_authorized")
        if context.privacy == "public" and writing.purpose in {
            "reflection",
            "unsent_message",
        }:
            reasons.append("public_personal_writing")
    if writing.scope == "responsibility" and not profile.responsibility_writing_allowed:
        reasons.append("responsibility_writing_blocked")
    surface = profile.preferred_writing_surface
    if writing.mode == WritingMode.DIGITAL_ONLY and surface != "typing":
        reasons.append("typing_surface_unavailable")
    if writing.mode == WritingMode.HANDWRITING_ONLY and surface != "paper":
        reasons.append("paper_surface_unavailable")
    if writing.mode == WritingMode.PAPER_OPTIONAL_DIGITAL and surface != "either":
        reasons.append("paper_surface_unavailable")
    if context.session.trigger_channel in {
        "message",
        "email",
        "call",
        "voice_note",
        "social_media",
    } and writing.purpose in {"reflection", "unsent_message"}:
        reasons.append("trigger_writing_conflict")
    if Stage.RESET in action.eligible_stages:
        reasons.append("writing_not_reset")
    return reasons


def filter_actions(
    actions: tuple[ApprovedAction, ...],
    context: FilterContext,
) -> dict[Stage, list[ApprovedAction]]:
    return {
        stage: [
            action for action in actions if not action_rejection_reasons(action, context, stage)
        ]
        for stage in Stage
    }
