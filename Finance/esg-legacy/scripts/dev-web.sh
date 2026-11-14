#!/usr/bin/env bash
# Giao diện Next.js; /api/* được chuyển tiếp sang dịch vụ lõi.
set -euo pipefail
cd "$(dirname "$0")/../web"
export API_URL="${API_URL:-http://127.0.0.1:${API_PORT:-8000}}"
exec npx next dev --port "${WEB_PORT:-3000}"
