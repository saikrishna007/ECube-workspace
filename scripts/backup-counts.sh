#!/usr/bin/env bash
# Counts the rows of each table in a weekly backup's data.sql, without a
# database. Compare with supabase/restore/table_counts.sql after a restore.
# Usage: scripts/backup-counts.sh path/to/data.sql
set -euo pipefail
file="${1:?Usage: scripts/backup-counts.sh path/to/data.sql}"
awk '
  /^COPY "[a-z_]+"\."[a-z_]+" / {
    split($2, p, "\"");
    name = (p[2] == "public") ? p[4] : p[2] "." p[4];
    if (name == "auth.users" || p[2] == "public") { current = name; counts[name] = 0 } else { current = "" }
    next
  }
  /^\\\.$/ { current = ""; next }
  current != "" { counts[current]++ }
  END { for (n in counts) print n, counts[n] }
' "$file" | sort
