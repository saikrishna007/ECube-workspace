#!/usr/bin/env bash
# Records the clickable demo's answers from a local sample database.
# Local only: it never touches Supabase. See scripts/demo/README.md.
#
# Needs: a local Postgres the postgres user can reach (as for npm run test:db),
# a PostgREST binary (POSTGREST_BIN), and Playwright with Chromium.
# Writes src/demo/data/demo-data.json and src/demo/recorded.ts.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
: "${POSTGREST_BIN:?Set POSTGREST_BIN to the path of a PostgREST binary}"
DB=ecube_demo
WORK="$(mktemp -d)"
SECRET="local-only-demo-secret-0123456789abcdef"
PSQL=(psql -v ON_ERROR_STOP=1 -q -X -o /dev/null)
run() { if [ "$(id -un)" = "postgres" ]; then "$@"; else su postgres -c "$(printf '%q ' "$@")"; fi; }

cleanup() {
  [ -n "${PGRST_PID:-}" ] && kill "$PGRST_PID" 2>/dev/null || true
  [ -n "${APP_PID:-}" ] && kill "$APP_PID" 2>/dev/null || true
  pkill -f "vite preview --outDir $WORK/app" 2>/dev/null || true
  run dropdb --if-exists "$DB" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "Building the sample database"
run dropdb --if-exists "$DB" >/dev/null 2>&1 || true
run createdb "$DB"
run "${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/local/supabase_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do run "${PSQL[@]}" -d "$DB" -f "$f"; done
run "${PSQL[@]}" -d "$DB" -f "$ROOT/scripts/demo/demo-people.sql"
# Each sample file twice: the second run settles dates that depend on the first.
for f in "$ROOT"/supabase/seed/*.sql; do run "${PSQL[@]}" -d "$DB" -f "$f"; run "${PSQL[@]}" -d "$DB" -f "$f"; done

echo "Starting PostgREST on port 3301"
cat > "$WORK/pgrst.conf" <<CONF
db-uri = "postgres://authenticator:local-only@127.0.0.1:5432/$DB"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = 3301
CONF
"$POSTGREST_BIN" "$WORK/pgrst.conf" > "$WORK/pgrst.log" 2>&1 &
PGRST_PID=$!

echo "Building the app for recording"
cd "$ROOT"
VITE_SUPABASE_URL=https://record.supabase.co VITE_SUPABASE_ANON_KEY=record-anon npx vite build --outDir "$WORK/app" --logLevel error
npx vite preview --outDir "$WORK/app" --port 4175 --strictPort > "$WORK/app.log" 2>&1 &
APP_PID=$!
sleep 4

echo "Recording (a few minutes)"
APP_URL=http://localhost:4175 POSTGREST_URL=http://localhost:3301 JWT_SECRET="$SECRET" node "$ROOT/scripts/demo/record-demo.cjs" "$ROOT"
