# agent-suite-showcase

Five small interactive worlds that are built live in the browser. Nothing in them is a recording:

- [agent-beeps](https://github.com/ehartye/agent-beeps) composes each song and exports it as a score,
- [agent-felucca](https://github.com/ehartye/agent-felucca) synthesizes every note in an AudioWorklet, both the band and the visitor's instrument,
- [agent-sprites](https://github.com/ehartye/agent-sprites) draws every sprite with a matching normal map,
- [agent-vizard](https://github.com/ehartye/agent-vizard) renders a custom shader per piece into the scene, driven by exact note events,
- [agent-phaser](https://github.com/ehartye/agent-phaser) ships no code in the page, but its skills shaped the Phaser stage every piece
  runs on: the pinned Phaser 4.2.1, normal-mapped lights within a light budget, and the browser checks.

**Play them:** https://ehartye.github.io/agent-suite-showcase/

| Piece | You | Songs | Worlds |
|---|---|---|---|
| [Lantern Choir](https://ehartye.github.io/agent-suite-showcase/lantern-choir/) | tap lantern spirits to sing; neighbours harmonize | Harbor Vespers, Paper Festival, Tide of Wishes | harbor night, festival dusk, first snow |
| [Weather Engine](https://ehartye.github.io/agent-suite-showcase/weather-engine/) | blow the wind, ring chimes, call lightning | Squall Line, After the Rain | meadow, mesa, alpine |
| [Clockwork Orchestra](https://ehartye.github.io/agent-suite-showcase/clockwork-orchestra/) | pin a tune on the music-box drum | Tin Parade, Porcelain Waltz | brass, porcelain, midnight |
| [Night Garden](https://ehartye.github.io/agent-suite-showcase/night-garden/) | plant seeds that grow into voices | Moonflower, Glowworm Reel | moon garden, dawn garden, glow cave |
| [Orbit Song](https://ehartye.github.io/agent-suite-showcase/orbit-song/) | fling comets that sing as they pass the planets | Cold Orbit, Escape Velocity | blue nebula, red giant, binary suns |

Every piece has a song switcher, a world switcher and three knobs, works with a keyboard and touch, and
respects reduced motion.

## How a piece is put together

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

## /play/: 3D rhythm games (React Three Fiber)

A second section, at https://ehartye.github.io/agent-suite-showcase/play/, hosts six original 3D rhythm
games on React Three Fiber, following [agent-engine](https://github.com/ehartye/agent-engine)'s engine-r3f skill,
with every shape from [agent-meshes](https://github.com/ehartye/agent-meshes) and the songs from agent-beeps,
performed live by agent-felucca.

| Game | Mechanics | Song | agent-meshes models |
|---|---|---|---|
| [Lighthouse Keeper](https://ehartye.github.io/agent-suite-showcase/play/lighthouse-keeper/) | aim & timing (4 harbor sectors) | Storm Beacon | `lighthouse`, `lighthouse-bay`, `lighthouse-ship` |
| [Bell Foundry](https://ehartye.github.io/agent-suite-showcase/play/bell-foundry/) | rhythm memory call-and-response (4 bells) | Foundry Carillon | `bell-foundry-automaton` (rigged), `bell-foundry-rack` |
| [Marble Chime Run](https://ehartye.github.io/agent-suite-showcase/play/marble-chime-run/) | rhythm puzzle (4 columns × 2 slants) | Pegboard Chimes | `marble-chime-board`, `marble-chime-block`, `marble-chime-ball` |
| [Kite Updraft](https://ehartye.github.io/agent-suite-showcase/play/kite-updraft/) | rhythm steering (4 wind corridors) | Paper Updraft | `kite-updraft-kite`, `kite-updraft-world`, `kite-updraft-gust` |
| [Jetpack Courier](https://ehartye.github.io/agent-suite-showcase/play/jetpack-courier/) | space platforming (4 orbital buoy lanes) | Ring Buoy Hop | `jetpack-courier-walker` (rigged), `jetpack-courier-planet`, `jetpack-courier-buoy` |
| [Starlane Pilot](https://ehartye.github.io/agent-suite-showcase/play/starlane-pilot/) | space flight (4 warp lanes + barrel-roll accents) | Starlane Run | `starlane-pilot-ship` (rigged), `starlane-pilot-ring` |

Shared foundation:

- **Beat Check** (`/play/beat-check/`), a calibration page and not a game. You tap along to Paper Festival,
  each tap is judged against the song's beat times, and you set the input offset the games will use.
- **The rhythm core** (`live/src/play/core/`), which is pure and has no DOM, React or three.js:
  - `rhythm.mjs` is the judge. It judges every input against the score's own beat times
    (`Band.timeOf(beat)`) on the AudioContext clock. The windows are perfect 45 ms, good 90 ms and a 150 ms catch
    window; a tap outside every window is a stray.
  - `clock.mjs` stamps each key or pointer event at its own `timeStamp`, mapped onto the heard audio clock
    (`currentTime - baseLatency - outputLatency`). A latched input is judged by its stamp, so frame rate cannot change a judgement.
    The mapping forgets its readings when a latency changes, follows the latest reading until the clock has advanced
    steadily (Chromium freezes `currentTime` for about 200 ms after the context starts and steps `outputLatency` up
    after every resume), and drops readings a stall has made stale; play-check gates real presses right after Start
    and after every resume against the raw clock.
  - The calibration offset `o` (positive: taps arrive late) judges an input at `t` as `t - o`.
  - `npm test` runs the unit tests in node.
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
- **The shell** (`live/src/play/shell/`), shared by every page. It has:
  - a title, a how-to line and a Start button that needs a real gesture;
  - a HUD with score, combo and accuracy;
  - pause, which pauses game and audio together and also triggers on a hidden tab;
  - mute, visible keyboard focus and reduced motion;
  - an end screen with restart;
  - a local best score and the input offset, both kept in `localStorage` only.
- **Audio** reuses the site's `audio.js` and `band.js`: one AudioContext and two band decks for the life of the
  page. `Band.play(..., { loop: false })` plays a score once, and a round ends with `band.stop()`, which releases
  every note.
- **Models**: `meshes/<model>/<model>.mjs` is the source of each model. It writes `ops.json` and `build.json` and runs
  `agent-meshes build`, whose output folder `live/public/models/<model>/` is committed whole. CI has no agent-meshes
  runtime, so it never rebuilds them. The lighthouse rebuilds byte-identical, with the same sha256.

**Why `/play/` is pages of the existing `live/` app and not a second Vite app:**
- `audio.js` imports `../plugins.js`, and the pinned felucca code comes from the one pin file into one `public/vendor`.
- CI builds and publishes a single `live/dist`.
- The games must reuse the audio stack, not fork it.

A second app would need its own pin file or a shared vendor folder, a second build, and a merged deploy. In
`vite.config.js`, React and three go into their own `r3f` chunk, so the five Phaser pieces load none of them.

## Layout

```
live/
  index.html, <piece>/index.html   the hub and the five pieces (Vite multi-page)
  src/stage/                       audio bus, band decks, controls, the Piece base class
  src/pieces/                      one scene per piece
  src/shaders/                     vizard Custom GLSL, one per piece and one for the hub sky
  art/<sheet>/generate.mjs         agent-sprites generators; built sheets go to public/art/<sheet>/
  music/src, music/felucca         beeps songs and the felucca arrangements that perform them
  public/scores, public/posters    compiled live-scores and native-resolution posters
  plugins.json, plugins.lock.json  pinned plugin browser code (see below)
  scripts/check.mjs                browser checks for every piece
  play/, src/play/                 the /play/ hub and pages; core (judge, clock, loop), shell, stage, probe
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

`play-check` drives the real page through all of these:
- **Startup.** The probe is installed before React mounts. It reports the pinned versions, a hardware renderer
  (it fails on a software or masked renderer unless `PLAY_ALLOW_SOFTWARE=1`, which only CI sets; CI labels the
  class), and `ready`. Firefox's renderer sanitising is turned off in the check so the real device is classified.
  The title screen and visible keyboard focus are checked, and Start is pressed with a real key.
- **Beat times from the score, not the judge.** The check fetches the round's score file itself and finds the
  song's start frame from the band notes felucca reports heard. Every aimed or injected input is placed on
  `start + beat * 60 / bpm`. After each round every judged target must sit on those times (within one sample frame)
  and on a heard note at that beat (heard notes may be up to 10 ms late, never early). In the throttled round the
  starved main thread makes felucca drop or delay band notes, so there only the start and the targets are gated
  and late or dropped notes are reported.
- **Real input.** Real key presses aimed at every beat are checked, with the timing residual logged. The pointer
  and touch taps are real too.
- **Scripted runs.** These are:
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
  - a whole-song round;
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
