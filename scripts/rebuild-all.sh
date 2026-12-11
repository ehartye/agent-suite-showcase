#!/usr/bin/env bash
# Rebuild everything: felucca audio, agent-sprites art, vizard videos, then copy the videos into site/media.
# Set FELUCCA_LAUNCHER, AGENT_SPRITES_LAUNCHER and AGENT_VIZARD_LAUNCHER first (see README).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$ROOT/scripts/render-audio.sh"
for s in arcade rose crystal drivein observatory shadow; do
  "$ROOT/scripts/build-art.sh" "$s"
  "$ROOT/scripts/render.sh" "$s"
  cp "$ROOT/scenes/$s/out/$s.mp4" "$ROOT/site/media/$s.mp4"
done
echo "Done. Posters in site/media/*.jpg are frames chosen by hand; refresh them if a scene changes."
