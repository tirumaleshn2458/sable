# Sable architecture

Sable has two deployable units and no microservices:

- `frontend/`: React, TypeScript, Vite, React Router, IndexedDB, and Web Crypto.
- `backend/`: FastAPI, Pydantic, PyMongo, and a backend-selected LLM provider.

## Privacy boundaries

The eight-digit code is HMAC-digested before MongoDB lookup. MongoDB contains profiles, opaque server-side sessions, and completion metadata only. The browser sends the full situation sentence to `/api/safety/check` transiently; the safety route does not log or store request bodies. Intervention generation receives mode and coarse context buckets only.

Vault text and local metrics remain in IndexedDB. Vault text is AES-GCM encrypted with a random device key. A separate random device HMAC key namespaces entries by code. Neither key is derived solely from the eight-digit code.

## Runtime modes

- Development: separate Vite and FastAPI servers with deterministic mock LLM responses by default; a local Claude terminal session or the Anthropic API can be selected instead.
- Pilot: Vite build mounted in FastAPI, OpenAI provider, one public ngrok URL.
- Production: static frontend on Vercel, API on Railway, Atlas database, OpenAI provider, and a Vercel external rewrite for same-origin `/api/*` calls.

MongoDB indexes are created at application startup for profile digest uniqueness, session expiry, and metadata retrieval.
