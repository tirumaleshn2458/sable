# Sable security and privacy

## Account and access model

Production account auth uses email/password accounts, scrypt password hashes, short-lived signed HttpOnly session cookies, rotating signed refresh cookies, and backend-stored refresh-token hashes. Refresh-token rotation revokes replaced tokens on logout, logout-all, password reset, and password change.

The eight-digit code route is now a legacy compatibility path for development/test and migration. It is intentionally lightweight access control, not high-security authentication. Codes are validated exactly, never logged, and stored only as a deterministic HMAC-SHA256 digest keyed by `USER_CODE_PEPPER`.

Sessions use signed, HttpOnly cookies that contain only opaque session IDs. Pilot and production cookies are Secure and SameSite=Lax. State-changing authenticated requests use a double-submit CSRF token. Rotate `SESSION_SECRET` to invalidate all sessions and refresh cookies after suspected exposure.

## Vaults

The web app keeps its vault in IndexedDB, encrypted with a random locally stored AES-GCM key. Encryption protects stored records from casual inspection but cannot protect against malicious code executing in the same browser origin. Clearing site data removes the key and may permanently destroy the vault.

The account-based flow, used by the mobile app, saves a written task entry (up to 3,000 characters) to the API. The API stores it with the account as plain text in MongoDB. The vault deletion endpoint and the account data deletion endpoint remove it.

## LLM boundary

The situation text (up to 500 characters) is sent to the safety endpoint for transient classification and, when generation proceeds, to the selected LLM provider as part of the generation prompt, together with coarse context. The backend does not log prompts, request bodies, or generated task text by default. The text is stored with the session and sequence records in MongoDB as the original input and is returned in the account's history. The history and data deletion endpoints remove it. Provider failures and malformed safety output fail closed.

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
