# System architecture

[Docs](../README.md) › Architecture

## Goals

- Keep what is sent to the server small, and keep the vault off it entirely.
- Use one small API with no microservices.
- Behave the same way locally and in production, so the browser always calls relative API paths.

## Diagram

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../assets/readme/architecture-dark.svg">
  <img alt="System architecture. The web app and the mobile app call one FastAPI service, which stores data in MongoDB and reaches a language model through a provider layer." src="../../assets/readme/architecture-light.svg" width="100%">
</picture>

## Deployable units

| Unit | Role |
| --- | --- |
| Web frontend | Single-page app. Holds the vault and local metrics in browser storage and calls the API. |
| Mobile app | Native app with its own local database. Calls the same API. |
| Backend | One FastAPI service. Handles accounts, safety screening, task generation and history. |

The backend uses MongoDB for accounts, sessions and metadata. It reaches a language model only through a provider layer chosen by configuration.

## Request path

1. The client runs a local safety check on the text.
2. The client sends the situation text to the safety endpoint, which classifies it and returns a result.
3. If the result allows it, the client sends the text and the coarse context to the generation endpoint: the moment type, where the person is, the next responsibility, a compiled preference profile and a bounded history of recent tasks.
4. The backend builds a prompt, calls the provider, validates the answer and returns three tasks. See [Task generation](../05-systems/task-generation.md).
5. The session, the three tasks and the outcome are stored against the account. See [Data and privacy boundaries](../02-data/data-and-privacy.md).

## Runtime modes

| Mode | Frontend | Generation |
| --- | --- | --- |
| Development | Separate Vite and API servers. The dev server proxies API paths. | Deterministic mock responses by default. A local Claude terminal session or the Anthropic API can be selected instead. |
| Pilot | Vite build served by the API on one port, exposed through a tunnel. | OpenAI provider. |
| Production | Static frontend on a static host with an external rewrite for API paths. API on a container host. Managed MongoDB. | OpenAI provider. |

Pilot and production refuse to start unless the OpenAI provider is selected.

## Request protections

- A maximum request body of 16 KiB.
- Explicit allowed origins and, in production, an allowed host list.
- Security headers on every response, and no-store caching on API responses.
- Per-profile rate limits on the safety, context and generation endpoints.
- Errors are sanitized before they leave the API.

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Safety provider fails or returns malformed output | Treated as a failed check. Generation does not proceed. See [Safety fails closed](../04-decisions/002-safety-fails-closed.md). |
| Generation provider fails or returns invalid tasks | The API returns a failure response, not a partial set. |
| Database unavailable | Requests that need accounts fail. The local vault keeps working in the browser. |

## Limits and known gaps

See [Known gaps](../known-gaps.md). The rate limiter is held in memory, so it is correct only for a single API process.
