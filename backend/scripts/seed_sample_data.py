#!/usr/bin/env python3
"""Insert a repeatable sample Sable account and intervention history.

Run from the repository root:
    python3 backend/scripts/seed_sample_data.py

Environment variables from the backend Settings class are respected. Command-line
arguments can override the MongoDB URI, database, sample email, and password.
"""

from __future__ import annotations

import argparse
import os
import asyncio
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from pymongo import AsyncMongoClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings  # noqa: E402
from app.core.security import hash_password, normalize_email  # noqa: E402

DEFAULT_EMAIL = "demo@example.com"
DEFAULT_PASSWORD = os.environ.get("SABLE_SEED_PASSWORD", "")
SAMPLE_MARKER = "sable-sample-data-v1"


def stable_id(kind: str, value: str) -> str:
    return uuid5(NAMESPACE_URL, f"{SAMPLE_MARKER}:{kind}:{value}").hex


def sample_tasks(index: int) -> list[dict[str, object]]:
    return [
        {
            "task_id": f"sample-{index}-interrupt",
            "slot": "interrupt",
            "title": "Put the phone out of reach",
            "instruction": "Place it in another room and take ten slow breaths.",
            "timer_seconds": 60,
            "replacement_allowed": True,
        },
        {
            "task_id": f"sample-{index}-process",
            "slot": "process",
            "title": "Name what you need",
            "instruction": "Write one sentence about what you hoped would happen.",
            "timer_seconds": None,
            "replacement_allowed": True,
        },
        {
            "task_id": f"sample-{index}-act",
            "slot": "act",
            "title": "Choose the next small action",
            "instruction": "Drink water, step outside, or message a trusted friend.",
            "timer_seconds": None,
            "replacement_allowed": True,
        },
    ]


async def seed(args: argparse.Namespace) -> None:
    settings = Settings(
        mongodb_uri=args.mongodb_uri or Settings().mongodb_uri,
        mongodb_database=args.database or Settings().mongodb_database,
    )
    if settings.app_env == "production" and not args.allow_production:
        raise RuntimeError("Refusing to seed APP_ENV=production without --allow-production")

    email = args.email.strip()
    normalized_email = normalize_email(email)
    client: AsyncMongoClient[dict[str, object]] = AsyncMongoClient(
        settings.mongodb_uri, serverSelectionTimeoutMS=3_000
    )
    try:
        await client.admin.command("ping")
        database = client[settings.mongodb_database]
        users = database.users
        profiles = database.profiles
        interactions = database.interactions
        metadata = database.session_metadata

        await users.create_index("email_normalized", unique=True)
        await users.create_index("profile_id", unique=True)
        await profiles.create_index("user_code_digest", unique=True)
        await interactions.create_index([("profile_id", 1), ("created_at", 1)])

        existing_user = await users.find_one({"email_normalized": normalized_email})
        user_id = (
            str(existing_user["_id"])
            if existing_user
            else stable_id("user", normalized_email)
        )
        profile_id = (
            str(existing_user["profile_id"])
            if existing_user and isinstance(existing_user.get("profile_id"), str)
            else stable_id("profile", normalized_email)
        )
        now = datetime.now(UTC)

        await profiles.update_one(
            {"_id": profile_id},
            {
                "$set": {
                    "age_confirmed": True,
                    "country_code": "US",
                    "updated_at": now,
                    "last_opened_at": now,
                    "session_count": 8,
                    "onboarding_complete": True,
                    "timezone": args.timezone,
                    "sample_marker": SAMPLE_MARKER,
                },
                "$setOnInsert": {
                    "user_code_digest": f"account:{stable_id('account', normalized_email)}",
                    "created_at": now - timedelta(days=45),
                },
            },
            upsert=True,
        )
        await users.update_one(
            {"email_normalized": normalized_email},
            {
                "$set": {
                    "email": email,
                    "password_hash": hash_password(args.password),
                    "profile_id": profile_id,
                    "role": "user",
                    "email_verified": True,
                    "updated_at": now,
                    "last_login_at": now,
                    "disabled_at": None,
                },
                "$setOnInsert": {"_id": user_id, "created_at": now - timedelta(days=45)},
                "$unset": {"sample_marker": ""},
            },
            upsert=True,
        )

        modes = [
            "want_to_text",
            "miss_them",
            "checking_profile",
            "saw_something",
            "want_to_text",
            "cannot_focus",
        ]
        for index, mode in enumerate(modes):
            session_id = stable_id("intervention", f"{normalized_email}:{index}")
            occurred_at = now - timedelta(days=(len(modes) - index) * 5)
            tasks = sample_tasks(index)
            statuses = {str(task["task_id"]): "completed" for task in tasks}
            completed = {task_id: True for task_id in statuses}
            task_entries = {
                str(tasks[1]["task_id"]): (
                    "I wanted reassurance, but contacting them would restart the cycle."
                )
            }
            response = {
                "session_id": session_id,
                "note": "The urge can be present without deciding what you do next.",
                "recognition": "A familiar trigger brought the urge back for a moment.",
                "tasks": tasks,
            }
            await interactions.update_one(
                {"_id": session_id},
                {
                    "$set": {
                        "profile_id": profile_id,
                        "kind": "intervention_session",
                        "created_at": occurred_at,
                        "updated_at": occurred_at + timedelta(minutes=8),
                        "sample_marker": SAMPLE_MARKER,
                        "payload": {
                            "status": "completed",
                            "response": response,
                            "request_context": {"mode": mode, "query": "Sample situation"},
                            "task_statuses": statuses,
                            "task_completed": completed,
                            "task_entries": task_entries,
                            "tasks_opened_at": occurred_at + timedelta(minutes=1),
                            "completed_at": occurred_at + timedelta(minutes=8),
                            "delay_elapsed_seconds": 60,
                        },
                    }
                },
                upsert=True,
            )
            await metadata.update_one(
                {"_id": stable_id("metadata", session_id)},
                {
                    "$set": {
                        "profile_id": profile_id,
                        "mode": mode,
                        "created_at": occurred_at + timedelta(minutes=8),
                        "completed_task_count": 3,
                        "skipped_task_count": 0,
                        "sample_marker": SAMPLE_MARKER,
                    }
                },
                upsert=True,
            )

        print(f"Seeded database: {settings.mongodb_database}")
        print(f"Sample login: {email}")
        print(f"Sample password: {args.password}")
        print(f"Profile ID: {profile_id}")
        print(f"Intervention history records: {len(modes)}")
    finally:
        await client.close()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Insert repeatable sample data into Sable MongoDB")
    parser.add_argument("--mongodb-uri", help="Override MONGODB_URI")
    parser.add_argument("--database", help="Override MONGODB_DATABASE")
    parser.add_argument("--email", default=DEFAULT_EMAIL)
    parser.add_argument("--password", default=DEFAULT_PASSWORD)
    parser.add_argument("--timezone", default="America/Chicago")
    parser.add_argument(
        "--allow-production",
        action="store_true",
        help="Explicitly allow seeding when APP_ENV=production",
    )
    args = parser.parse_args()
    if not args.password:
        parser.error("set --password or the SABLE_SEED_PASSWORD environment variable")
    return args


if __name__ == "__main__":
    asyncio.run(seed(parse_args()))
