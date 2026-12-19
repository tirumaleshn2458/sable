# Known gaps

[Docs](README.md) › Gaps

What is unfinished or limited, written as plainly as what works.

## Privacy

- The situation text is sent to a third-party model provider as part of the generation prompt, and the provider's own retention terms apply.
- The situation text is stored in plain form with the session and sequence records and is returned in history.
- Account vault entries are stored in plain form in the database. The web vault is encrypted on the device. The two follow different rules.
- Earlier versions of the project notes described a stricter model, in which the generation step received only coarse buckets and only metadata was stored. The current code does not behave that way, and the notes have been corrected to match it.

## Safety

- The local check and the driving check are pattern based.
- The classifier's misses and false alarms have not been measured here.

## Operations

- The rate limiter is held in memory and is correct only for a single API process. A shared limiter is needed before running more than one process.
- Database changes have no formal migration tool.
- A legacy eight-digit code path remains for development, testing and migration.

## Build status

- The pilot build works end to end. The larger production build, with accounts, durable history, typed task interactions and further hardening, is in progress.
