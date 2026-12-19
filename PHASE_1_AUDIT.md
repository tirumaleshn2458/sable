# Sable Phase 1 Audit

Date: 2026-07-18

This audit maps the existing Sable implementation against the new production master prompt. It is the Phase 1 output before Phase 2 backend foundation work.

## Current Application Shape

Sable is a two-part app:

- `backend/`: FastAPI, Pydantic, PyMongo, signed HttpOnly cookies, CSRF, a Claude provider abstraction, safety and intervention endpoints.
- `frontend/`: React, TypeScript, Vite, React Router, route guards, IndexedDB vault storage, local safety precheck, and the current intervention flow.

The current product is a lightweight pilot app. It has real persistence and safety boundaries, but it does not yet implement the full production account, history, protocol exposure, task interaction, and admin model requested in the master prompt.

## Current Backend Flow

Existing routes:

- `GET /api/health`
- `POST /api/access`
- `GET /api/profile`
- `PATCH /api/profile`
- `POST /api/logout`
- `POST /api/safety/check`
- `POST /api/interventions/generate`
- `POST /api/sessions/complete`

Authentication currently uses an eight-digit access code. The backend HMAC-digests the code with `USER_CODE_PEPPER`, creates or reuses a profile, creates an opaque server-side session, signs the session ID into `sable_session`, and sets a separate `sable_csrf` cookie for state-changing requests.

Safety runs before intervention generation in the frontend flow. The backend safety route uses the configured LLM provider and fails closed into concern on provider failure. Intervention generation currently receives metadata only, not the raw user sentence.

## Current Frontend Flow

Existing screens:

- `/access`
- `/onboarding/age`
- `/onboarding/country`
- `/`
- `/session/input`
- `/session/support`
- `/session/intervention`
- `/vault`
- `/progress`

The frontend restores the backend cookie session by calling `/api/profile`. It also stores the raw access code in `sessionStorage` as `sable.current-code` so local IndexedDB metrics and vault entries can be namespaced. That is acceptable only as pilot behavior and must be removed during the production authentication phase.

## Reusable Components

Backend code worth preserving:

- `app.core.config.Settings` for environment validation.
- `app.core.security.SessionSigner`, CSRF cookie names, and cookie security conventions.
- `app.core.middleware` for request-size, no-store, and security headers.
- `app.core.rate_limit.RateLimiter` as a local-only limiter, with a production replacement required before horizontal scaling.
- `app.llm.*` provider abstraction, mock provider, terminal provider, API provider, prompt/parsing boundaries.
- `app.safety` and `app.api.safety` fail-closed safety behavior.
- `app.protocols.taxonomy` and `app.protocols.library` added for the reviewed protocol foundation.
- Existing tests and `scripts/test-all.sh` as the base quality gate.

Frontend code worth preserving:

- Route guards in `frontend/src/routes/guards.tsx`.
- `AuthProvider` session restoration pattern, but not access-code storage.
- `SessionProvider` for short-lived session state.
- IndexedDB vault repository and encryption helpers, after account-owned history is added.
- Dynamic screen shells and global CSS tokens.
- Local safety precheck as a fast client-side escalation layer, with backend safety remaining authoritative.

## Required Data Model Migration

The master prompt expects these durable collections or equivalents:

- `users`
- `auth_sessions`
- `profiles`
- `intervention_sessions`
- `task_definitions`
- `task_interactions`
- `protocol_definitions`
- `protocol_exposures`
- `safety_assessments`
- `progress_snapshots`

Current collections are smaller:

- `profiles`
- `sessions`
- `session_metadata`
- `interactions`

Phase 2 should add the production repositories without deleting the pilot collections immediately. A compatibility bridge is safer: new account users can use the production auth path while the current access-code route remains development-only until the frontend is migrated.

## Main Gaps Against The Master Prompt

Production gaps:

- No email/password account system.
- No email verification.
- No password reset.
- No Google or Apple auth.
- No device-session list or session revocation.
- No account deletion.
- No backend-owned history screen API.
- No per-task status submission API.
- No idempotency keys for task submission.
- No backend progress API built from durable history.
- No reset-history API.
- No bounded context builder from profile/history/protocol usage.
- No intervention session ID returned by generation.
- No typed dynamic task model in the frontend. Current UI still uses fixed `interrupt`, `process`, `act` slots.
- No complete response validator enforcing approved protocol IDs, task count, human-support restrictions, body-wording restrictions, and driving/digital-only constraints.
- No admin protocol routes or strict role authorization.
- No production shared rate limiter.
- No field-level encryption for raw user queries or task writing.
- No production mail provider abstraction for verification and reset emails.

## Migration Risks

- Replacing auth in one edit would break most frontend tests and route guards. Keep both auth paths briefly, with access-code helpers behind explicit development/test configuration.
- The current frontend namespaces local vault and metrics by raw access code. Production auth needs a non-secret account namespace from `/auth/me` or `/me`.
- Existing intervention schemas are fixed-slot. Backend and frontend must migrate together to typed tasks so old UI assumptions do not reject valid protocol tasks.
- Safety must keep fail-closed behavior. Provider and validation errors in normal generation should not masquerade as safety emergencies.
- The current `BUILD_STATUS.md` describes the earlier pilot build, not completion of this new master prompt.
- Mongo migrations need forward-compatible indexes. Startup index creation exists, but there is no formal migration runner.

## Phase 2 Entry Criteria

Phase 2 should start with backend foundation only:

- Add account/user models and repositories.
- Add production auth services for password hashing, verification/reset tokens, session rotation, and device-session metadata.
- Add `/api/auth/*` routes while keeping `/api/access` isolated for development/test compatibility.
- Add repository indexes for users, auth sessions, verification tokens, and password-reset tokens.
- Add tests for registration, login, refresh, logout, logout-all, session listing, password change, and production access-code disablement.

Phase 2 should not start frontend auth screens yet. That belongs to Phase 5 after the backend contract is stable.
