#!/usr/bin/env bash
# Chạy GLP trên máy, không cần Docker: build giao diện tĩnh rồi để FastAPI phục vụ cả web lẫn API ở một cổng.
#   bash scripts/run-local.sh            -> http://localhost:8080
#   REBUILD=1 PORT=9000 bash scripts/run-local.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ ! -f "$ROOT/glp/web/out/index.html" ] || [ "${REBUILD:-0}" = "1" ]; then
  (cd "$ROOT/glp/web" && npm ci --no-audit --no-fund >/dev/null && STATIC_EXPORT=1 npx next build)
fi
[ -x "$ROOT/glp/api/.venv/bin/uvicorn" ] || (cd "$ROOT/glp/api" && uv sync --frozen --no-dev)
cd "$ROOT/glp/api"
export STATIC_DIR="$ROOT/glp/web/out" DATA_DIR="${DATA_DIR:-$ROOT/glp/api/data}"
# Mã Admin cho tester: nếu chưa đặt TESTER_ADMIN_CODE_SHA256 thì tạo một mã ngẫu nhiên, lưu ở DATA_DIR (quyền 600)
# và chỉ đưa SHA-256 của mã cho máy chủ. Phát mã này riêng cho tester; xóa tệp để đổi mã.
if [ -z "${TESTER_ADMIN_CODE_SHA256:-}" ] && [ "${TESTER_LOGIN:-1}" = "1" ]; then
  mkdir -p "$DATA_DIR"
  CODE_FILE="$DATA_DIR/tester-admin-code.txt"
  if [ ! -s "$CODE_FILE" ]; then
    (umask 077 && head -c 24 /dev/urandom | base64 | tr -d '/+=' | head -c 28 > "$CODE_FILE")
  fi
  TESTER_ADMIN_CODE_SHA256="$(tr -d '\n' < "$CODE_FILE" | sha256sum | cut -d' ' -f1)"
  export TESTER_ADMIN_CODE_SHA256
  echo "Mã Admin cho tester: $(cat "$CODE_FILE")   (lưu ở $CODE_FILE)"
fi
exec .venv/bin/uvicorn glp.main:app --host "${HOST:-0.0.0.0}" --port "${PORT:-8080}" --proxy-headers --forwarded-allow-ips '*'
