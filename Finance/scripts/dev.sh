#!/usr/bin/env bash
# Chế độ phát triển: API ở 8000 (tự nạp lại khi sửa code), Next dev ở 3000 chuyển tiếp /api sang 8000.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
(cd "$ROOT/glp/api" && .venv/bin/uvicorn glp.main:app --reload --port 8000) &
cd "$ROOT/glp/web" && API_URL=http://127.0.0.1:8000 npx next dev --port 3000
