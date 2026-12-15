#!/usr/bin/env bash
# Applies every migration to a fresh local Postgres database and runs the
# row level security checks, then the Monday dashboard checks on the sample
# data. Local testing only; it never touches Supabase.
#
# Needs a local Postgres (16 or later) that the postgres user can reach.
# Usage: scripts/db-test.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="ecube_local_test_$$"
PSQL=(psql -v ON_ERROR_STOP=1 -q -X)

run() {
  if [ "$(id -un)" = "postgres" ]; then "$@"; else su postgres -c "$(printf '%q ' "$@")"; fi
}

cleanup() { run dropdb --if-exists "$DB" >/dev/null 2>&1 || true; }
trap cleanup EXIT

run createdb "$DB"
run "${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/local/supabase_stub.sql"

for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "Applying $(basename "$f")"
  run "${PSQL[@]}" -d "$DB" -o /dev/null -f "$f"
done

echo "Running row level security checks"
out="$(run "${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/rls_checks.sql" 2>&1)" || { echo "$out" | grep -E 'FAIL|ERROR' ; exit 1; }
echo "$out" | grep -c 'PASS' | xargs -I{} echo "{} checks passed"
if echo "$out" | grep -q 'FAIL'; then echo "$out" | grep 'FAIL'; exit 1; fi

echo "Running Monday dashboard checks against the sample data"
out="$(run "${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/dashboard_checks.sql" 2>&1)" || { echo "$out" | grep -E 'FAIL|ERROR' ; exit 1; }
echo "$out" | grep -c 'PASS' | xargs -I{} echo "{} checks passed"
if echo "$out" | grep -q 'FAIL'; then echo "$out" | grep 'FAIL'; exit 1; fi
