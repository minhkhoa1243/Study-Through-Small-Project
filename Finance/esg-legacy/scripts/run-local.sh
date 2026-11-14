#!/usr/bin/env bash
# Chạy bản gọn trên máy, không cần Docker: build giao diện tĩnh rồi để FastAPI phục vụ cả web lẫn API ở một cổng.
#   bash scripts/run-local.sh            -> http://localhost:8000
#   PORT=9000 bash scripts/run-local.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ ! -f "$ROOT/web/out/index.html" ] || [ "${REBUILD:-0}" = "1" ]; then
  (cd "$ROOT/web" && npm ci --no-audit --no-fund >/dev/null && STATIC_EXPORT=1 npx next build)
fi
[ -x "$ROOT/api/.venv/bin/uvicorn" ] || (cd "$ROOT/api" && uv sync --frozen --no-dev)
cd "$ROOT/api"
export SIMPLE_MODE="${SIMPLE_MODE:-1}" STATIC_DIR="$ROOT/web/out" DATA_DIR="${DATA_DIR:-$ROOT/api/data-simple}"
exec .venv/bin/uvicorn app.main:app --host "${HOST:-0.0.0.0}" --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips '*'
