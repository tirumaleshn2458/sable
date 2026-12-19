# Features

[Docs](../README.md) › Product

What a person can do in Sable, grouped by job. Each group points to the document that explains how it works.

## Describe the moment

- Write a short description of the moment, up to 500 characters, and make a few coarse choices: the kind of moment, where the person is, how private the place is, whether they are travelling and what comes next in their day.
- Onboarding records preferences and hard limits, and an adult gate. These shape every later answer. See [Accounts and sessions](../05-systems/accounts-and-sessions.md).

## Get three tasks

- The description is screened first. A failed, unavailable or unreadable check holds the request and no tasks are returned. See [Safety check](../05-systems/safety-check.md).
- Otherwise the person gets three short tasks, each small enough to start at once, with a positive line. See [Task generation](../05-systems/task-generation.md).
- A person can replace one task or regenerate the sequence. Tasks they rejected are passed back so the next answer avoids them.

## Write without sending

- A vault for writing things the person does not want to send.
- On the web, vault text stays on the device and is encrypted there. In the account-based flow, an entry saved when a task asks the person to write is stored with the account as plain text, and can be deleted. See [Data and privacy boundaries](../02-data/data-and-privacy.md).

## Accounts and history

- Sign in with email and password, Google or Apple. Email verification and password reset use tokens.
- Progress and history for signed-in accounts, with endpoints to delete one entry, all history, the vault or the whole account.

## Mobile app

- A native app with its own local database, calling the same API.

## Limits

- Crisis resources currently cover the United States only.
- Sable is not a chat, does not diagnose or treat, and does not replace professional support.

What is unfinished or limited is in [Known gaps](../known-gaps.md).
