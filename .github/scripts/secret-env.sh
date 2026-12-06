#!/usr/bin/env bash
# Prints one AGENTAGE_SECRET_<NAME>=off line per declared secret (a string or an object with name).
set -euo pipefail
jq -r '.agentage.secrets // [] | .[] | (.name? // .) | "AGENTAGE_SECRET_\(ascii_upcase | gsub("-"; "_"))=off"' "$1"
