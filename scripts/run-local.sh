#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for command in python3 npm; do
  command -v "$command" >/dev/null || { echo "Missing required command: $command" >&2; exit 1; }
done

export APP_ENV="${APP_ENV:-development}"
# Let backend/app/core/config.py read LLM_MODE from the root .env file. Only
# provide the deterministic default when no local environment file exists.
if [[ ! -f "$ROOT_DIR/.env" && -z "${LLM_MODE:-}" ]]; then
  export LLM_MODE=mock
fi
export ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-http://127.0.0.1:5173,http://localhost:5173}"
export ALLOWED_HOSTS="${ALLOWED_HOSTS:-localhost,127.0.0.1,testserver}"
export MONGODB_DATABASE="${MONGODB_DATABASE:-sable}"
export CLAUDE_TERMINAL_TIMEOUT_SECONDS="${CLAUDE_TERMINAL_TIMEOUT_SECONDS:-60}"
PYTHON_BIN="$ROOT_DIR/backend/.venv/bin/python"
if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN=python3
fi
"$PYTHON_BIN" -c 'import socket, sys
ports = (8000, 5173)
for port in ports:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        sock.bind(("127.0.0.1", port))
    except OSError:
        print(f"Port {port} is already in use on 127.0.0.1. Stop the existing Sable server first.", file=sys.stderr)
        sys.exit(1)
    finally:
        sock.close()
'

cleanup() {
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
  wait "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

(cd "$ROOT_DIR/backend" && "$PYTHON_BIN" -m uvicorn app.main:app --reload --port 8000) &
BACKEND_PID=$!
(cd "$ROOT_DIR/frontend" && npm run dev -- --host 127.0.0.1) &
FRONTEND_PID=$!

echo "Sable frontend: http://127.0.0.1:5173"
echo "Sable API:      http://127.0.0.1:8000/api/health"
wait
