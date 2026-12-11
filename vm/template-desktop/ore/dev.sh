#!/usr/bin/env bash
# Ore's dev server for desktop apps: Vite on :3000 with hot reload, plus the
# Electron window on the VM's desktop (display :1). If the window is closed,
# it opens again, so the preview always shows the app.
cd "$(dirname "$0")/.."
export DISPLAY="${DISPLAY:-:1}"
# Leftovers from an earlier start (Ore runs this as `bash ore/dev.sh`, so
# these patterns can't match the command that started it).
pkill -f '[v]ite' 2>/dev/null || true
pkill -f '[e]lectron' 2>/dev/null || true
sleep 0.5
export ELECTRON_DISABLE_SECURITY_WARNINGS=1

npx vite &
VITE_PID=$!
trap 'kill $VITE_PID 2>/dev/null; pkill -f "electron \. --no-sandbox" 2>/dev/null' EXIT INT TERM

until curl -sf -o /dev/null http://localhost:3000; do
  kill -0 "$VITE_PID" 2>/dev/null || exit 1
  sleep 0.3
done

(
  while kill -0 "$VITE_PID" 2>/dev/null; do
    ORE_DEV_URL=http://localhost:3000 npx electron . --no-sandbox || true
    sleep 1
  done
) &

wait "$VITE_PID"
