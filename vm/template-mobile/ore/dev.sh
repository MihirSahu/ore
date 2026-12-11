#!/usr/bin/env bash
# Ore's dev server for mobile apps: Expo's web build on :3000 with hot reload.
# Ore runs this as `bash ore/dev.sh` so the pkill below can't match the
# command that started it.
cd "$(dirname "$0")/.."
pkill -f '[e]xpo start' 2>/dev/null || true
sleep 0.5
exec npx expo start --web --port 3000
