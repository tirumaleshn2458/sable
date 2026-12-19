import re
from typing import Literal

from app.sable.models import ExtractedSessionContext, GenerateSequenceRequest, TriggerChannel
from app.sable.responsibilities import canonical_responsibility_type

CHANNEL_PATTERNS: tuple[tuple[TriggerChannel, re.Pattern[str]], ...] = (
    (
        "social_media",
        re.compile(r"\b(instagram|facebook|tiktok|snapchat|profile|story|reel|feed)\b", re.I),
    ),
    ("email", re.compile(r"\b(email|inbox)\b", re.I)),
    ("voice_note", re.compile(r"\b(voice note|voicemail)\b", re.I)),
    ("call", re.compile(r"\b(call|called|phone call)\b", re.I)),
    ("message", re.compile(r"\b(text|message|dm|chat|reply|read receipt)\b", re.I)),
    ("photo", re.compile(r"\b(photo|picture|gallery|image)\b", re.I)),
    ("video", re.compile(r"\b(video|clip)\b", re.I)),
    ("music", re.compile(r"\b(song|music|playlist)\b", re.I)),
    ("audio", re.compile(r"\b(podcast|audiobook|audio)\b", re.I)),
    ("in_person", re.compile(r"\b(saw them|near me|in front of me|same room)\b", re.I)),
    ("location", re.compile(r"\b(place|restaurant|street|house) reminded\b", re.I)),
    ("memory", re.compile(r"\b(memory|remembered|reminded me)\b", re.I)),
)
EXPLICIT_WRITING = re.compile(r"\b(report|essay|paper|assignment|writing|notes?)\b", re.I)


def extract_session_context(payload: GenerateSequenceRequest) -> ExtractedSessionContext:
    text = payload.pain_text or ""
    channel: TriggerChannel = "unknown"
    for candidate, pattern in CHANNEL_PATTERNS:
        if pattern.search(text):
            channel = candidate
            break
    visibility: Literal["visible", "not_visible", "uncertain"] = (
        "uncertain" if channel == "in_person" else "not_visible"
    )
    runtime_facts = set(payload.runtime_fact_ids)
    responsibility = payload.next_responsibility
    responsibility_label = (
        responsibility.description or responsibility.label if responsibility else None
    )
    if (
        responsibility_label
        and EXPLICIT_WRITING.search(responsibility_label)
    ):
        runtime_facts.add("responsibility_writing_confirmed")
    if visibility == "visible":
        runtime_facts.add("visible_trigger_confirmed")
    responsibility_type = (
        canonical_responsibility_type(responsibility) if responsibility is not None else None
    )
    responsibility_source_type = (
        responsibility.type
        or responsibility.responsibility_type
        or responsibility.id
        if responsibility
        else None
    )
    return ExtractedSessionContext(
        crisis_type_id=payload.crisis_type_id,
        pain_text=payload.pain_text,
        location_id=payload.location_id,
        custom_location_label=payload.custom_location_label,
        social_setting_id=payload.social_setting_id,
        trigger_channel=channel,
        trigger_visibility=visibility,
        current_activity={
            "id": payload.current_activity_id,
            "trigger_related": False,
        },
        follow_up_context=payload.follow_up_context,
        responsibility_selection_id=payload.responsibility_selection_id,
        next_responsibility={
            "id": responsibility_type,
            "source_id": responsibility_source_type,
            "label": responsibility_label,
            "responsibility_type": responsibility_type,
            "actionable_part": (
                responsibility.description or responsibility.actionable_part
                if responsibility
                else None
            ),
        },
        explicit_affordance_ids=sorted(set(payload.confirmed_affordance_ids)),
        runtime_fact_ids=sorted(runtime_facts),
    )
