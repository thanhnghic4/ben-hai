#!/usr/bin/env bash
#
# Dừng frontend (Vite) và backend (Nest) của dự án này.
#
#   pnpm dev:stop           dừng FE + BE
#   pnpm dev:stop --db      dừng luôn Postgres trong Docker
#
# VÌ SAO KHÔNG PHẢI `pkill -f vite`:
# Máy làm việc thường mở vài dự án cùng lúc. Một lệnh pkill theo tên tiến
# trình sẽ giết cả dev server của dự án khác đang mở dở. Script này chỉ đụng
# vào tiến trình có đường dẫn NẰM TRONG thư mục repo này, hoặc tiến trình
# đang giữ đúng cổng mà repo này cấu hình.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STOP_DB=0
[[ "${1:-}" == "--db" ]] && STOP_DB=1

# Cổng đọc từ chính cấu hình của dự án, không hard-code.
API_PORT="$(sed -n 's/^PORT=\([0-9]\{1,\}\).*/\1/p' "$ROOT/apps/api/.env" 2>/dev/null | head -1)"
API_PORT="${API_PORT:-3000}"
WEB_PORT="$(sed -n 's/.*port:[[:space:]]*\([0-9]\{4,5\}\).*/\1/p' "$ROOT/apps/web/vite.config.ts" 2>/dev/null | head -1)"
WEB_PORT="${WEB_PORT:-5173}"

# Chụp trạng thái TRƯỚC khi động vào. Nếu chỉ báo cáo dựa trên "bước nào đã
# giết được gì" thì Vite bị dừng ở bước 1 sẽ không bao giờ được nhắc tới, và
# bạn sẽ nhìn output rồi tự hỏi nó có tắt thật không.
api_was_up=0; web_was_up=0
lsof -ti "TCP:$API_PORT" -sTCP:LISTEN >/dev/null 2>&1 && api_was_up=1
lsof -ti "TCP:$WEB_PORT" -sTCP:LISTEN >/dev/null 2>&1 && web_was_up=1

# ── Bước 1: giết lớp bọc TRƯỚC ────────────────────────────────────────────
# `pnpm dev` chạy qua concurrently -k. Giết con trước thì concurrently sẽ
# dựng lại hoặc treo; phải cắt từ gốc rồi mới dọn phần còn sót.
stop_wrappers() {
  local pids
  pids="$(pgrep -f "$ROOT" 2>/dev/null | grep -v "^$$\$" || true)"
  [[ -z "$pids" ]] && return

  for pid in $pids; do
    local cmd
    cmd="$(ps -o command= -p "$pid" 2>/dev/null || true)"
    # Chỉ những tiến trình dev server của repo này.
    case "$cmd" in
      *concurrently*|*"@benhai/"*|*nest.js*|*vite.js*|*"nest start"*)
        kill "$pid" 2>/dev/null
        ;;
    esac
  done
}

# ── Bước 2: dọn theo cổng ─────────────────────────────────────────────────
# Bắt cả những tiến trình mồ côi từ lần chạy trước mà bước 1 không thấy —
# đây mới là thứ hay làm bạn mất mười phút hỏi "sao cổng 3000 vẫn bận".
stop_port() {
  local port="$1" pids
  pids="$(lsof -ti "TCP:$port" -sTCP:LISTEN 2>/dev/null || true)"
  [[ -z "$pids" ]] && return

  for pid in $pids; do
    local cmd
    cmd="$(ps -o command= -p "$pid" 2>/dev/null || true)"
    # Không giết bừa: cổng 3000 rất dễ đang là thứ khác của bạn.
    if [[ "$cmd" != *node* && "$cmd" != *"$ROOT"* ]]; then
      echo "  ⚠ cổng $port đang bị giữ bởi tiến trình lạ (pid $pid), KHÔNG đụng vào:"
      echo "    ${cmd:0:100}"
      continue
    fi
    kill "$pid" 2>/dev/null
  done
}

echo "Đang dừng dev server của $ROOT…"
stop_wrappers
stop_port "$API_PORT"
stop_port "$WEB_PORT"

# ── Bước 3: cho nó chết tử tế, hết kiên nhẫn thì mới ép ───────────────────
sleep 2
for port in "$API_PORT" "$WEB_PORT"; do
  remaining="$(lsof -ti "TCP:$port" -sTCP:LISTEN 2>/dev/null || true)"
  for pid in $remaining; do
    cmd="$(ps -o command= -p "$pid" 2>/dev/null || true)"
    [[ "$cmd" != *node* && "$cmd" != *"$ROOT"* ]] && continue
    kill -9 "$pid" 2>/dev/null && echo "  ! phải ép dừng pid $pid (cổng $port)"
  done
done

# ── Báo cáo theo trạng thái THẬT, không báo cáo lạc quan ──────────────────
still_busy=0
report() {
  local port="$1" label="$2" was_up="$3"
  if lsof -ti "TCP:$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "  ✗ $label — cổng $port VẪN đang bận"
    still_busy=1
  elif [[ "$was_up" -eq 1 ]]; then
    echo "  ✓ $label — đã dừng (cổng $port)"
  else
    echo "  · $label — không chạy"
  fi
}
report "$API_PORT" "backend (Nest)" "$api_was_up"
report "$WEB_PORT" "frontend (Vite)" "$web_was_up"

if [[ $still_busy -eq 1 ]]; then
  echo "Chưa dừng hết. Xem ai đang giữ cổng:"
  echo "  lsof -nP -iTCP:$API_PORT -iTCP:$WEB_PORT -sTCP:LISTEN"
  exit 1
fi

if [[ $STOP_DB -eq 1 ]]; then
  if docker ps --filter name=benhai-pg --format '{{.Names}}' 2>/dev/null | grep -q benhai-pg; then
    docker stop benhai-pg >/dev/null 2>&1 && echo "  ✓ dừng Postgres (benhai-pg)"
  else
    echo "  · Postgres không chạy"
  fi
fi


if [[ $STOP_DB -eq 0 ]] && docker ps --filter name=benhai-pg --format '{{.Names}}' 2>/dev/null | grep -q benhai-pg; then
  echo "Postgres vẫn chạy. Dừng luôn:  pnpm dev:stop --db   (hoặc pnpm db:down)"
fi
