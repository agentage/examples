#!/usr/bin/env bash
# optional-widget-tests: true in ci.yml runs test:e2e only where a folder has it. A folder that uses Playwright must
# keep that script, or its Playwright and axe tests go with no red check. Run from the repo root.
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
fail() { echo "FAIL test: $1"; exit 1; }

has_suite() { jq -e '.scripts["test:e2e"] | type == "string"' "$1" >/dev/null 2>&1; }
# Playwright in the dependencies of the package, or a playwright.config.* file beside it.
uses_playwright() {
  jq -e '[(.dependencies // {}), (.devDependencies // {})] | add | keys | any(. == "playwright" or startswith("@playwright/"))' "$1" >/dev/null 2>&1 ||
    ls "$(dirname "$1")"/playwright.config.* >/dev/null 2>&1
}
# True for a folder that uses Playwright and has no test:e2e script.
unguarded() { uses_playwright "$1" && ! has_suite "$1"; }

mkdir -p "$dir/pw" "$dir/ok" "$dir/plain"
echo '{"devDependencies":{"@playwright/test":"1.50.0"}}' > "$dir/pw/package.json"
unguarded "$dir/pw/package.json" || fail "a folder that uses Playwright without test:e2e is not seen"
echo '{"devDependencies":{"@playwright/test":"1.50.0"},"scripts":{"test:e2e":"playwright test"}}' > "$dir/ok/package.json"
unguarded "$dir/ok/package.json" && fail "a folder with test:e2e is seen without it"
echo '{"devDependencies":{"vitest":"3"}}' > "$dir/plain/package.json"
unguarded "$dir/plain/package.json" && fail "a folder with no Playwright is seen as one"
touch "$dir/plain/playwright.config.ts"
unguarded "$dir/plain/package.json" || fail "a playwright.config file is not seen"

for pkg in extensions/*/package.json; do
  id=$(basename "$(dirname "$pkg")")
  unguarded "$pkg" &&
    fail "extensions/$id uses Playwright and has no test:e2e script: optional-widget-tests: true would skip those tests"
done
echo "PASS optional-widget-tests tests"
