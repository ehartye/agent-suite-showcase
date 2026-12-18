# Play the Light

Eleven musical worlds share one gallery. Guide a ship with light, send a pearl through a cascade
of chimes or grow a choir in a moonlit garden. The browser performs the score and your part together.

- [agent-beeps](https://github.com/ehartye/agent-beeps) composes each song and exports it as a score,
- [agent-felucca](https://github.com/ehartye/agent-felucca) synthesizes every note in an AudioWorklet, both the band and the visitor's instrument,
- [agent-sprites](https://github.com/ehartye/agent-sprites) draws every sprite with a matching normal map,
- [agent-vizard](https://github.com/ehartye/agent-vizard) renders a custom shader per pixel-art piece into the scene, driven by exact note events,
- [agent-phaser](https://github.com/ehartye/agent-phaser) guides the five pixel-art stages and browser checks,
- [agent-meshes](https://github.com/ehartye/agent-meshes) supplies the animated characters and instruments for six 3D pieces built with [agent-engine](https://github.com/ehartye/agent-engine).

[Open the Play the Light gallery](https://ehartye.github.io/agent-suite-showcase/)

## Pixel-art instruments

| Piece | You | Songs | Worlds |
|---|---|---|---|
| [Lantern Choir](https://ehartye.github.io/agent-suite-showcase/lantern-choir/) | tap lantern spirits to sing; neighbours harmonize | Harbor Vespers, Paper Festival, Tide of Wishes | harbor night, festival dusk, first snow |
| [Weather Engine](https://ehartye.github.io/agent-suite-showcase/weather-engine/) | blow the wind, ring chimes, call lightning | Squall Line, After the Rain | meadow, mesa, alpine |
| [Clockwork Orchestra](https://ehartye.github.io/agent-suite-showcase/clockwork-orchestra/) | pin a tune on the music-box drum | Tin Parade, Porcelain Waltz | brass, porcelain, midnight |
| [Night Garden](https://ehartye.github.io/agent-suite-showcase/night-garden/) | plant seeds that grow into voices | Moonflower, Glowworm Reel | moon garden, dawn garden, glow cave |
| [Orbit Song](https://ehartye.github.io/agent-suite-showcase/orbit-song/) | fling comets that sing as they pass the planets | Cold Orbit, Escape Velocity | blue nebula, red giant, binary suns |

Each pixel-art piece has a song switcher, a world switcher and three knobs, works with a keyboard and touch, and
respects reduced motion.

### How a pixel-art piece is put together

- **Band.** Each song is a `beeps/song@1` file (`live/music/src`) written for four parts. `beeps song score`
  exports a `beeps/score@1`; a `felucca/arrangement@1` (`live/music/felucca`) gives each part a felucca engine
  and preset; `felucca live-score` compiles it to `live/public/scores/*.live.json`, which `playScore` performs
  sample for sample like the CLI render. Two band decks take turns, so a new song starts at once while the old
  one fades out and releases unheard.
- **Hand.** A second felucca is the visitor's instrument. Its notes take their pitches from the chord sounding
  now (`Band.tonesAt`), so anything the visitor plays fits the song.
- **Stage.** Phaser 4.2.1 with its own audio off, set up with agent-phaser's skills. Sprites are agent-sprites
  Aseprite atlases with normal-map atlases, lit by Phaser lights; each piece sets its light budget (`maxLights`,
  passed to Phaser's `render.maxLights`) and the check holds it to that. Pictures follow notes as they are heard
  (felucca `onNote` + `pump`), not a fixed-step clock.
- **Light.** A vizard `VizardSource` renders the piece's Custom GLSL shader (`live/src/shaders`) into a canvas
  that Phaser draws as a texture every frame. Its eight knobs carry the scene's state: ripple rings, lightning,
  per-part envelopes, firefly positions, comet flares.

## 3D instruments

The same gallery links directly to each 3D instrument. The old `/play/` address redirects to the gallery.
Choose Start to hear the score. Explore with a pointer, touch or the arrow keys and Space.
Pause shows the controls again. Finish displays what you made, and Play again starts a fresh performance.
Each goal is a suggestion. Play continues for as long as you like.

| Piece | Gesture | Song | agent-meshes models |
|---|---|---|---|
| [Lighthouse Keeper](https://ehartye.github.io/agent-suite-showcase/play/lighthouse-keeper/) | sweep the beam over boats until they reach safety | Storm Beacon | `lighthouse`, `lighthouse-bay`, `lighthouse-ship` |
| [Bell Foundry](https://ehartye.github.io/agent-suite-showcase/play/bell-foundry/) | brush bells to record an eight-beat loop and tap beads to erase notes | Foundry Carillon | `bell-foundry-automaton` (rigged), `bell-foundry-rack` |
| [Marble Chime Run](https://ehartye.github.io/agent-suite-showcase/play/marble-chime-run/) | tilt chimes to route pearls through sixteen switches | Pegboard Chimes | `marble-chime-board`, `marble-chime-block`, `marble-chime-ball` |
| [Kite Updraft](https://ehartye.github.io/agent-suite-showcase/play/kite-updraft/) | draw a melody or hold to weave a figure eight | Paper Updraft | `kite-updraft-kite`, `kite-updraft-world`, `kite-updraft-gust` |
| [Jetpack Courier](https://ehartye.github.io/agent-suite-showcase/play/jetpack-courier/) | hold to rise and release to descend, collecting three stars per chord | Ring Buoy Hop | `jetpack-courier-walker` (rigged), `jetpack-courier-planet`, `jetpack-courier-buoy` |
| [Starlane Pilot](https://ehartye.github.io/agent-suite-showcase/play/starlane-pilot/) | steer a constellation in any order and hear the route played back | Starlane Run | `starlane-pilot-ship` (rigged), `starlane-pilot-ring` |

### How the 3D pieces work

- **Performance.** The six instruments share `live/src/play/shell/instrument.jsx`.
  Each `core.mjs` defines a model and a fixed-step update. The visitor can play at any time.
  Melodies follow the live harmony, while the carillon, pearl cascade and constellation playback
  use the score clock. The GLB models appear alongside procedural scenery, lighting and effects.
- **Beat Check** (`/play/beat-check/`) remains a separate calibration tool.
  It uses the timing judge and input clock in `live/src/play/core/` to compare taps against
  Paper Festival. Calibration and best scores apply only to Beat Check.
- **The stage** (`live/src/play/stage/Stage.jsx`), built to engine-r3f:
  - It uses pinned react/react-dom 19.3.0, three 0.186.1 and @react-three/fiber 9.8.1.
  - One `useFrame` at priority -2 feeds the fixed-step session.
  - `window.__game` is installed before React mounts.
  - `ready` means two frames drawn after the agent-meshes GLB is assembled.
  - The renderer string is classified as hardware, software, or masked (a sanitised string such as Firefox's
    "..., or similar", which cannot show the device is a GPU). A Firefox page does not ask for the deprecated
    `WEBGL_debug_renderer_info` (Firefox warns); play-check reads the device on a blank page of its own instead.
- **The probe** (`window.__game`), documented field by field in [`live/src/play/PROBE.md`](live/src/play/PROBE.md).
  It is the interface the games build on.
- **Audio** reuses the site's `audio.js` and `band.js`. Each page keeps one AudioContext and
  two decks. The score loops until Finish. Pausing or hiding a tab suspends play and sound together.
- **Models** `meshes/<model>/<model>.mjs` is the source of each model. It writes `ops.json` and `build.json` and runs
  `agent-meshes build`, whose output folder `live/public/models/<model>/` is committed whole. CI has no agent-meshes
  runtime, so it never rebuilds them. The lighthouse rebuilds byte-identical, with the same sha256.

The gallery and all pieces use the same Vite app and pinned audio plugins.
In `vite.config.js`, React and three go into their own `r3f` chunk, so the five Phaser pieces load none of them.

## Layout

```
live/
  index.html, <piece>/index.html   the shared gallery and five pixel-art pieces (Vite multi-page)
  src/stage/                       audio bus, band decks, controls, the Piece base class
  src/pieces/                      one scene per piece
  src/shaders/                     vizard Custom GLSL, one per piece and one for the hub sky
  art/<sheet>/generate.mjs         agent-sprites generators; built sheets go to public/art/<sheet>/
  music/src, music/felucca         beeps songs and the felucca arrangements that perform them
  public/scores, public/posters    compiled live-scores and native-resolution posters
  plugins.json, plugins.lock.json  pinned plugin browser code (see below)
  scripts/check.mjs                browser checks for every piece
  play/, src/play/                 six 3D pieces, the gallery redirect and Beat Check
  scripts/play-check.mjs           browser checks for every /play/ page
  public/models/<model>/           agent-meshes build output (GLB), committed
meshes/<model>/                    agent-meshes sources for the /play/ models
audio/, scenes/, scripts/          sources of the earlier six music videos (rendered with agent-vizard; no longer published)
```

## Plugin code is pinned

The pieces load felucca's live host and vizard's `VizardSource` from the plugins' own repositories at
released commits. `plugins.json` names each tag and commit; `plugins.lock.json` lists every file with its
SHA-256. `npm run plugins` fetches exactly those files into `public/vendor/` and fails on any mismatch;
`npm run plugins:update` re-resolves them after a deliberate pin bump.

## Building and checking

Needs Node 24 or later.

```sh
cd live
npm ci
npm run build                  # fetches and verifies the pinned plugin code, then builds dist/
npx vite preview --port 4173   # serves dist/ at http://localhost:4173/agent-suite-showcase/
npm run check -- http://localhost:4173/agent-suite-showcase            # Chromium
npm run check -- http://localhost:4173/agent-suite-showcase --browser firefox
```

The check runs each piece muted (`?mute` mutes after the master meter, so it still measures what would
play): no errors and a compiled shader; sound after Begin; the visitor's action plays the second felucca;
a track switch takes the old song out of the mix and sounds different; a world switch changes the picture;
knobs answer the keyboard; frame time; master peak; the scene's lights stay within its `maxLights`;
for a piece that names a backdrop effect, firing it changes the sky by clearly more than the sky's own motion
over the same interval; and every band note released after a stop.

The `/play/` pages have their own check and unit tests:

```sh
npm test                                                                    # core + all 6 games' headless tests, in node
npm run play-check -- http://127.0.0.1:4173/agent-suite-showcase beat-check                    # Chromium
npm run play-check -- http://127.0.0.1:4173/agent-suite-showcase lighthouse-keeper             # Chromium
npm run play-check -- http://127.0.0.1:4173/agent-suite-showcase bell-foundry --browser firefox
```

The browser check verifies a shared gallery with eleven links and previews. It follows the old
`/play/` route to the gallery and verifies the return links.
- **Startup.** The probe is installed before React mounts. It reports the pinned versions, a hardware renderer
  (it fails on a software or masked renderer unless `PLAY_ALLOW_SOFTWARE=1`, which only CI sets; CI labels the
  class), and `ready`. Firefox's renderer sanitising is turned off in the check so the real device is classified.
  The title screen and visible keyboard focus are checked, and Start is pressed with a real key.
- **Visitor performances.** The six instruments are driven with real keys, mouse movement and touch
  where emulated. Checks compare the band with the score file and measure the visitor's separate voice.
  Rigged models must have three clips and move their bones during play.
- **Beat Check timing.** The check fetches the round's score file itself and finds the
  song's start frame from the band notes felucca reports heard. Every aimed or injected input is placed on
  `start + beat * 60 / bpm`. After each round every judged target must sit on those times (within one sample frame)
  and on a heard note at that beat (heard notes may be up to 10 ms late, never early). In the throttled round the
  starved main thread makes felucca drop or delay band notes, so there only the start and the targets are gated
  and late or dropped notes are reported.
- **Beat Check input.** The test aims key presses at beats, logs the timing residual and verifies
  pointer and touch gestures. Scripted cases include
  - a perfect run, which must reach the maximum score;
  - a run with no input, which must score 0;
  - inputs at known offsets, which must land in the stated windows;
  - the calibration offset, set through the page's control;
  - the same scripted run on a starved main thread (CPU throttling and 70 ms frames), which must give identical
    judgements.
- **Pause and display.** Hiding the tab pauses game and audio and showing it resumes both; the P key does the
  same. Mute, the HUD, the end screen and restart are checked, and a double activation of Play again starts one
  round, not two.
- **Measurements.** These cover:
  - frame time p95 under 20 ms on hardware Chromium;
  - master peak under 0.99 in the heaviest input burst;
  - every note released within 3 s of a round's end;
  - five restarts that build no Web Audio nodes and leak no three.js resources;
  - a whole-song round in Beat Check;
  - reduced motion;
  - the console gate.

Rebuilding a `/play/` model needs agent-meshes 0.51.0 (`agent-meshes` on PATH, set up by its mesh-setup skill):
`node meshes/lighthouse/lighthouse.mjs`. CI does not need it.

Rebuilding the music needs agent-beeps 0.42.0 or later and agent-felucca 0.4.0 or later: `beeps song score`
in `live/music`, then `felucca live-score music/felucca/<song>.arrangement.json --out public/scores/<song>.live.json`.
Rebuilding a sprite sheet needs agent-sprites: run its `build` on `live/art/<sheet>/sprite-project.json`.

## Licence

MIT, see [LICENSE](LICENSE). `audio/crystal-marimba.engine.mjs` comes from agent-felucca (MIT).
The deployed site serves agent-felucca's browser host and WASM (MIT) and agent-vizard's `VizardSource` with
the VizardFM renderer files it imports (MPL-2.0, from [VizardFM](https://github.com/grownseed/vizardfm)),
unmodified and with their licence files, under `vendor/`. They are fetched at build time and not committed.
