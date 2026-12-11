#!/usr/bin/env bash
# Build one scene's agent-sprites art from its generator: build-art.sh <scene>
# Needs AGENT_SPRITES_LAUNCHER: the agent-sprites plugin's scripts/run-managed.js.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
S="${AGENT_SPRITES_LAUNCHER:?set AGENT_SPRITES_LAUNCHER to agent-sprites scripts/run-managed.js}"
cd "$ROOT/scenes/$1/art"
node "$S" build sprite-project.json --json > build-report.json
node -e "const r=require('./build-report.json');console.log('art: $1', r.ok ? 'ok' : 'FAILED', (r.errors||[]).map(e=>e.message).join('; '));process.exit(r.ok?0:1)"
rm -f build-report.json
