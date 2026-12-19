# Sable Mobile implementation plan

## Audit

`SableMobile` is an existing bare React Native 0.86 TypeScript application. The design reference at `the local design reference folder` contains `Sable.dc.html`, its browser runtime, an iPhone frame, and a separate generic design-system bundle. Only the prototype's Sable-specific visual hierarchy and interaction language are used.

Production visual tokens are near-black `#0E1216`, warm-black `#17140F`, bone `#E9E4DA`, muted gray `#8E97A1`, 26-point horizontal gutters, one-pixel borders, three-pixel corner radii, system sans-serif type, light headings, and tabular metrics. Prototype login, relationship profiles, browser state, fake timers, hardcoded progress, four-tab navigation, and simulated safety behavior are excluded.

## Architecture

- Preserve bare React Native; use state-owned navigation so onboarding and crisis screens cannot be bypassed by a route.
- Persist settings, sessions, opens, timers, and vault entries in local SQLite with schema version 1.
- Keep normalization, safety rules, fail-closed remote evaluation, task selection, timer math, and progress calculations independent from UI.
- Use a discriminated-union reducer for the intervention lifecycle.
- Send only the main intervention text to `/check`; never send vault or optional context.
- Keep billing behind a provider interface and non-blocking mock until store integration.

## Implemented milestone

Foundation, native email/Google/Apple authentication, secure CSRF handling, account onboarding, safety, backend-generated interventions, offline task fallback, task updates, vault/history detail, backend progress, active-device management, settings, and automated domain tests are implemented. Google/Apple developer-console credentials, live billing, graduation export, verified additional-country resources, and release-store configuration remain external release work.
