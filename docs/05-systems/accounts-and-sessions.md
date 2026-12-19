# Accounts and sessions

[Docs](../README.md) › Systems

## Goals

- Short-lived access with revocable sessions.
- No secrets in client code.
- Safe recovery from a stolen or lost session.

## Data model

| Record | Contents |
| --- | --- |
| User | Normalized email, password hash, profile reference. Unique on both. |
| Auth session | Opaque identifier, owner, expiry. Expired sessions are removed by a time-to-live index. |
| Auth token | Hash of a refresh token, owner, creation time. |
| Profile | Onboarding answers, preferences, adult gate result. |

## Flow

1. **Register or sign in.** Email and password, or Google, or Apple. Email verification and password reset use tokens.
2. **Cookies.** The API sets a short-lived signed access cookie and a signed refresh cookie. Cookies are HttpOnly. In pilot and production they are Secure and SameSite=Lax. The cookie holds only an opaque session identifier.
3. **Refresh.** Each refresh replaces the refresh token and revokes the one it replaced.
4. **Requests that change data.** Authenticated state-changing requests carry a double-submit CSRF token.
5. **Revocation.** Logout, logout everywhere, password reset and password change revoke refresh tokens. Rotating the signing secret invalidates all sessions at once.
6. **Gates.** Safety and generation endpoints require an adult, onboarded session.

## Failure modes

| Failure | Behaviour |
| --- | --- |
| Refresh token replayed after rotation | The replaced token is revoked, so the request fails. |
| Signing secret exposed | Rotate it. All sessions and refresh cookies stop working. |
| Database unavailable | Sign-in and any account request fail. |

## Limits and known gaps

- Passwords are hashed with scrypt from the standard library.
- The legacy eight-digit code path still exists for development, testing and migration. It is lightweight access control and is not meant for production.
- The rate limiter that protects sign-in and generation is held in memory.
