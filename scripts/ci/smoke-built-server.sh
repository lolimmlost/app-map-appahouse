#!/usr/bin/env bash
# Starts the built server from a copy of .output in an empty folder, the way
# the Docker image runs it: no node_modules from the repo to fall back on.
# A dependency the bundle can't find (like pg-types) shows up here as a 500
# or "Cannot find module", instead of in production.
#
# There is no database, so /api/health should answer 503, not 500.
set -euo pipefail

PORT="${PORT:-4790}"
DIR="$(mktemp -d)"
cp -r .output "$DIR/"
cd "$DIR"

PORT="$PORT" \
DATABASE_URL="postgres://smoke:smoke@127.0.0.1:1/none" \
BETTER_AUTH_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")" \
BETTER_AUTH_URL="http://localhost:$PORT" \
  node .output/server/index.mjs > server.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true; rm -rf "$DIR"' EXIT

for _ in $(seq 1 30); do
  curl -s -o /dev/null "http://localhost:$PORT/" && break
  sleep 1
done

fail=0
health=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/api/health")
root=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/")
echo "/api/health: $health (503 expected without a database)"
echo "/: $root"
[ "$health" = "500" ] && { echo "::error::/api/health returned 500"; fail=1; }
[ "$health" = "000" ] && { echo "::error::server did not answer"; fail=1; }
[ "$root" = "500" ] && { echo "::error::/ returned 500"; fail=1; }
if grep -qE "Cannot find module|MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND" server.log; then
  echo "::error::the built server is missing a module"
  grep -E "Cannot find module|MODULE_NOT_FOUND" server.log | sort -u | head -5
  fail=1
fi
[ "$fail" = 0 ] || { echo "--- server log"; tail -40 server.log; }
exit "$fail"
