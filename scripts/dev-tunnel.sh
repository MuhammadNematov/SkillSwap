#!/usr/bin/env bash
# Открывает локальный сайт SkillSwap (dev-сервер Vite на 5173) из интернета через Cloudflare Tunnel.
# Быстрый туннель: без аккаунта и домена, адрес вида https://<слова>.trycloudflare.com, при каждом запуске новый.
# Работает, пока запущены этот скрипт, бэкенд и фронт. Остановить: Ctrl+C. Подробно: docs/BACKEND-DEV.md, «Доступ из интернета».
#
# Что делает:
#   1. запускает cloudflared, который ведёт на https://localhost:5173 (или http, если в frontend/.env нет DEV_HTTPS_*);
#   2. записывает адрес туннеля в user-secrets бэкенда (Frontend:BaseUrl) — по нему строятся ссылки в письмах;
#   3. ставит ForwardedHeaders:ForwardLimit=2: цепочка «cloudflared → Vite → бэкенд» добавляет в X-Forwarded-For два адреса,
#      и без этого бэкенд считал бы любого посетителя туннеля локальным (127.0.0.1) и открыл бы ему /dev/*.
# Бэкенд читает user-secrets при старте: после первого запуска скрипта (или нового адреса) перезапустите бэкенд.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
CLOUDFLARED="$(command -v cloudflared || true)"
[[ -z "$CLOUDFLARED" && -x "$HOME/.skillswap/bin/cloudflared" ]] && CLOUDFLARED="$HOME/.skillswap/bin/cloudflared"
[[ -n "$CLOUDFLARED" ]] || { echo "cloudflared не найден: установите его (docs/BACKEND-DEV.md, «Доступ из интернета»)." >&2; exit 1; }

if grep -qE '^DEV_HTTPS_KEY=.+' "$REPO/frontend/.env" 2>/dev/null; then TARGET="https://localhost:5173"; else TARGET="http://localhost:5173"; fi
curl -sk -o /dev/null --max-time 5 "$TARGET" || echo "Внимание: фронт на $TARGET не отвечает. Запустите npm run dev в frontend/." >&2

LOG="$(mktemp -t skillswap-tunnel)"
"$CLOUDFLARED" tunnel --no-autoupdate --url "$TARGET" --no-tls-verify >"$LOG" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null; rm -f "$LOG"' EXIT INT TERM

URL=""
for _ in $(seq 1 60); do
  # Адрес туннеля — несколько слов через дефис; служебный https://api.trycloudflare.com из журнала cloudflared не подходит
  URL="$(grep -oE 'https://[a-z0-9]+(-[a-z0-9]+)+\.trycloudflare\.com' "$LOG" | head -1 || true)"
  [[ -n "$URL" ]] && break
  kill -0 $PID 2>/dev/null || { cat "$LOG" >&2; echo "cloudflared завершился с ошибкой." >&2; exit 1; }
  sleep 1
done
[[ -n "$URL" ]] || { cat "$LOG" >&2; echo "Адрес туннеля не получен за 60 секунд." >&2; exit 1; }

cd "$REPO/backend/src/SkillSwap.Api"
OLD="$(dotnet user-secrets list 2>/dev/null | sed -n 's/^Frontend:BaseUrl = //p')"
dotnet user-secrets set "Frontend:BaseUrl" "$URL" >/dev/null
dotnet user-secrets set "ForwardedHeaders:ForwardLimit" "2" >/dev/null

echo
echo "Сайт доступен из интернета: $URL"
[[ "$OLD" != "$URL" ]] && echo "Frontend:BaseUrl был «$OLD», стал «$URL»: перезапустите бэкенд, чтобы ссылки в письмах вели сюда."
echo "Видео: с локальным LiveKit звонок работает только в той же сети, что и Mac; с LiveKit Cloud — откуда угодно,"
echo "но обновите URL webhook в LiveKit Cloud: $URL/api/v1/webhooks/livekit"
echo "Ctrl+C — закрыть туннель."
wait $PID
