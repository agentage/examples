#!/usr/bin/env bash
# The D125 proof on a throwaway daemon; usage and criteria: extensions/visitor/README.md.
set -uo pipefail
if [ $# -ne 2 ]; then
  echo 'usage: scripts/shared-proof.sh <agentage cli binary> <node binary>' >&2
  exit 2
fi
CLI=$(realpath "$1")
NODE=$(realpath "$2")
ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d "${TMPDIR:-/tmp}/shared-proof-XXXXXX")
OUT=$WORK/out
mkdir -p "$OUT"
# The cli's shebang, the daemon and its children all run on this Node.
PATH="$(dirname "$NODE"):$PATH"
export PATH
export AGENTAGE_CONFIG_DIR=$WORK/config
AGENTAGE_DAEMON_PORT=${AGENTAGE_DAEMON_PORT:-$("$NODE" -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")}
export AGENTAGE_DAEMON_PORT
unset AGENTAGE_TOKEN
TOKEN="tok-$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
KEY="key-$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
BASE="http://127.0.0.1:$AGENTAGE_DAEMON_PORT"

cleanup() {
  "$CLI" daemon stop >/dev/null 2>&1
  if [ "${KEEP:-}" = 1 ]; then echo "kept $WORK"; else rm -rf "$WORK"; fi
}
trap cleanup EXIT

# One step: stdout, stderr and the exit code under out/<name>; the judge reads them, never a guess.
step() {
  local name=$1
  shift
  "$@" >"$OUT/$name.out" 2>"$OUT/$name.err"
  echo $? >"$OUT/$name.code"
}

host() {
  local token
  token=$(jq -r .hostToken "$AGENTAGE_CONFIG_DIR/daemon.json")
  curl -sS -X "$1" -H "authorization: Bearer $token" -H 'content-type: application/json' \
    ${3:+--data "$3"} "$BASE$2"
}

# One tools/call on the daemon's /mcp/<id>; an SSE answer is reduced to its data line.
mcp() {
  local body
  body=$(jq -cn --arg name "$1_$2" '{jsonrpc:"2.0",id:1,method:"tools/call",params:{name:$name,arguments:{}}}')
  curl -sS -X POST -H 'content-type: application/json' \
    -H 'accept: application/json, text/event-stream' --data "$body" "$BASE/mcp/$1" |
    sed -n -e 's/^data: //' -e '/^{/p' | jq -c '.result.structuredContent // .'
}

# Waits until both rows leave starting (30 s at most) and saves /health.
settle() {
  for _ in $(seq 60); do
    host GET /health >"$OUT/$1.health" 2>/dev/null
    if ! jq -e '[.extensions[]? | select(.state == "starting" or .state == "stopping")] | length > 0' \
      "$OUT/$1.health" >/dev/null 2>&1; then
      return
    fi
    sleep 0.5
  done
}

for id in neighbor visitor; do
  if [ ! -d "$ROOT/extensions/$id/dist" ]; then
    echo "FAIL setup: extensions/$id has no dist (npm run build first)"
    exit 1
  fi
  cp -a "$ROOT/extensions/$id" "$WORK/$id"
done

echo "node $("$NODE" --version), cli $("$CLI" --version), AGENTAGE_CONFIG_DIR=$AGENTAGE_CONFIG_DIR"
step install-neighbor "$CLI" extension install "$WORK/neighbor"
step install-visitor "$CLI" extension install "$WORK/visitor"
step config-nick "$CLI" config set shared.userNickName=ann
printf '%s' "$TOKEN" | step config-token "$CLI" config set neighbor.api-token
printf '%s' "$KEY" | step config-key "$CLI" config set neighbor.private-key
settle configured
step add "$CLI" neighbor add 'hello from ann'
step cli-recent "$CLI" neighbor recent --json
step cli-report "$CLI" visitor report --json
step cli-forbidden "$CLI" visitor forbidden --json
step mcp-recent mcp neighbor recent
step mcp-report mcp visitor report
step mcp-forbidden mcp visitor forbidden

jq 'del(.agentage.settings.greeting.share)' "$WORK/neighbor/package.json" >"$WORK/package.json" &&
  mv "$WORK/package.json" "$WORK/neighbor/package.json"
step reload host POST /host/extensions/neighbor/reload '{}'
settle dropped

"$NODE" "$ROOT/scripts/shared-proof-check.mjs" "$OUT" "$AGENTAGE_CONFIG_DIR" "$TOKEN" "$KEY"
