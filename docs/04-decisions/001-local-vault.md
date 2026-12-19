# 001 Encrypt the web vault on the device

[Docs](../README.md) › Decisions

## Status

Accepted for the web app. The account-based flow differs, see Consequences.

## Context

The vault is where a person writes what they do not want to send. If it leaked, the harm would be personal.

## Options

| Option | Result |
| --- | --- |
| Store entries on the server | Entries could be recovered after clearing a browser, but the server and its operators hold the text. |
| Store entries unencrypted on the device | Simple, but readable by anyone with access to the browser profile. |
| Store entries encrypted on the device with a random key | Protects against casual inspection and keeps the text off the server. |

## Decision

The web app encrypts vault text with AES-GCM using a random key generated on the device, and namespaces entries with a second random device key. The keys are not derived only from a code the person types.

## Consequences

- **Positive:** the server never holds web vault text, and a copy of the database reveals none of it.
- **Negative:** clearing site data destroys the keys and the vault. Malicious code running in the same browser origin can still read it.
- **Difference in the account flow:** the mobile and account-based flow saves written task entries to the API as plain text. That is a different trade-off from this decision. See [Known gaps](../known-gaps.md).

## Revisit when

The account-based flow and the web app should follow the same rule. Revisit when one of them changes.
