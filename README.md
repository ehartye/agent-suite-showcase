# agent-suite-showcase

Six pixel-art music videos, each made end to end by three plugins working together:

- [agent-felucca](https://github.com/ehartye/agent-felucca) plays the track,
- [agent-sprites](https://github.com/ehartye/agent-sprites) draws every pixel of the scene,
- [agent-vizard](https://github.com/ehartye/agent-vizard) pours its light into a window, screen or crystal ball, makes the sprites react to the music, and renders the MP4.

**Gallery:** https://ehartye.github.io/agent-suite-showcase/

| Scene | vizard scene | felucca track | Format |
|---|---|---|---|
| Arcade After Hours | Atari C240 on the cabinet screen | Pocket Chiptune | 16:9, 960×540 |
| The Rose Window | EYESY Orbit through stained glass | Cathedral Tonewheel | 1:1, 720×720 |
| The Crystal Ball | DX7 Wireframe inside the ball | Midnight Acid 303 | 16:9, 960×540 |
| Drive-In Double Feature | Horizon World on the movie screen | Neon Groovebox 909 | 21:9, 1120×480 |
| The Observatory | Custom GLSL aurora through the dome slit | Crystal Marimba | 9:16, 540×960 |
| The Shadow Theatre | Zenith World as shadows on lit cloth | Silk Road Resonator | 16:9, 960×540 |

## Embedding a video on another site

Every video and poster is served from the gallery, so a plugin's site can embed one without copying files:

```html
<video src="https://ehartye.github.io/agent-suite-showcase/media/rose.mp4"
       poster="https://ehartye.github.io/agent-suite-showcase/media/rose.jpg"
       controls preload="none" playsinline width="720" height="720"></video>
```

Media names: `arcade`, `rose`, `crystal`, `drivein`, `observatory`, `shadow` (`.mp4` and `.jpg`).

## Layout

```
audio/              felucca/pattern@1 files (8 loops each) and the custom Crystal Marimba engine
scenes/lib.mjs      shared agent-sprites drawing helpers, including the recurring vizard and pixies
scenes/<scene>/
  art/generate.mjs        agent-sprites generator: emits named native shapes as build operations
  art/sprite-project.json agent-sprites build config
  art/build/              agent-sprites build output: sheet, Aseprite atlas, manifest, editable project
  <scene>.vizard.json     vizard/project@1: stage rectangle, sprite layers, reactions and timeline
scripts/            rebuild scripts
site/               the gallery page and its media (published to GitHub Pages)
```

## Rebuilding

Needs Node 24 or later, Git Bash or another POSIX shell, and the three plugins installed and set up
(agent-vizard 0.2.0 or later, which added sprite layers). Point the scripts at each plugin's launcher:

```sh
export FELUCCA_LAUNCHER=<agent-felucca plugin>/scripts/run-managed.js
export AGENT_SPRITES_LAUNCHER=<agent-sprites plugin>/scripts/run-managed.js
export AGENT_VIZARD_LAUNCHER=<agent-vizard plugin>/scripts/run-managed.js

scripts/rebuild-all.sh           # audio, art and video for all six, copied into site/media
scripts/render-audio.sh          # just the six WAVs (and their tempo manifests) under audio/
scripts/build-art.sh rose        # one scene's sprites
scripts/render.sh rose 4         # one scene's video, clamped to 4 seconds for a draft
```

The WAVs are not committed; `render-audio.sh` recreates them. The `.wav.json` manifests that felucca writes
carry each track's tempo, which the vizard projects read through `audio.feluccaMeta`.
Posters (`site/media/*.jpg`) are frames picked by hand.

## Licence

MIT, see [LICENSE](LICENSE). `audio/crystal-marimba.engine.mjs` comes from agent-felucca (MIT).
agent-vizard is MPL-2.0 and builds on [VizardFM](https://github.com/grownseed/vizardfm); its renderer is
a tool here, and none of its code is copied into this repository.
