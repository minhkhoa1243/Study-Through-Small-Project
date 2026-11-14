#!/usr/bin/env bash
# Mở một đường link https công khai (*.trycloudflare.com) trỏ vào app đang chạy trên máy này.
# Không cần tài khoản. Link đổi mỗi lần chạy lại và chỉ sống khi máy và lệnh này còn chạy.
#   bash scripts/public-link.sh            # app ở cổng 8080 (docker compose / run-local.sh PORT=8080)
#   TARGET=http://localhost:30080 bash scripts/public-link.sh   # minikube NodePort
set -euo pipefail
TARGET="${TARGET:-http://localhost:${PORT:-8080}}"
BIN="$(command -v cloudflared || true)"
if [ -z "$BIN" ]; then
  BIN="$HOME/.local/bin/cloudflared"
  if [ ! -x "$BIN" ]; then
    mkdir -p "$HOME/.local/bin"
    case "$(uname -m)" in x86_64) ARCH=amd64 ;; aarch64|arm64) ARCH=arm64 ;; *) echo "Kiến trúc chưa hỗ trợ: $(uname -m)"; exit 1 ;; esac
    echo "Tải cloudflared ($ARCH)…"
    curl -fsSL -o "$BIN" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$ARCH"
    chmod +x "$BIN"
  fi
fi
curl -sf "$TARGET/api/v1/health" >/dev/null || { echo "Chưa thấy app ở $TARGET. Hãy chạy app trước."; exit 1; }
echo "Đang mở đường hầm tới $TARGET — tìm dòng có https://….trycloudflare.com bên dưới."
exec "$BIN" tunnel --no-autoupdate --url "$TARGET"
