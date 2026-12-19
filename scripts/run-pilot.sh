#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PORT="${PORT:-8000}"
PYTHON_BIN="$ROOT_DIR/backend/.venv/bin/python"
if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN=python3
fi

for command in npm "$PYTHON_BIN"; do
  command -v "$command" >/dev/null || { echo "Missing required command: $command" >&2; exit 1; }
done
export PORT_CHECK_HOST="${PORT_CHECK_HOST:-127.0.0.1}"
"$PYTHON_BIN" -c 'import os, socket, sys
host = os.environ["PORT_CHECK_HOST"]
port = int(os.environ["PORT"])
sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    sock.bind((host, port))
except OSError:
    print(f"Port {port} is already in use on {host}. Stop the existing Sable server first.", file=sys.stderr)
    sys.exit(1)
finally:
    sock.close()
'
export APP_ENV=pilot
export FRONTEND_DIST_PATH="$ROOT_DIR/frontend/dist"

# Resolve configuration through the same Settings class used by Uvicorn. This
# safely reads the root .env without sourcing or executing it. A value already
# exported in the shell still has the standard higher priority over .env.
RESOLVED_LLM_MODE="$(
  cd "$ROOT_DIR/backend"
  "$PYTHON_BIN" -c 'from app.core.config import get_settings; print(get_settings().llm_mode)'
)"
echo "Sable pilot LLM mode: $RESOLVED_LLM_MODE"

cd "$ROOT_DIR/frontend"
npm run build
cd "$ROOT_DIR"

echo "Sable pilot: http://127.0.0.1:$PORT"
echo "Public tunnel command: ngrok http $PORT"
exec "$PYTHON_BIN" -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --reload --port "$PORT"
