# Sable build status

Last updated: 2026-07-18

## Current master prompt status

Status: in progress

The sections below through Phase 16 describe the earlier pilot build. They do
not mean the newer production master prompt is complete. The new prompt defines
a larger production system with account authentication, durable intervention
history, typed task interactions, protocol exposure tracking, backend progress,
reset/deletion flows, and additional hardening.

New implementation phases are being tracked from `PHASE_1_AUDIT.md`.

## New Phase 1 — Repository understanding

Status: complete

Completed a fresh audit against the production master prompt:

- Mapped current backend routes, repositories, auth, safety, and intervention flow.
- Mapped current frontend route flow, session restoration, local safety, vault, and progress behavior.
- Identified reusable backend and frontend components.
- Identified required Mongo collection migration from the pilot model to the production model.
- Identified risks around auth replacement, raw access-code frontend storage, fixed-slot task schemas, safety fail-closed behavior, and lack of formal migrations.

Validation record:

- Repository audit: passed
- Current-flow mapping: passed
- Migration/risk mapping: passed

## New Phase 2 — Backend foundation

Status: complete

Implemented the production backend account foundation while preserving the legacy access-code path for development/test compatibility:

- Added account user, auth session, and auth token models.
- Added Mongo repositories and startup indexes for `users`, `auth_sessions`, and `auth_tokens`.
- Added scrypt password hashing and verification with no new auth dependency.
- Added short-lived signed session cookies and rotating signed refresh cookies backed by hashed refresh-token records.
- Added `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/logout-all`, `/api/auth/verify-email`, `/api/auth/resend-verification`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/change-password`, `/api/auth/google`, `/api/auth/apple`, `/api/auth/sessions`, and `/api/auth/sessions/{session_id}`.
- Added account-session dependencies and compatibility so existing authenticated backend routes can resolve account-owned profiles.
- Added email-enumeration-safe forgot-password and resend-verification responses.
- Added no-mock OAuth placeholders that fail with `501` until provider validation is configured.
- Added backend auth tests and updated fakes.

Validation record:

- Backend Ruff: passed
- Backend strict mypy: passed
- Backend pytest: 35 passed

## Legacy pilot build record

## Phase 0 — Inspect and plan

Status: complete

The Sable directory was empty at inspection time. There were no existing application files to preserve. The parent Git working tree contains unrelated user changes outside this directory; they will not be touched.

Toolchain observed:

- Node.js 24.5.0
- npm 11.5.1
- Python 3.12.3
- pip 26.1
- Git 2.50.1

Planned phases, in required order:

1. Project foundation
2. Design system and routing
3. Access-code profile
4. Onboarding
5. Main interaction screens
6. Local safety layer
7. LLM provider foundation
8. Backend safety check
9. Intervention generation
10. Local encrypted vault
11. Progress
12. Visual refinement
13. Full testing
14. Pilot configuration
15. Production configuration
16. Final audit

Validation record:

- Repository inspection: passed
- Tool-version capture: passed
- Feature implementation in Phase 0: none, as required

## Phase 1 — Project foundation

Status: complete

Created the Vite/React/TypeScript and FastAPI/Pydantic/PyMongo foundations, strict environment settings, a lazy MongoDB boundary, health endpoint, root scripts, pinned dependencies, and baseline tests.

Validation record:

- Frontend ESLint: passed
- Frontend TypeScript: passed
- Frontend Vitest: 1 passed
- Frontend production build: passed
- npm audit: 0 vulnerabilities
- Backend Ruff: passed
- Backend mypy strict: passed
- Backend pytest: 1 passed
- Live `GET /api/health`: HTTP 200, MongoDB connected

## Remaining phases

All phases are complete.

## Phase 2 — Design system and routing

Status: complete

Created the complete route map, responsive application shell, global design tokens, route transitions, visible focus treatment, reduced-motion overrides, error boundary, and not-found screen.

Validation record:

- Frontend ESLint: passed
- Frontend TypeScript: passed
- Frontend Vitest: 3 passed
- Frontend production build: passed

## Phase 3 — Access-code profile

Status: complete

Implemented exact eight-digit validation, deterministic keyed HMAC lookup, atomic MongoDB profile upsert, opaque server-side sessions with signed cookies, CSRF setup, profile retrieval, logout, segmented accessible code entry, session restoration, and route guards.

Validation record:

- Backend Ruff and strict mypy: passed
- Backend pytest: 7 passed
- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 5 passed
- Frontend production build: passed

## Phase 4 — Onboarding

Status: complete

Implemented persisted age confirmation, hard under-18 access blocking, the full urgent-support takeover, explicit United States selection without IP inference, onboarding completion rules, and adult-only route enforcement.

Validation record:

- Backend Ruff and strict mypy: passed
- Backend pytest: 9 passed
- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 7 passed
- Frontend production build: passed

## Phase 5 — Main interaction screens

Status: complete

Implemented the five fixed session modes, restrained home interaction, single-sentence input, transient in-memory text handling, non-sensitive mode restoration, and mode-dependent direct-route protection. No chat UI or message history exists.

Validation record:

- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 9 passed
- Frontend production build: passed

## Phase 6 — Local safety layer

Status: complete

Implemented a typed, low-threshold browser safety pass with Unicode, case, whitespace, punctuation, common leetspeak, and spaced-letter normalization. Local concerns replace the session immediately with support and do not reach intervention generation.

Validation record:

- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 17 passed
- Frontend production build: passed

## Phase 7 — LLM provider foundation

Status: complete

Implemented one provider protocol with deterministic mock, serialized terminal subprocess, and Anthropic async API implementations. Added strict safety/intervention schemas, bounded timeouts/retries, JSON validation, content rules, and reviewed fallback content.

Validation record:

- Backend Ruff and strict mypy: passed
- Backend pytest: 13 passed

## Phase 8 — Backend safety check

Status: complete

Implemented the authenticated safety endpoint with strict 500-character input, CSRF, request-size and per-profile rate limits, backend timeout enforcement, and fail-closed exception handling. The frontend calls it only after the local pass and treats all network errors as concern.

Validation record:

- Backend Ruff and strict mypy: passed
- Backend pytest: 17 passed
- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 18 passed
- Frontend production build: passed

## Phase 9 — Intervention generation

Status: complete

Implemented metadata-only generation, backend frequency bucketing, strict three-slot validation and fallback, the note-and-tasks screen, real countdown, task completion and skip states, metadata-only session completion, direct-route protection, and the exact filed transition.

Validation record:

- Backend Ruff and strict mypy: passed
- Backend pytest: 21 passed
- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 21 passed
- Frontend production build: passed

## Phase 10 — Local encrypted vault

Status: complete

Implemented the IndexedDB vault, random device AES-GCM key, separate random HMAC namespace key, repository abstraction, per-code isolation, encryption-at-rest tests, filing-before-closing behavior, expandable entries, plain browser-data warning, and confirmed permanent deletion.

Validation record:

- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 24 passed
- Frontend production build: passed

## Phase 11 — Progress

Status: complete

Implemented namespaced local metrics, one open count per loaded session, last-filed time, whole-day calculation, six ordered calendar weeks, local weekly frequency bucketing, and a responsive animated chart without streak, score, ranking, or comparison language.

Validation record:

- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 26 passed
- Frontend production build: passed

## Phase 12 — Visual refinement

Status: complete

Refined focus treatment, tablet and mobile rhythm, crisis links, keyboard/Escape confirmation behavior, chart and task transitions, empty/loading states, reduced-motion behavior, and prohibited-content language. No product features were added.

Validation record:

- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 26 passed
- Frontend production build: passed
- Prohibited user-facing content scan: passed

## Phase 13 — Full testing

Status: complete

Added the four required Chromium flows and completed the unified lint, strict type, unit, build, dependency advisory, and production-startup gates. Vulnerable initial Python pins were upgraded rather than suppressed.

Validation record:

- Root `scripts/test-all.sh`: passed
- Frontend Vitest: 26 passed
- Backend pytest: 21 passed
- Playwright Chromium: 4 passed
- Frontend production build: passed
- npm audit: 0 vulnerabilities
- pip-audit: no known vulnerabilities
- Production-mode backend startup and live health: passed
- Known non-failing warning: Starlette deprecates the current TestClient httpx adapter in favor of its future httpx2 adapter

## Phase 14 — Pilot configuration

Status: complete

Implemented production React build serving through FastAPI, SPA deep-route fallback, terminal-mode prerequisite checks, a pilot environment template, virtual-environment-aware scripts, and one-command startup with ngrok guidance.

Validation record:

- Backend static-serving tests: passed
- One-command pilot build/start: passed
- Pilot `/`: HTTP 200 HTML
- Pilot `/vault`: HTTP 200 HTML via SPA fallback
- Pilot `/api/health`: HTTP 200, MongoDB connected

## Phase 15 — Production configuration

Status: complete

Implemented Railway build/start/health configuration, Vercel external API and SPA rewrites, explicit production environment validation, trusted hosts and proxy flags, no-store API responses, CSP/HSTS and supporting security headers, Atlas/Anthropic deployment documentation, and complete architecture/security guides.

Validation record:

- `vercel.json` parse: passed
- Backend Ruff and strict mypy: passed
- Backend pytest: 23 passed
- Production startup with proxy flags: passed
- Production health and security headers: passed

## Phase 16 — Final audit

Status: complete

Audited the implementation against the requested exclusions, privacy boundaries, safety behavior, route protection, documentation, build scripts, and deployable runtime modes.

Final validation record:

- No PWA, service worker, install prompt, native wrapper, or notification code: passed
- No chat interface, message history, streak, points, ranking, or celebration code: passed
- Raw user code absent from persistence: passed by implementation trace and tests
- Vault text absent from backend requests and persistence: passed by implementation trace, unit tests, and Chromium flow
- Raw situation text limited to transient safety request: passed by implementation trace and tests
- Safety failures route to concern/support: passed by backend, frontend, and Chromium tests
- Root `scripts/test-all.sh`: passed
- Frontend ESLint and TypeScript: passed
- Frontend Vitest: 26 passed
- Frontend production build: passed
- Backend Ruff and strict mypy: passed
- Backend pytest: 23 passed
- Playwright Chromium: 4 passed
- npm audit: 0 vulnerabilities
- pip-audit: no known vulnerabilities
- README commands and deployment templates: verified

Remaining failures: none.

Known non-failing limitation: the deployment-specific Railway hostname must replace `REPLACE_WITH_RAILWAY_DOMAIN` in `vercel.json` after Railway assigns it. The Starlette TestClient currently emits its documented httpx-to-httpx2 transition warning; all tests pass.
