#!/usr/bin/env bash
# Applies every migration to a fresh local Postgres database, loads 3,000
# sample rows and times every list query as management and as a team member.
# Fails if any takes 2 seconds or more. Local testing only.
# Usage: npm run test:speed
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="ecube_local_speed_$$"
PSQL=(psql -v ON_ERROR_STOP=1 -q -X)

run() {
  if [ "$(id -un)" = "postgres" ]; then "$@"; else su postgres -c "$(printf '%q ' "$@")"; fi
}

cleanup() { run dropdb --if-exists "$DB" >/dev/null 2>&1 || true; }
trap cleanup EXIT

run createdb "$DB"
run "${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/local/supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  run "${PSQL[@]}" -d "$DB" -o /dev/null -f "$f"
done

echo "Timing list queries on 3,000 sample rows"
out="$(run "${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/local/speed_checks.sql" 2>&1)" || { echo "$out" | grep -E 'SLOW|ERROR|canceling'; exit 1; }
echo "$out" | grep -oE 'FAST: .*' | sed 's/^FAST: /  /'
echo "All list queries finished in under 2 seconds."
