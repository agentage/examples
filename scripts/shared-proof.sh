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
WORK=$(mktemp -d "${TMPDIR:-/tmp}/shared-proof-XXXXXX") || exit 1
OUT=$WORK/out
mkdir -p "$OUT"
# The cli's shebang, the daemon and its children all run on this Node.
PATH="$(dirname "$NODE"):$PATH"
export PATH
export AGENTAGE_CONFIG_DIR=$WORK/config
AGENTAGE_DAEMON_PORT=${AGENTAGE_DAEMON_PORT:-$("$NODE" -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")}
export AGENTAGE_DAEMON_PORT
# 4243 is the real daemon of this machine: the proof never touches it.
if [ "$AGENTAGE_DAEMON_PORT" = 4243 ]; then
  echo 'FAIL setup: AGENTAGE_DAEMON_PORT 4243 is the real daemon; use another port' >&2
  rm -rf "$WORK"
  exit 2
fi
unset AGENTAGE_TOKEN
# Two lengths (28 and 36), so the token length that visitor reports cannot be the key's.
TOKEN="tok-$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
KEY="key-$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
BASE="http://127.0.0.1:$AGENTAGE_DAEMON_PORT"
# A stray relative path of any command lands here, where the file check sees it.
cd "$WORK" || exit 1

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
  curl -sS -f -X "$1" -H "authorization: Bearer $token" -H 'content-type: application/json' \
    ${3:+--data "$3"} "$BASE$2"
}

# One tools/call on the daemon's /mcp/<id>; an SSE answer is reduced to its data line.
mcp() {
  local body
  body=$(jq -cn --arg name "$1_$2" --argjson args "${3:-{\}}" \
    '{jsonrpc:"2.0",id:1,method:"tools/call",params:{name:$name,arguments:$args}}')
  curl -sS -X POST -H 'content-type: application/json' \
    -H 'accept: application/json, text/event-stream' --data "$body" "$BASE/mcp/$1" |
    sed -n -e 's/^data: //' -e '/^{/p' | jq -c '.result.structuredContent // .'
}

# Waits until no row is starting or stopping (30 s at most) and saves /health.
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

# Rewrites the installed neighbor manifest with a jq filter.
neighbor_manifest() {
  jq "$1" "$WORK/neighbor/package.json" >"$WORK/package.json" &&
    mv "$WORK/package.json" "$WORK/neighbor/package.json"
}

for id in neighbor visitor; do
  if [ ! -d "$ROOT/extensions/$id/dist" ]; then
    echo "FAIL setup: extensions/$id has no dist (npm run build first)"
    exit 1
  fi
  cp -a "$ROOT/extensions/$id" "$WORK/$id"
done
cp "$WORK/neighbor/package.json" "$WORK/neighbor.package.json"

echo "node $("$NODE" --version), cli $("$CLI" --version), AGENTAGE_CONFIG_DIR=$AGENTAGE_CONFIG_DIR"
step install-neighbor "$CLI" extension install "$WORK/neighbor"
step install-visitor "$CLI" extension install "$WORK/visitor"

# a, b: values through agentage config; secrets only through stdin.
printf '%s' "$KEY" | step config-key "$CLI" config set neighbor.private-key
printf '%s' "$TOKEN" | step config-token "$CLI" config set neighbor.api-token
step config-nick "$CLI" config set shared.userNickName=ann
# Values other than the defaults (hello, 5), so a read of the default cannot pass.
step config-greeting "$CLI" config set neighbor.greeting=howdy
step config-page-size "$CLI" config set neighbor.pageSize=3
step config-get-nick "$CLI" config get shared.userNickName
step config-list-shared "$CLI" config list shared
step config-list "$CLI" config list
step config-bad-type "$CLI" config set neighbor.pageSize=many
step config-undeclared "$CLI" config set neighbor.colour=red
step config-get-secret "$CLI" config get neighbor.api-token
settle configured

# c, d, e, f, l: both surfaces.
step add "$CLI" neighbor add 'hello from ann'
step cli-recent "$CLI" neighbor recent --json
step cli-report "$CLI" visitor report --json
step cli-forbidden "$CLI" visitor forbidden --json
step cli-seal "$CLI" visitor seal --json
step mcp-recent mcp neighbor recent
step mcp-report mcp visitor report
step mcp-forbidden mcp visitor forbidden
step mcp-seal mcp visitor seal
step values-api host GET /host/values

# a: unset gives the empty default back, read as an empty string on both surfaces.
step config-unset "$CLI" config unset shared.userNickName
step config-get-default "$CLI" config get shared.userNickName
settle unset
step cli-recent-default "$CLI" neighbor recent --json
step mcp-report-default mcp visitor report
step config-nick-again "$CLI" config set shared.userNickName=ann
settle again

# j: types of both, then a renamed key that visitor uses.
step types-neighbor "$CLI" extension types --dir "$WORK/neighbor" --check
step types-visitor "$CLI" extension types --dir "$WORK/visitor" --check
neighbor_manifest '.agentage.settings.salutation = .agentage.settings.greeting | del(.agentage.settings.greeting)'
step types-renamed "$CLI" extension types --dir "$WORK/visitor" --check --json
cp "$WORK/neighbor.package.json" "$WORK/neighbor/package.json"
step types-restored "$CLI" extension types --dir "$WORK/visitor" --check

# h: the cli commands with no daemon.
step daemon-stop "$CLI" daemon stop
step offline-recent "$CLI" neighbor recent --json
step offline-report "$CLI" visitor report --json
step offline-health curl -sS -m 3 "$BASE/health"
step daemon-start "$CLI" daemon start
settle restarted

# i: revocation, then the share comes back.
neighbor_manifest 'del(.agentage.settings.greeting.share)'
step reload host POST /host/extensions/neighbor/reload '{}'
settle dropped
step cli-revoked "$CLI" visitor report --json
step mcp-revoked mcp visitor report
cp "$WORK/neighbor.package.json" "$WORK/neighbor/package.json"
step reload-restored host POST /host/extensions/neighbor/reload '{}'
settle restored
step cli-restored "$CLI" visitor report --json
step mcp-restored mcp visitor report
# Recovery with one more action: a reload of visitor itself.
step reload-visitor host POST /host/extensions/visitor/reload '{}'
settle visitor-reloaded
step mcp-recovered mcp visitor report

# i2: revoke and restore twice more in this one daemon session: the greeting, the token and the
# notes shares dropped, the journal share from write to read (a :write use then fails), each back.
cycle() {
  local name=$1 drop=$2 n
  for n in 1 2; do
    neighbor_manifest "$drop"
    step "$name-reload-drop-$n" host POST /host/extensions/neighbor/reload '{}'
    settle "$name-dropped-$n"
    step "$name-cli-dropped-$n" "$CLI" visitor report --json
    step "$name-mcp-dropped-$n" mcp visitor report
    cp "$WORK/neighbor.package.json" "$WORK/neighbor/package.json"
    step "$name-reload-back-$n" host POST /host/extensions/neighbor/reload '{}'
    settle "$name-back-$n"
    step "$name-cli-back-$n" "$CLI" visitor report --json
    step "$name-mcp-back-$n" mcp visitor report
  done
}
cycle greeting 'del(.agentage.settings.greeting.share)'
cycle journal '.agentage.databases.journal.share = "read"'
cycle token '.agentage.secrets |= map(if type == "object" and .name == "api-token" then .name else . end)'
cycle notes 'del(.agentage.databases.notes.share)'

# m: a second user. The daemon reads auth.json every 2 s and restarts the children as that user
# (the sub of the platform token, no network); the same handles then open another folder.
sign_in() {
  local payload
  payload=$(printf '{"sub":"%s"}' "$1" | "$NODE" -e "process.stdout.write(require('fs').readFileSync(0).toString('base64url'))")
  printf '{"issuer":"http://127.0.0.1:9","platformPats":{"http://127.0.0.1:9":{"token":"aga_h.%s.s"}}}' \
    "$payload" >"$AGENTAGE_CONFIG_DIR/auth.json"
  sleep 3
  settle "$2"
}
step bob-signin sign_in user_bob bob
step mcp-bob-recent mcp neighbor recent
step mcp-bob-add mcp neighbor add '{"text":"hello from bob"}'
step mcp-bob-report mcp visitor report
rm -f "$AGENTAGE_CONFIG_DIR/auth.json"
sleep 3
settle local
step mcp-local-recent mcp neighbor recent

# The daemon log is whole once it stops; the judge reads it after.
step daemon-stop-final "$CLI" daemon stop
"$NODE" "$ROOT/scripts/shared-proof-check.mjs" "$OUT" "$AGENTAGE_CONFIG_DIR" "$TOKEN" "$KEY" "$WORK"
