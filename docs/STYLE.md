# Documentation standard

[Docs](README.md) › Style

Every document follows one frame so readers know where they are.

## Body conventions by type

| Type | Required sections |
| --- | --- |
| Decision (ADR) | Status, Context, Options, Decision, Consequences (positive and negative), Revisit when |
| System | Goals, Data model, Flow, Failure modes, Limits and known gaps |
| Reference | Purpose, then tables |

## Rules

- A claim points to the decision or system document that backs it.
- Numbers are fixed in code or configuration, or they are left out.
- No secrets or identifiers: no keys, hostnames, account ids or tokens.
- No file names and no per-component counts.
- Unknowns are left out, never guessed.
- Gaps are written as plainly as strengths.
- No self-praise.
