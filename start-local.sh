#!/usr/bin/env bash
set -euo pipefail

export PORT="${PORT:-3000}"
export HOST="${HOST:-0.0.0.0}"
export OPENCODE_HOST="${OPENCODE_HOST:-127.0.0.1}"
export OPENCODE_PORT="${OPENCODE_PORT:-4096}"
export OPENCODE_SERVER_URL="${OPENCODE_SERVER_URL:-http://127.0.0.1:4096}"
export OPENCODE_AUTO_START="${OPENCODE_AUTO_START:-true}"

echo "[Midad Local] Starting platform on http://127.0.0.1:${PORT}"
echo "[Midad Local] Target OpenCode server: ${OPENCODE_SERVER_URL}"

OPENCODE_BIN=""
if [ -x "./node_modules/.bin/opencode" ]; then
  OPENCODE_BIN="./node_modules/.bin/opencode"
elif command -v opencode >/dev/null 2>&1; then
  OPENCODE_BIN="$(command -v opencode)"
fi

if [ -n "${OPENCODE_BIN}" ]; then
  echo "[Midad Local] Launching ${OPENCODE_BIN} serve on ${OPENCODE_HOST}:${OPENCODE_PORT}..."
  "${OPENCODE_BIN}" serve --hostname "${OPENCODE_HOST}" --port "${OPENCODE_PORT}" &
  OPENCODE_PID=$!
  trap 'kill ${OPENCODE_PID} 2>/dev/null || true' EXIT
  sleep 2
else
  echo "[Midad Local] opencode CLI not found; runtime will initialize local server on ${OPENCODE_HOST}:${OPENCODE_PORT}."
fi

exec npx tsx server.ts
