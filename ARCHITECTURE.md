# Sable architecture

Sable has two deployable units and no microservices:

- `frontend/`: React, TypeScript, Vite, React Router, IndexedDB, and Web Crypto.
- `backend/`: FastAPI, Pydantic, PyMongo, and a backend-selected LLM provider.

## Privacy boundaries

The eight-digit code is HMAC-digested before MongoDB lookup. MongoDB contains profiles, opaque server-side sessions, and session and sequence records. The situation text (up to 500 characters) is sent to `/api/safety-check` for classification, and, when generation proceeds, to the selected LLM provider as part of the generation prompt. It is stored with the session and sequence records as the original input and is returned in the account's history. The safety route does not log or store request bodies, and prompts and generated task text are not logged by default. History and account data can be deleted through the deletion endpoints.

In the web app, vault text and local metrics remain in IndexedDB, and vault text is AES-GCM encrypted with a random device key. A separate random device HMAC key namespaces entries by code. Neither key is derived solely from the eight-digit code. In the account-based flow used by the mobile app, a written task entry is sent to the API and stored with the account. Neither key is derived solely from the eight-digit code.

## Runtime modes

- Development: separate Vite and FastAPI servers with deterministic mock LLM responses by default; a local Claude terminal session or the Anthropic API can be selected instead.
- Pilot: Vite build mounted in FastAPI, OpenAI provider, one public ngrok URL.
- Production: static frontend on Vercel, API on Railway, Atlas database, OpenAI provider, and a Vercel external rewrite for same-origin `/api/*` calls.

MongoDB indexes are created at application startup for profile digest uniqueness, session expiry, and metadata retrieval.
