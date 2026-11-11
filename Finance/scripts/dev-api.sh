#!/usr/bin/env bash
# Dịch vụ lõi FastAPI (kèm tiến trình nền chạy trong cùng tiến trình khi phát triển).
set -euo pipefail
cd "$(dirname "$0")/../api"
exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "${API_PORT:-8000}" "$@"
