from dataclasses import dataclass

from app.sable.models import FilterContext, RenderedTask

RECENT_TASK_AVOID_LIMIT = 6

MOMENT_CONTEXT = {
    "miss_them": "The user misses someone connected to the breakup.",
    "want_to_contact": "The user feels an urge to contact the triggering person.",
    "saw_something": "The user saw something emotionally triggering.",
    "feel_replaced": "The user is reacting to feeling replaced.",
    "reminded": "Something reminded the user of the relationship.",
    "fight": "The user is reacting to a recent disagreement.",
    "feel_alone": "The user is having a moment of loneliness.",
    "other": "The user selected another breakup-related moment.",
}

LOCATION_CONTEXT = {
    "home": "The user is at home.",
    "work": "The user is at work.",
    "campus": "The user is on a campus.",
    "store": "The user is in a store.",
    "cafe": "The user is in a cafe.",
    "gym": "The user is at a gym.",
    "bus": "The user is on a bus.",
    "train": "The user is on a train.",
    "car_passenger": "The user is a passenger in a car.",
    "outside": "The user is outside.",
    "travel": "The user is travelling and may be driving.",
}

SOCIAL_CONTEXT = {
    "alone": "The user is alone.",
    "friend": "The user is with a friend.",
    "family": "The user is with family.",
    "coworkers": "The user is with coworkers.",
    "classmates": "The user is with classmates.",
    "people_nearby": "Other people are nearby.",
}

TRIGGER_CONTEXT = {
    "social_media": "The trigger came through social media.",
    "message": "The trigger involved a message.",
    "email": "The trigger involved an email.",
    "call": "The trigger involved a call.",
    "voice_note": "The trigger involved a voice note.",
    "photo": "The trigger involved a photo.",
    "video": "The trigger involved a video.",
    "music": "The trigger involved music.",
    "audio": "The trigger involved audio.",
    "in_person": "The triggering person may be physically nearby.",
    "location": "A location triggered the moment.",
    "object": "An object triggered the moment.",
    "memory": "A memory triggered the moment.",
}

RESOURCE_CONTEXT = {
    "reading_material_confirmed": "Reading material is confirmed available.",
    "coding_project_confirmed": "An existing coding project is confirmed available.",
    "drawing_in_progress_confirmed": "A drawing in progress is confirmed available.",
    "pet_present_confirmed": "The user's pet is confirmed present.",
    "meal_in_progress_confirmed": "A meal already in progress is confirmed available.",
    "mobile_game_confirmed": "A familiar mobile game is confirmed available.",
    "safe_indoor_walk_confirmed": "A safe indoor walking route is confirmed available.",
    "mobile_puzzle_available": "A familiar mobile puzzle is confirmed available.",
}

RESPONSIBILITY_LABELS = {
    "work": "work",
    "study": "studying",
    "shopping": "shopping",
    "exercise": "exercise",
    "travel": "travel",
    "household_task": "a household task",
    "personal_task": "a personal task",
    "other_responsibility": "another responsibility",
    "report_or_assignment": "a report or assignment",
    "studying": "studying",
    "work_document": "a work document",
    "shift_or_job_duty": "a work duty",
    "workout": "a workout",
    "appointment_preparation": "appointment preparation",
    "travel_continuation": "travel",
}

LEGACY_PREFERENCE_TEXT = {
    "movement_short_walk": "The user is comfortable taking a short walk.",
    "movement_long_walk": "The user is comfortable taking a longer walk.",
    "movement_indoor_walk": "The user is comfortable walking indoors.",
    "movement_stretching": "The user sometimes finds stretching helpful.",
    "movement_light_exercise": "The user is comfortable with light exercise.",
    "movement_full_exercise": "The user is comfortable with a full workout.",
    "music_listening": "The user sometimes finds listening to music helpful.",
    "music_familiar": "The user sometimes finds listening to familiar music helpful.",
    "reading_short": "The user sometimes finds short reading helpful.",
    "gaming_mobile": "The user sometimes enjoys mobile games.",
    "gaming_puzzle": "The user sometimes enjoys puzzle games.",
    "cooking_quick_meals": "The user is comfortable making a quick meal.",
    "coding_problem_solving": "The user sometimes enjoys coding or problem-solving.",
    "drawing_sketching": "The user sometimes enjoys sketching.",
    "pets_feeding": "The user is comfortable doing a normal pet-care task.",
    "spiritual_silent_prayer": "The user is comfortable with silent prayer.",
    "spiritual_quiet_sitting": "The user is comfortable with quiet sitting.",
}

LEGACY_HARD_LIMIT_TEXT = {
    "breathing_tasks": "Do not suggest breathing exercises.",
    "movement_all": "Do not suggest movement or exercise.",
    "movement_standing": "Do not suggest standing.",
    "movement_walking": "Do not suggest walking.",
    "movement_stretching": "Do not suggest stretching.",
    "movement_exercise": "Do not suggest exercise or a workout.",
    "writing_all": "Do not suggest writing.",
    "writing_emotional": "Do not suggest emotional writing.",
    "writing_typing": "Do not suggest typing.",
    "writing_handwriting": "Do not suggest handwriting.",
    "audio_music": "Do not suggest music.",
    "audio_all": "Do not suggest audio activities.",
    "music_all": "Do not suggest music.",
    "people_all": "Do not suggest involving another person.",
    "calls": "Do not suggest phone calls.",
    "messages": "Do not suggest messaging another person.",
    "spiritual_all": "Do not suggest spiritual activities.",
    "extra_screens": "Do not suggest additional screen or phone activities.",
    "waiting": "Do not suggest waiting as a task.",
    "cooking": "Do not suggest cooking.",
    "cleaning": "Do not suggest cleaning.",
    "setup_preparation": "Do not suggest tasks that require preparation or setup.",
    "setup_multiple_steps": "Do not suggest tasks with multiple setup steps.",
}


@dataclass(frozen=True)
class PromptContext:
    what_happened: str | None
    moment_type: str
    current_situation: tuple[str, ...]
    optional_user_preferences: tuple[str, ...]
    selected_positive_preferences: tuple[dict[str, str], ...]
    selected_context: tuple[dict[str, str], ...]
    selected_exclusion_ids: tuple[str, ...]
    hard_user_limits: tuple[str, ...]
    recent_tasks_to_avoid: tuple[str, ...]
    confirmed_available_resources: tuple[str, ...]
    resolved_context: dict[str, object] | None = None

    def as_model_input(self) -> dict[str, object]:
        return {
            "WHAT HAPPENED": self.what_happened,
            "MOMENT TYPE": self.moment_type,
            "CURRENT SITUATION": list(self.current_situation),
            "OPTIONAL USER PREFERENCES": list(self.optional_user_preferences),
            "SELECTED POSITIVE PREFERENCES": list(self.selected_positive_preferences),
            "SELECTED CONTEXT": list(self.selected_context),
            "SELECTED EXCLUSION IDS": list(self.selected_exclusion_ids),
            "HARD USER LIMITS": list(self.hard_user_limits),
            "RECENT TASKS TO AVOID": list(self.recent_tasks_to_avoid),
            "CONFIRMED AVAILABLE RESOURCES": list(self.confirmed_available_resources),
            # Stable IDs only. The model receives the resolved relationships
            # rather than an unstructured preference dump.
            "RESOLVED CONTEXT": self.resolved_context,
        }


def _clean(value: str, maximum: int = 220) -> str:
    return " ".join(value.strip().split())[:maximum]


def _dedupe(values: list[str]) -> tuple[str, ...]:
    return tuple(dict.fromkeys(value for value in values if value))


def _optional_preferences(context: FilterContext) -> tuple[str, ...]:
    profile = context.profile
    values = [_clean(item, 160) for item in profile.optional_preferences if item.strip()]
    if not values:
        values.extend(
            sentence
            for item in profile.authorized_mechanism_ids
            if (sentence := LEGACY_PREFERENCE_TEXT.get(item)) is not None
        )
    if profile.preferred_writing_surface != "none":
        surface = {
            "paper": "writing on paper",
            "typing": "typing",
            "either": "either paper or typing",
        }[profile.preferred_writing_surface]
        values.append(f"If writing naturally fits, the user prefers {surface}.")
    return _dedupe(values)


def hard_limit_sentences(context: FilterContext) -> tuple[str, ...]:
    profile = context.profile
    values = [_clean(item, 160) for item in profile.hard_limits if item.strip()]
    if not values:
        values.extend(
            sentence
            for item in profile.blocked_ids
            if (sentence := LEGACY_HARD_LIMIT_TEXT.get(item)) is not None
        )
    if profile.personal_writing_blocked:
        values.append("Do not suggest personal writing.")
    if not profile.responsibility_writing_allowed:
        values.append("Do not suggest writing for the user's responsibility.")
    return _dedupe(values)


def _duration_sentence(maximum_seconds: int) -> str:
    if maximum_seconds < 60:
        return f"The full plan must take no more than {maximum_seconds} seconds."
    minutes = maximum_seconds / 60
    return f"The full plan must take no more than {minutes:g} minutes."


def _responsibility(context: FilterContext) -> str | None:
    responsibility = context.session.next_responsibility
    source_type = responsibility.get("source_id") or responsibility.get(
        "responsibility_type"
    )
    if not isinstance(source_type, str) or source_type not in RESPONSIBILITY_LABELS:
        return None
    label = RESPONSIBILITY_LABELS[source_type]
    description = responsibility.get("actionable_part") or responsibility.get("label")
    if isinstance(description, str) and description.strip():
        return f"The user's next responsibility is {label}: {_clean(description, 120)}."
    return (
        f"The user selected {label} as the next responsibility but did not name "
        "a specific part."
    )


def build_prompt_context(
    context: FilterContext,
    avoided_tasks: tuple[RenderedTask, ...] = (),
) -> PromptContext:
    session = context.session
    current: list[str] = []
    location = LOCATION_CONTEXT.get(session.location_id or "")
    if session.location_id == "other" and session.custom_location_label:
        location = f"The user is at {_clean(session.custom_location_label, 60)}."
    if location:
        current.append(location)
    social = SOCIAL_CONTEXT.get(session.social_setting_id or "")
    if social:
        current.append(social)
    if context.privacy == "private":
        current.append("The user has privacy.")
    elif context.privacy == "public":
        current.append("The user is in a public or non-private setting.")
    if context.transport_state == "moving":
        current.append("The user is in moving transport and is not confirmed as the driver.")
    elif context.transport_state == "waiting":
        current.append("The user is waiting during travel.")
    elif context.transport_state == "stopped":
        current.append("The user's travel is currently stopped.")
    trigger = TRIGGER_CONTEXT.get(session.trigger_channel)
    if trigger:
        current.append(trigger)
    current.extend(
        _clean(item, 160)
        for item in context.profile.background_context
        if item.strip()
    )
    responsibility = _responsibility(context)
    if responsibility:
        current.append(responsibility)
    follow_up = getattr(session, "follow_up_context", None)
    if isinstance(follow_up, str) and follow_up.strip():
        current.append(f"The user supplied this requested detail: {_clean(follow_up, 120)}.")
    current.append(_duration_sentence(context.profile.preferred_duration.maximum_seconds))

    resources = _dedupe(
        [
            sentence
            for item in (*session.explicit_affordance_ids, *session.runtime_fact_ids)
            if item != "sable_phone_available"
            if (sentence := RESOURCE_CONTEXT.get(item)) is not None
        ]
    )
    recent = _dedupe(
        [
            *(
                f"Recently shown: {_clean(item.instruction, 160)}"
                for item in context.history.recent_tasks
            ),
            *(
                f"Recently rejected: {_clean(task.instruction, 160)}"
                for task in avoided_tasks
            ),
        ]
    )[-RECENT_TASK_AVOID_LIMIT:]
    # Preserve the user's submitted wording exactly. Pydantic already enforces
    # the length bound and non-whitespace requirement at the API boundary.
    pain_text = session.pain_text
    return PromptContext(
        resolved_context=(
            context.resolved_context.model_dump(by_alias=False)
            if context.resolved_context is not None
            else None
        ),
        what_happened=pain_text,
        moment_type=MOMENT_CONTEXT.get(
            session.crisis_type_id,
            "The user selected a breakup-related moment.",
        ),
        current_situation=_dedupe(current),
        optional_user_preferences=_optional_preferences(context),
        selected_positive_preferences=tuple(
            {"id": item.id, "meaning": _clean(item.meaning, 160)}
            for item in context.profile.selected_positive_preferences
        ),
        selected_context=tuple(
            {"id": item.id, "meaning": _clean(item.meaning, 160)}
            for item in context.profile.selected_context
        ),
        selected_exclusion_ids=_dedupe(context.profile.selected_exclusion_ids),
        hard_user_limits=hard_limit_sentences(context),
        recent_tasks_to_avoid=recent,
        confirmed_available_resources=resources,
    )
