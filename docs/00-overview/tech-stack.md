# Tech stack

[Docs](../README.md) › Overview

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../assets/readme/built-with-dark.svg">
  <img alt="Technologies used in Sable" src="../../assets/readme/built-with-light.svg" width="100%">
</picture>

| Layer | Choice | Why it is here |
| --- | --- | --- |
| Web app | React 19 and Vite, TypeScript | Fast build, typed UI |
| Mobile app | React Native | One codebase for iOS and Android |
| API | FastAPI with Pydantic | Typed request and response models |
| Database | MongoDB through an async driver | Documents fit sessions and task sequences |
| Language model | OpenAI for pilot and production, with mock, terminal and Anthropic API modes for development | See [003](../04-decisions/003-llm-provider-interface.md) and [004](../04-decisions/004-hosted-model-in-production.md) |
| Email | SMTP | Verification and reset codes |
| Hosting | Railway for the API, Vercel for the web app | See [Deployment](../07-infra-ops/deployment.md) |
| Tests | pytest, Vitest, Playwright, Jest | See [Testing strategy](../07-infra-ops/testing-strategy.md) |
| Quality checks | ruff, mypy, ESLint, TypeScript | Run together by one script |
