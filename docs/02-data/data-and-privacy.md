# Data and privacy boundaries

[Docs](../README.md) › Data

## Goals

- The web vault, where a person writes things they do not want to send, stays on the device and is encrypted there.
- What reaches the server is limited to what task generation needs, and the person can delete it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../assets/readme/data-boundary-dark.svg">
  <img alt="Three columns: on the device, sent for a request, stored in MongoDB." src="../../assets/readme/data-boundary-light.svg" width="100%">
</picture>

## What lives where

| Data | Where | Notes |
| --- | --- | --- |
| Web vault text | Device only | Encrypted before it is written to browser storage. |
| Account vault entry (up to 3,000 characters) | MongoDB | Saved when a task asks the person to write. Stored as plain text with the account. Deleted by the vault or account deletion endpoints. |
| Local metrics | Device only | Stay in browser or app storage. |
| Situation text (up to 500 characters) | Sent to the safety endpoint and the generation prompt, then stored | Stored with the session and sequence records as the original input, and returned in the account's history. |
| Moment type and context choices | MongoDB | Where the person is, privacy, transport state, next responsibility. |
| Preference profile | MongoDB | The preferences the person selected, hard limits and writing preference. |
| Generated sequence | MongoDB | Action identifiers, the positive line, model and prompt version, validation result. |
| Account record | MongoDB | Email in normalized form, password hash, profile reference. |
| Sessions and refresh tokens | MongoDB | Opaque session identifiers. Refresh tokens are stored only as hashes. |

## What is logged

Generation writes diagnostic records with the request identifier, model, prompt version, latency, token counts, validation codes, and hashes of the prompt context and of each generated instruction. It does not write the situation text. Generated task text is logged only when a configuration switch turns it on, and the switch is off in the example configurations. The safety route does not log or store request bodies.

## Deletion

The API exposes endpoints to delete one history entry, the whole history, a sequence, a session, the vault record and all account data.

## Web vault encryption

Web vault text is encrypted with AES-GCM using a random key generated on the device. A second random key, also generated on the device, namespaces entries by profile. Neither key is derived only from a code or password the person types. Clearing site data removes the keys and can permanently destroy the vault.

## Legacy access code

An eight-digit code path still exists for development, testing and migration. The code is validated exactly and never logged. The server stores only a keyed hash of it, computed with HMAC-SHA256 and a secret value held in server configuration. It is lightweight access control, not strong authentication.

## Failure modes

| Failure | Effect |
| --- | --- |
| Server secret for the code hash is rotated | Existing code hashes become unreachable, so profiles need a lookup migration. |
| Session signing secret is rotated | All sessions and refresh cookies become invalid. |

## Limits and known gaps

- The situation text is sent to a third-party model provider as part of the generation prompt. The provider's own retention terms apply to it.
- The situation text and account vault entries are stored in plain form in the database.
- Local encryption protects stored records from casual inspection. It cannot protect against malicious code running in the same browser origin.
- Clearing site data is irreversible for the vault.
