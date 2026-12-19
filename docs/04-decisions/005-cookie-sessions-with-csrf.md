# 005 Cookie sessions with a CSRF token

[Docs](../README.md) › Decisions

## Status

Accepted.

## Context

The web app is a browser client. Tokens kept in script-readable storage can be stolen by injected script.

## Options

| Option | Result |
| --- | --- |
| Tokens in browser storage | Easy, but readable by any script on the page. |
| Cookies plus a CSRF token | Script cannot read the session, but state-changing requests need a second check. |

## Decision

Sessions travel in cookies. Routes that change state use a dependency that also checks a CSRF token issued at sign-in. See [Accounts and sessions](../05-systems/accounts-and-sessions.md).

## Consequences

- **Positive:** an injected script cannot read the session cookie.
- **Negative:** every client must send the CSRF token, and cross-origin setups need explicit origin configuration.

## Revisit when

The mobile and web clients need a single token scheme.
