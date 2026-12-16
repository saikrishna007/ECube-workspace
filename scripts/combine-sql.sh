#!/usr/bin/env bash
# Joins the database files into one file each, to paste into a Supabase
# project's SQL editor (docs/GO_LIVE.md). Writes into go-live/ (not committed).
#   go-live/ecube-migrations.sql   every migration, in number order, all or nothing
#   go-live/ecube-test-sample-data.sql   the sample data, for ecube-test ONLY
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/go-live"
mkdir -p "$OUT"

files=("$ROOT"/supabase/migrations/*.sql)
first="$(basename "${files[0]}")"; last="$(basename "${files[-1]}")"
{
  echo "-- ECube Workspace: every database migration, ${first} to ${last}, in number order."
  echo "-- Paste the whole file into the SQL editor of ecube-test first, then of ecube-live."
  echo "-- It runs as one transaction: if any part fails, nothing is applied."
  echo "-- Only for a NEW, empty project. On a project that already has some of"
  echo "-- these, apply the missing files one by one (docs/RUNNING_MIGRATIONS.md)."
  echo "begin;"
  for f in "${files[@]}"; do
    echo
    echo "-- ================= $(basename "$f") ================="
    cat "$f"
    echo
  done
  echo "commit;"
} > "$OUT/ecube-migrations.sql"

{
  echo "-- ECube Workspace: SAMPLE DATA. Run on ecube-test ONLY, never on ecube-live."
  echo "-- Run it after the first person has signed in to ecube-test (records need"
  echo "-- owners). Running it again adds nothing twice."
  echo "begin;"
  for f in "$ROOT"/supabase/seed/*.sql; do
    echo
    echo "-- ================= $(basename "$f") ================="
    cat "$f"
    echo
  done
  echo "commit;"
} > "$OUT/ecube-test-sample-data.sql"

echo "Wrote $OUT/ecube-migrations.sql ($(wc -c < "$OUT/ecube-migrations.sql") bytes, ${#files[@]} migrations)"
echo "Wrote $OUT/ecube-test-sample-data.sql"
