#!/usr/bin/env bash
# Render the six felucca patterns to WAV plus a render manifest (tempo) for vizard.
# Needs FELUCCA_LAUNCHER: the agent-felucca plugin's scripts/run-managed.js (or a felucca CLI entry point).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
F="${FELUCCA_LAUNCHER:?set FELUCCA_LAUNCHER to agent-felucca scripts/run-managed.js}"
cd "$ROOT/audio"
for p in pocket-chiptune cathedral-tonewheel midnight-acid neon-groovebox crystal-marimba silk-road-resonator; do
  extra=()
  [ "$p" = crystal-marimba ] && extra=(--engine crystal-marimba.engine.mjs)
  node "$F" render "$p.pattern.json" --out "$p.wav" --format pcm16 --manifest "${extra[@]}" > /dev/null
  echo "audio: $p.wav"
done
