#!/usr/bin/env bash
# Rebuild the earlier six music videos: felucca audio, agent-sprites art, then vizard videos in scenes/<scene>/out/.
# Set FELUCCA_LAUNCHER, AGENT_SPRITES_LAUNCHER and AGENT_VIZARD_LAUNCHER first. They are no longer published.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$ROOT/scripts/render-audio.sh"
for s in arcade rose crystal drivein observatory shadow; do
  "$ROOT/scripts/build-art.sh" "$s"
  "$ROOT/scripts/render.sh" "$s"
done
echo "Done. Videos are in scenes/<scene>/out/."
