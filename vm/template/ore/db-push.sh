#!/usr/bin/env bash
# Applies new files in supabase/migrations to this app's own Supabase database.
# Ore creates that project while you work; this waits for it (up to 5 minutes).
set -euo pipefail
cd "$(dirname "$0")/.."
for _ in $(seq 1 100); do
  [ -f "$HOME/.ore-env" ] && break
  [ "${waited:-}" ] || { echo "Waiting for the Supabase project to come up..."; waited=1; }
  sleep 3
done
# shellcheck disable=SC1091
. "$HOME/.ore-env"
: "${SUPABASE_DB_URL:?The Supabase project is not ready yet. Try again in a minute.}"
supabase db push --db-url "$SUPABASE_DB_URL" --include-all --yes
