#!/usr/bin/env bash
# Security check for the repository. Run: npm run check:security
# Looks at files tracked by git (and staged ones) for:
#   1. any .env file other than .env.example
#   2. the service role key, or code that uses it
#   3. things that look like secrets: JWTs, Supabase secret keys, private keys,
#      Google OAuth client secrets, long API keys in assignments
#   4. the browser security headers in public/_headers (docs/SECURITY_REVIEW.md)
# Exits 1 if anything is found. It prints file names and line numbers only,
# never the matching text, so a found secret is not copied into logs.
set -uo pipefail
cd "$(dirname "$0")/.."

found=0
files=$(git ls-files --cached --others --exclude-standard | grep -v -E '^(package-lock\.json|docs/reference/)')

envs=$(echo "$files" | grep -E '(^|/)\.env($|\.)' | grep -v -E '(^|/)\.env\.example$' || true)
if [ -n "$envs" ]; then
  echo "FAIL: .env file in the repository:"; echo "$envs"; found=1
fi

check() {
  local label="$1" pattern="$2" exclude="${3:-}"
  local hits
  hits=$(echo "$files" | { if [ -n "$exclude" ]; then grep -v -E "$exclude"; else cat; fi; } \
    | xargs -d '\n' grep -n -I -E -l "$pattern" 2>/dev/null || true)
  if [ -n "$hits" ]; then
    echo "FAIL: $label in:"; echo "$hits" | sed 's/^/  /'; found=1
  fi
}

# The role name may appear in the local test stand-in and in this script.
check 'service role key use' 'service_role|SERVICE_ROLE|serviceRole' '^(supabase/tests/local/|scripts/security-check\.sh|docs/)'
check 'a JWT (token or key)' 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}'
check 'a Supabase secret key' 'sb_secret_[A-Za-z0-9_-]{10,}'
check 'a private key' '-----BEGIN [A-Z ]*PRIVATE KEY-----'
check 'a Google OAuth client secret' 'GOCSPX-[A-Za-z0-9_-]{10,}'
check 'a long key in an assignment' '(api[_-]?key|secret|token|password)["'"'"']?\s*[:=]\s*["'"'"'][A-Za-z0-9_\-]{24,}["'"'"']' '^scripts/security-check\.sh$'

for h in "Content-Security-Policy: default-src 'self'" "frame-ancestors 'none'" "X-Content-Type-Options: nosniff" "X-Frame-Options: DENY" "Strict-Transport-Security:"; do
  if ! grep -q -F "$h" public/_headers 2>/dev/null; then
    echo "FAIL: public/_headers is missing: $h"; found=1
  fi
done
if grep -q -E "script-src[^;]*'unsafe-(inline|eval)'" public/_headers 2>/dev/null; then
  echo "FAIL: public/_headers lets scripts run inline or from text"; found=1
fi

if [ "$found" -eq 0 ]; then
  echo "Security check passed: no .env file, no service role key, nothing that looks like a secret; security headers in place."
fi
exit "$found"
