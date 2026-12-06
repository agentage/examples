#!/usr/bin/env bash
# Runs after `up --docker` in this folder (the kit CI hook). The gate installs the folder on the
# daemon of its cli case (agentage/e2e tests/neighbor/p0/cli.test.ts), and the daemon runs a local
# folder from its dist.
set -euo pipefail
npm run build
