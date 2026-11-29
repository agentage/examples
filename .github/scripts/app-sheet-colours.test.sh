#!/usr/bin/env bash
# Tests for app-sheet-colours.sh; run from the repo root.
set -euo pipefail
script=.github/scripts/app-sheet-colours.sh
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
fail() { echo "FAIL test: $1"; exit 1; }

mkdir -p "$dir/none" "$dir/app/src/app" "$dir/app/dist/app"
$script "$dir/none" >/dev/null || fail "an extension with no app passes"
if $script "$dir/app" >/dev/null 2>&1; then fail "an app with no built sheet must fail"; fi
printf 'a{color:#0d0f17}' > "$dir/app/dist/app/a.css"
$script "$dir/app" >/dev/null || fail "a Default sheet passes"
printf 'a{color:#2E303980}' > "$dir/app/dist/app/a.css"
if $script "$dir/app" >/dev/null 2>&1; then fail "an old colour with alpha must fail"; fi
printf 'a{color:#c8c9cc}' > "$dir/app/dist/app/a.css"
if $script "$dir/app" >/dev/null 2>&1; then fail "an old colour must fail"; fi
echo "app-sheet-colours: all tests passed"
