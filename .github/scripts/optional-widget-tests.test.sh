#!/usr/bin/env bash
# optional-widget-tests: true in ci.yml runs test:e2e only where a folder has it; a folder with a Playwright
# suite must keep that script, or its tests go with no red check. Run from the repo root.
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
fail() { echo "FAIL test: $1"; exit 1; }

has_suite() { jq -e '.scripts["test:e2e"] | type == "string"' "$1" >/dev/null 2>&1; }

echo '{"scripts":{"test":"vitest run"}}' > "$dir/none"
if has_suite "$dir/none"; then fail "a package without test:e2e passes the check"; fi
for id in probe fixture; do
  has_suite "extensions/$id/package.json" ||
    fail "extensions/$id has no test:e2e script: optional-widget-tests: true would skip its Playwright and axe tests"
done
echo "PASS optional-widget-tests tests"
