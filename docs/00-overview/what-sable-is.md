# What Sable is

[Docs](../README.md) › Overview

## Summary

Sable is a private, single-session website and mobile app for the moment before someone contacts an ex or does something they may regret. The person describes the moment in a sentence, and Sable returns three short tasks to do instead. It is not a chat interface, and it does not present itself as clinical care.

## What it does

- Takes a short description of the moment, plus a few coarse choices such as where the person is.
- Screens the description for safety before anything else happens. See [Safety check](../05-systems/safety-check.md).
- Returns three tasks, each small enough to start immediately. See [Task generation](../05-systems/task-generation.md).
- Offers a vault for writing things the person does not want to send. In the web app it stays on the device. In the account-based flow it is saved to the person's account. See [Data and privacy boundaries](../02-data/data-and-privacy.md).
- Keeps progress and history for signed-in accounts. See [Accounts and sessions](../05-systems/accounts-and-sessions.md).

## What it does not do

- It does not hold a conversation.
- It does not diagnose, treat or replace professional support.
- It does not share the person's writing with anyone else. Entries are tied to one account and can be deleted.

## Surfaces

| Surface | Stack |
| --- | --- |
| Web app | React, TypeScript, Vite |
| Mobile app | React Native, TypeScript, local SQLite storage, secure keychain |
| API | FastAPI, Pydantic, MongoDB |

## Status

The pilot build works end to end. A larger production build, with accounts, durable history and further hardening, is in progress. See [Known gaps](../known-gaps.md).
