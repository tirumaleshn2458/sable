#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "$ROOT_DIR/frontend"
npm run lint
npm run typecheck
npm test
npm run build

cd "$ROOT_DIR/backend"
PYTHON_BIN="$ROOT_DIR/backend/.venv/bin/python"
if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN=python3
fi
"$PYTHON_BIN" -m ruff check app tests
"$PYTHON_BIN" -m mypy app
"$PYTHON_BIN" -m pytest
