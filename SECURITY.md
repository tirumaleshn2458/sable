# Sable security and privacy

## Account and access model

Production account auth uses email/password accounts, scrypt password hashes, short-lived signed HttpOnly session cookies, rotating signed refresh cookies, and backend-stored refresh-token hashes. Refresh-token rotation revokes replaced tokens on logout, logout-all, password reset, and password change.

The eight-digit code route is now a legacy compatibility path for development/test and migration. It is intentionally lightweight access control, not high-security authentication. Codes are validated exactly, never logged, and stored only as a deterministic HMAC-SHA256 digest keyed by `USER_CODE_PEPPER`.

Sessions use signed, HttpOnly cookies that contain only opaque session IDs. Pilot and production cookies are Secure and SameSite=Lax. State-changing authenticated requests use a double-submit CSRF token. Rotate `SESSION_SECRET` to invalidate all sessions and refresh cookies after suspected exposure.

## Local vault

Vault text never enters profile, intervention, analytics, logging, or error-reporting payloads. It is encrypted in IndexedDB with a random locally stored AES-GCM key. Encryption protects stored records from casual inspection but cannot protect against malicious code executing in the same browser origin. Clearing site data removes the key and may permanently destroy the vault.

## LLM boundary

The full sentence may be sent only to `/api/safety/check`, then to the selected LLM provider for transient classification. The backend does not log prompts, bodies, or output text. Intervention generation receives only mode, time bucket, session-frequency bucket, weekly-open bucket, and country. Provider failures and malformed safety output fail closed.

## Network and application controls

The API enforces explicit CORS origins, production host allowlists, 16 KiB maximum request bodies, strict field sizes, per-process access/LLM rate limits, no-store API caching, security headers, and sanitized errors. Railway must run behind its trusted proxy with the checked-in proxy flags. The in-memory limiter is appropriate for one Railway process; replace it with a shared limiter before horizontal scaling.

## Secrets and deployment

Store MongoDB, OpenAI, pepper, and session secrets only in Railway variables. Do not expose them through Vite variables or Vercel client settings. Use separate pilot and production secrets. Atlas should allow only required network access and a database user limited to the Sable database.

## Incident response

1. Disable the affected deployment or provider key.
2. Rotate `OPENAI_API_KEY`, `SESSION_SECRET`, database credentials, then `USER_CODE_PEPPER` if required.
3. Treat pepper rotation as a profile-lookup migration because old digests become unreachable.
4. Review metadata-only server logs and provider usage without collecting raw user text.
5. Notify pilot participants plainly if local or remote data boundaries may have been affected.
