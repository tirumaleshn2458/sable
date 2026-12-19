<div align="center">

# Sable

### How a private, single-session intervention app was designed, built and secured

**Describe the moment. Get three small things to do instead.**

For the moment before contacting an ex or doing something regrettable<br/>
Safety check first · three validated tasks · a vault that stays on the device

<br/>

<a href="docs/00-overview/tech-stack.md">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/built-with-dark.svg">
  <img alt="Technologies used: React, TypeScript, Vite, React Native, SQLite, Python, FastAPI, Pydantic, SMTP, MongoDB, OpenAI, Vercel, Railway, ngrok, pytest, Vitest, Playwright, Jest, ruff, mypy, ESLint" src="assets/readme/built-with-light.svg" width="100%">
</picture>
</a>

<sub>Status: pilot build works end to end &nbsp;·&nbsp; Code: MIT &nbsp;·&nbsp; Docs: CC BY 4.0 &nbsp;·&nbsp; <a href="docs/known-gaps.md">Known gaps</a></sub>

</div>

---

## <img src="assets/icons/lightbulb.svg" width="22" height="22" align="top"> What this is

Sable is a private, single-session website and mobile app for the moment before someone contacts an ex or does something they may regret. The person describes the moment in a sentence, and Sable returns three short tasks to do instead. It is not a chat interface, and it does not present itself as clinical care.

This repository holds the web app, the React Native mobile app and the FastAPI service behind them. The documentation in [docs](docs/README.md) explains how it was designed and why, including what is sent to a model provider and what is stored. It says plainly where the current behavior is weaker than it could be.

## <img src="assets/icons/map.svg" width="22" height="22" align="top"> Architecture

<a href="docs/01-architecture/system-architecture.md">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/architecture-dark.svg">
  <img alt="System architecture. The web app and the mobile app call one FastAPI service. The service stores accounts, sessions and task sequences in MongoDB and reaches a language model through a provider layer." src="assets/readme/architecture-light.svg" width="100%">
</picture>
</a>

One small API, no microservices. It behaves the same locally and in production, so the browser always calls relative API paths. The model is reached only through a provider layer chosen by configuration: deterministic mock responses in development, the hosted model in pilot and production. Read more: [system architecture](docs/01-architecture/system-architecture.md) · [data and privacy](docs/02-data/data-and-privacy.md) · [API reference](docs/03-api/api-reference.md).

## <img src="assets/icons/workflow.svg" width="22" height="22" align="top"> From a moment to three tasks

<a href="docs/05-systems/task-generation.md">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/tasks-flow-dark.svg">
  <img alt="Four steps: a check on the device, a server safety check, one model call with a structured output schema, and validation before the sequence is saved." src="assets/readme/tasks-flow-light.svg" width="100%">
</picture>
</a>

## <img src="assets/icons/lock.svg" width="22" height="22" align="top"> Where data lives

<a href="docs/02-data/data-and-privacy.md">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/data-boundary-dark.svg">
  <img alt="Three columns: data that stays on the device, data sent for one request, and data stored in MongoDB." src="assets/readme/data-boundary-light.svg" width="100%">
</picture>
</a>

The situation text is sent to a third-party model provider and stored with the session, and account vault entries are stored as plain text. Earlier notes described a stricter model, and they were corrected to match the code. Read [data and privacy](docs/02-data/data-and-privacy.md) and [known gaps](docs/known-gaps.md) before relying on any privacy claim.

## <img src="assets/icons/graduation-cap.svg" width="22" height="22" align="top"> Key engineering problems

| &nbsp;&nbsp;&nbsp; | The problem | How it was solved | Read |
|---|---|---|---|
| <img src="assets/icons/shield-check.svg" width="20" height="20" align="top"> | A safety check that can fail | A failed, unavailable or unreadable check is a hold. No tasks are generated. | [Safety check](docs/05-systems/safety-check.md) · [ADR-002](docs/04-decisions/002-safety-fails-closed.md) |
| <img src="assets/icons/list-checks.svg" width="20" height="20" align="top"> | Model output that is half right | Three tasks are validated against the request, and only a fully valid answer is shown. | [Task generation](docs/05-systems/task-generation.md) |
| <img src="assets/icons/layers.svg" width="20" height="20" align="top"> | Swapping model providers | One provider interface, chosen by configuration, with mock, terminal, API and OpenAI modes. | [ADR-003](docs/04-decisions/003-llm-provider-interface.md) |
| <img src="assets/icons/rocket.svg" width="20" height="20" align="top"> | Dev shortcuts reaching production | Pilot and production refuse to start unless the hosted model is selected. | [ADR-004](docs/04-decisions/004-hosted-model-in-production.md) |
| <img src="assets/icons/key-round.svg" width="20" height="20" align="top"> | Sessions in a browser | Short-lived signed cookies, rotating refresh tokens and a double-submit CSRF token. | [Accounts and sessions](docs/05-systems/accounts-and-sessions.md) · [ADR-005](docs/04-decisions/005-cookie-sessions-with-csrf.md) |
| <img src="assets/icons/lock.svg" width="20" height="20" align="top"> | Private writing | The web vault is encrypted on the device with keys that never leave it. | [ADR-001](docs/04-decisions/001-local-vault.md) |
| <img src="assets/icons/shield-check.svg" width="20" height="20" align="top"> | Abuse of the API | A body limit, allowed origins and hosts, security headers and per-profile rate limits. | [Request protections](docs/06-integrations-security/request-protections.md) |
| <img src="assets/icons/triangle-alert.svg" width="20" height="20" align="top"> | Known limits | Pattern-based safety checks, an in-memory rate limiter and plain-text storage of some text are written down. | [Known gaps](docs/known-gaps.md) |

## <img src="assets/icons/book-open.svg" width="22" height="22" align="top"> Where to start

| If you want to | Read, in this order |
|---|---|
| <img src="assets/icons/eye.svg" width="20" height="20" align="top"> **Get an overview in ten minutes** | [What Sable is](docs/00-overview/what-sable-is.md) → the table above → [Known gaps](docs/known-gaps.md) |
| <img src="assets/icons/smartphone.svg" width="20" height="20" align="top"> **See what it does** | [Features](docs/08-product/features.md) → [What Sable is](docs/00-overview/what-sable-is.md) |
| <img src="assets/icons/layers.svg" width="20" height="20" align="top"> **Understand the design** | [System architecture](docs/01-architecture/system-architecture.md) → [Safety check](docs/05-systems/safety-check.md) → [Task generation](docs/05-systems/task-generation.md) |
| <img src="assets/icons/rocket.svg" width="20" height="20" align="top"> **Run it** | [Setup](SETUP.md) → [Operations](OPERATIONS.md) |
| <img src="assets/icons/list-checks.svg" width="20" height="20" align="top"> **Look up a detail** | [Documentation map](MAP.md) → [API reference](docs/03-api/api-reference.md) → [Glossary](GLOSSARY.md) |

## <img src="assets/icons/layers.svg" width="22" height="22" align="top"> What is in the docs

<details open>
<summary><b>Section map</b></summary>

| Section | What you will find |
|---|---|
| <img src="assets/icons/lightbulb.svg" width="20" height="20" align="top"> Overview | The product, what it is not, and the tech stack |
| <img src="assets/icons/map.svg" width="20" height="20" align="top"> Architecture | Deployable units, runtime modes, request path and failure modes |
| <img src="assets/icons/database.svg" width="20" height="20" align="top"> Data and API | What is stored where, what is sent to the model, and every route group |
| <img src="assets/icons/scale.svg" width="20" height="20" align="top"> Decisions | Five decision records with the options weighed |
| <img src="assets/icons/workflow.svg" width="20" height="20" align="top"> Core systems | The safety check, task generation, accounts and sessions |
| <img src="assets/icons/shield-check.svg" width="20" height="20" align="top"> Security | Request protections and the model provider integration |
| <img src="assets/icons/cloud.svg" width="20" height="20" align="top"> Operations | Deployment, testing and observability |
| <img src="assets/icons/smartphone.svg" width="20" height="20" align="top"> Product | The feature list |

</details>

## <img src="assets/icons/folder.svg" width="22" height="22" align="top"> Repository layout

| Folder | What it is |
| --- | --- |
| `frontend` | The web app, built with React, TypeScript and Vite. |
| `SableMobile` | The mobile app, built with React Native. |
| `backend` | The API, built with FastAPI. |
| `scripts` | Scripts to run locally, run the pilot and run all tests. |
| `docs` | The design documentation. |

## <img src="assets/icons/lock.svg" width="22" height="22" align="top"> Configuration and secrets

No keys, tokens or credentials are included. The backend reads every secret from an environment file. Copy `.env.example` to `.env` and keep it out of source control. Replace the two secret values with separate random values of at least 32 characters before any pilot or production use. The frontend and mobile apps must never contain a model key.

Step-by-step instructions for Windows, macOS and Linux are in [SETUP.md](SETUP.md). Configuration, the pilot, MongoDB, Railway and Vercel deployment and the tests are in [OPERATIONS.md](OPERATIONS.md). The security boundary and incident steps are in [SECURITY.md](SECURITY.md).

<div align="center">

---

Built by **Tirumalesh Nagothi**

<sub>Code licensed under [MIT](LICENSE) · Documentation licensed under [CC BY 4.0](docs/LICENSE.md) · [Map](MAP.md) · [Glossary](GLOSSARY.md) · [Changelog](CHANGELOG.md) · Technology logos belong to their owners and appear only to show what was used.</sub>

</div>
