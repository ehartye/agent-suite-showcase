#!/usr/bin/env bash
# Render one scene with agent-vizard: render.sh <scene> [maxSeconds]
# Needs AGENT_VIZARD_LAUNCHER: the agent-vizard (>= 0.2.0) plugin's scripts/run-managed.js.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
V="${AGENT_VIZARD_LAUNCHER:?set AGENT_VIZARD_LAUNCHER to agent-vizard scripts/run-managed.js}"
cd "$ROOT/scenes/$1"
mkdir -p out
extra=()
[ -n "${2:-}" ] && extra=(--max-seconds "$2")
node "$V" render "$1.vizard.json" -o "out/$1.mp4" --contact-sheet "out/$1.sheet.png" "${extra[@]}" --json > out/receipt.json
node -e "const r=require('./out/receipt.json');console.log('video:', r.outputPath, r.frameCount + ' frames', Math.round(r.bytes/1024) + ' KB')"
