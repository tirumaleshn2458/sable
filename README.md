# Sable

Sable is a private, single-session intervention website for the moment before someone contacts an ex or does something they may regret. It is not a chat interface and does not present itself as clinical care.

## Prerequisites

- Node.js 22 or newer
- Python 3.12 or newer
- MongoDB locally or an Atlas connection string
- An OpenAI API key for pilot or production mode
- ngrok for a public pilot URL, installed separately

## Initial setup

```bash
cp .env.example .env
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
npm ci --prefix frontend
```

Replace `USER_CODE_PEPPER` and `SESSION_SECRET` with separate random values of at least 32 characters before any pilot or production use. Account auth uses short-lived signed session cookies and rotating refresh cookies; keep the default 15-minute access lifetime unless there is a clear deployment reason to change it.

## Local development with mock generation

Keep `APP_ENV=development` and `LLM_MODE=mock`, then run:

```bash
./scripts/run-local.sh
```

To use OpenAI, copy `.env.example` to `.env` and set:

```dotenv
LLM_MODE=openai
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=gpt-5.6-luna
OPENAI_SAFETY_MODEL=gpt-5.6-luna
```

Keep `.env` local and out of source control. The backend reads the key; the
frontend and mobile apps must never contain it.

Open `http://127.0.0.1:5173`. The API is at `http://127.0.0.1:8000/api/health`. Mock mode is deterministic and needs no external credentials; `crisis-test` produces concern.

In local development the browser calls relative `/api/*` paths on the Vite origin. `frontend/vite.config.ts` proxies those requests to `http://127.0.0.1:8000`, so the app uses the same request shape locally and in production. `run-local.sh` pins local origins, hosts, mock LLM mode, and the local Mongo database so a pilot `.env` does not accidentally break the local frontend-backend connection.

## OpenAI Luna pilot

Copy `.env.pilot.example` to `.env`, set `OPENAI_API_KEY`, the deployment
secrets, MongoDB, and the final ngrok origin/host. The pilot configuration pins
both generation and safety classification to `gpt-5.6-luna`. Then run:

```bash
./scripts/run-pilot.sh
```

The script builds React and serves the build and API on port 8000. In another terminal run:

```bash
ngrok http 8000
```

Update `ALLOWED_ORIGINS` and `ALLOWED_HOSTS` to the assigned HTTPS ngrok hostname, restart the pilot, and share only that URL. The laptop and both processes must remain running.

## Tests

```bash
./scripts/test-all.sh
cd frontend && npm run test:e2e
cd frontend && npm audit --audit-level=high
cd backend && .venv/bin/python -m pip_audit -r requirements.txt
```

Install the Playwright browser once with `cd frontend && npx playwright install chromium`.

## MongoDB

Local development defaults to `mongodb://127.0.0.1:27017` and database `sable`. For Atlas, create a dedicated database user with access only to the Sable database, configure network access, and set `MONGODB_URI`. Startup creates indexes for profile digests, legacy sessions, account users, auth sessions, auth tokens, and intervention metadata.

## Railway backend

1. Create a Railway project from this repository.
2. Use the root directory. `railway.toml` installs backend requirements, starts Uvicorn with trusted proxy headers, and checks `/api/health`.
3. Add every variable from `.env.production.example` in Railway. Use `APP_ENV=production` and `LLM_MODE=openai`.
4. Set `MONGODB_URI` to Atlas, configure `OPENAI_API_KEY`, and keep `OPENAI_MODEL` and `OPENAI_SAFETY_MODEL` set explicitly to `gpt-5.6-luna`.
5. Generate a Railway public domain. Put that hostname in `ALLOWED_HOSTS`.
6. Verify `https://<railway-domain>/api/health` before connecting Vercel.

## Vercel frontend

1. Replace `REPLACE_WITH_RAILWAY_DOMAIN` in `vercel.json` with the exact Railway hostname, without a trailing slash.
2. Import this repository in Vercel with the repository root as the project root. The checked-in config runs the frontend build and publishes `frontend/dist`.
3. Add the final Vercel hostname to Railway `ALLOWED_ORIGINS`, then redeploy Railway.
4. Deploy Vercel. Its first rewrite proxies `/api/*` to Railway; the second supplies React SPA fallback.
5. Verify access, logout, safety, normal filing, crisis takeover, refresh guards, and vault isolation on the production hostname.

The frontend always calls relative `/api/*` paths. No OpenAI or MongoDB secret belongs in Vercel.

## Security limitations

The legacy access-code route remains for development/test compatibility while the frontend migrates to account auth. The local encryption key lives beside encrypted data in browser storage, so it does not protect against same-origin script compromise. Clearing browser data can permanently remove the vault. Rate limiting is process-local and must become shared before running multiple backend replicas. See `SECURITY.md` for the full boundary and incident steps.

## Known limitations

- Crisis resources currently cover the United States only.
- A laptop-hosted pilot is intentionally small-scale even though Luna is called through the OpenAI API.
- The Vercel rewrite needs the assigned Railway hostname before deployment.
- The current Starlette test client emits a deprecation warning while upstream transitions from httpx to httpx2; runtime behavior and tests pass.

See `BUILD_STATUS.md` for the exact validation record.

## Setup

Step-by-step instructions for Windows, macOS and Linux are in [SETUP.md](SETUP.md).

## Documentation and license

Design documentation, covering architecture, data boundaries, systems, decisions and known gaps, is in the `docs` folder and is licensed under CC BY 4.0. The source code is licensed under MIT, see `LICENSE`.
