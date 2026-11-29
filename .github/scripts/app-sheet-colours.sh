#!/usr/bin/env bash
# Fails when an extension with an app has no built sheet, or the sheet holds an old palette colour.
set -euo pipefail
dir=${1:?extension folder}
[ -d "$dir/src/app" ] || exit 0
ls "$dir"/dist/app/*.css
if grep -oiE '#(1f2028|2e3039|3a3d4a|a9adc1|f5a623|d97706|f08a7e|5fd08f|8fa8ff|c8c9cc)([0-9a-f]{2})?\b' "$dir"/dist/app/*.css; then
  echo "::error::$dir/dist/app holds an old palette colour"
  exit 1
fi
