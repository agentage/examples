#!/usr/bin/env bash
# Tests for secret-env.sh; run from the repo root.
set -euo pipefail
script=.github/scripts/secret-env.sh
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
fail() { echo "FAIL test: $1"; exit 1; }

echo '{"agentage":{"secrets":["release-read",{"name":"db-url"}]}}' > "$dir/both"
want=$'AGENTAGE_SECRET_RELEASE_READ=off\nAGENTAGE_SECRET_DB_URL=off'
[ "$($script "$dir/both")" = "$want" ] || fail "string and object names are both read"
echo '{"agentage":{}}' > "$dir/none"
[ -z "$($script "$dir/none")" ] || fail "no secrets prints nothing"
for p in extensions/*/package.json; do $script "$p" >/dev/null || fail "$p parses"; done
echo "PASS secret-env tests"
