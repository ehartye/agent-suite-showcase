# `window.__game`: the /play/ probe

Every `/play/` page installs `window.__game` before React mounts (`src/play/shell/probe.js`). Browser checks
read it; nothing on the page depends on it. This is the interface each game builds on.

## Static fields

| Field | Meaning |
|---|---|
| `slug` | The page slug, including `beat-check` and each instrument |
| `kind` | `game`, or `demo` for Beat Check (the foundation's calibration page, not one of the games) |
| `versions` | The pinned versions the build was made with, read from `package.json` by Vite's `define` (`react`, `react-dom`, `three`, `@react-three/fiber`, `vite`) plus the runtime `threeRevision` (`THREE.REVISION`), `reactRuntime` (`React.version`) and `reactDomRuntime` (`ReactDOM.version`) |
| `errors` | Window errors, unhandled rejections, a failed model load or assembly, and `webglcontextlost` |
| `test` | The page's test hooks (below). Every one is labelled; none is used by the page itself |

## `snapshot()`

Returns plain data, copied on demand (safe through `page.evaluate`).

| Field | Meaning |
|---|---|
| `ready` | Drawn, not loaded: every model assembled, a known backend, and at least 2 frames drawn **after** the models were assembled |
| `assembled`, `models` | Whether the models are mounted with every node the game looks up, and their names (`['lighthouse']`) |
| `backend` | `webgl2` or `webgl1` |
| `renderer`, `rendererClass` | The WebGL renderer string: `RENDERER`, or the unmasked one from `WEBGL_debug_renderer_info` when `RENDERER` is masked (Chromium's `WebKit WebGL`). A Firefox page keeps its sanitised `RENDERER` (`..., or similar`, class `masked`) and does not ask for the extension, which Firefox has deprecated and warns about; `play-check` then reads the unmasked renderer itself on a blank WebGL page of its own and classifies that. Its class (`classifyRenderer` in `src/play/core/loop.mjs`): `hardware`; `software` (SwiftShader, llvmpipe, Microsoft Basic Render Driver, WARP; engine-r3f calls this `webgl-fallback`); `masked`, a masked or sanitised string that names no real device (`WebKit WebGL`, `Mozilla`, `Apple GPU`, `Generic Renderer`, or Firefox's default bucket ending `, or similar`); or `unknown` (no string). Firefox sanitises the extension's string too by default; `play-check` turns `webgl.sanitize-unmasked-renderer` off for its own page so the real device is classified (`--keep-sanitized` keeps the default: the control, which fails locally). The local check passes only `hardware` (the page's class, or for a masked page the class of the check's own read); CI (`PLAY_ALLOW_SOFTWARE=1`) also allows `software` and `masked` and labels the run with the class, and gates frame time only on `hardware` |
| `framesDrawn`, `drawCalls`, `steps` | three's `info.render.frame` (render calls so far), the previous frame's draw calls, and fixed steps run |
| `frame` | Frame times in ms over the last 600 frames: `{ n, p50, p95, max }` (`resetFrames()` starts a new window) |
| `gl` | three's renderer info: `geometries`, `textures`, `programs`, `calls`, `triangles` (for leak checks across restarts) |
| `camera` | The rendered camera position (read from the three.js camera, so reduced motion is checked on what is drawn) |
| `reducedMotion` | `prefers-reduced-motion: reduce` is honoured (the camera holds still) |
| `scoreFile` | The live-score the round plays (under `/scores/`): checks fetch it themselves to know the beat times |
| `state`, `pausedBy` | `title`, `starting`, `playing`, `paused` (`pausedBy`: `player`, `hidden` or `resuming`), `ended`, `failed` |
| `round`, `rounds` | Round number, and a summary of every finished round |
| `result` | The judge's result for the current round: `targets`, `judged`, `inputs`, `counts` (`perfect`, `good`, `miss`), `strays`, `score`, `maxScore`, `combo`, `maxCombo`, `accuracy` (0 to 1), `offset` (s), `spacing` (`minGap` between neighbouring targets in s, `limit` = two catch windows, and `tight`, how many neighbours sit closer than that: where the judge's step-split guarantee in `rhythm.mjs` stops holding; 0 for Beat Check), and `judgements`. `score`, `combo` and `maxCombo` are folded over the settled judgements and strays in time order, so they do not depend on how inputs were split across steps; a hit after a target that is still pending joins the score once that target is resolved. `judgements` (each: target `id` and `time`, `kind`, stamped `input`, calibrated `at`, signed `dt` in s, `source`: `key`, `pointer`, `touch` or `test-injection`) |
| `hud`, `resultText` | The text the player sees in the HUD (`score`, `combo`, `accuracy`, `judgement`) and on the end screen |
| `calibrationMs`, `best` | The player's input offset in ms (positive: taps arrive late) and the local best, both from `localStorage` |
| `clock` | The input clock (`src/play/core/clock.mjs`): `via` (`currentTime-latency`: currentTime minus baseLatency and outputLatency), `mode` (`envelope`: the upper envelope of the last second of readings, once the clock has advanced steadily; `latest`: the latest reading alone, after a start, resume, latency change or drop; `stalled`: no advance for 120 ms), how many readings the sync holds (`readings`), how often it forgot them (`latencyResets`: baseLatency + outputLatency changed; `drops`: a stall left the envelope above what the clock can have reached; `resets`: the context was suspended or resumed), and per round the largest forward jump of the offset between two steps (`maxJumpMs`) and the longest wall-time gap between two steps (`maxStepGapMs`) |
| `audio` | `state` of the AudioContext, `muted`, `contexts` created (1 for the life of the page), `players` (score players still running), `activeDeck`, `notes` heard (`band`, `hand`), `sampleRate`, `baseLatency`, `outputLatency` |

## Instrument snapshots

The six gallery instruments report the static and rendering fields above, along with `song`, `scoreFile`, `state`, `pausedBy`, `audio`, `round`, and `resultText`. The fields describing a timing judge (`result`, `rounds`, `clock`, `calibrationMs` and `best`) apply only to Beat Check. For each instrument, read these additional fields.

| Field | Meaning |
|---|---|
| `stats` | Plain model for the current visit, including scene-specific progress. Reset by Play again. |
| `hud` | Current progress as `{ label, value, goal }`. Reaching the goal leaves the instrument playable. Finish ends the visit. |
| `beat` | Fractional beat on the live score's clock, continuing across loops |
| `input`, `inputs` | Normalized pointer or keyboard position, held controls, surface aspect and activation state, plus a separate count of pointer positions and key activations |
| `rig` | Optional animation state from a rigged character |

The instruments support the observed `bandNotes`, `level`, `bandLevel`, `handLevel`, `peak` and `resetPeak` hooks below. Exercise them with real keyboard, pointer or touch events. Read `audio.notes.hand` to distinguish visitor notes from backing music.

## Beat Check test hooks (`window.__game.test`)

Labelled in the page as test hooks. An injected input carries the source `test-injection` and enters through
`onInput`, the same entry point the key and pointer handlers call after stamping the event.

There is deliberately no hook that returns the judge's target times. A check finds the beat times on its own:
it fetches `/scores/<scoreFile>`, matches the heard band notes (`bandNotes()`) note for note against the score's
`on` events to find the frame the song started on, and takes beat `b` at `start + b * 60 / bpm`. It aims and
injects at those times, and after the round asserts that every judged target (`result.judgements[].time`) sits
on them within one sample frame and on a heard note at that beat (a heard note may be up to 10 ms late, never early:
felucca plays a command that reaches the worklet after its frame at once). In the throttled round (a starved main
thread) felucca drops and delays band notes, so only the start and the targets are gated there; late and dropped
notes are reported.

The input clock is checked against the raw clock, not against itself: a capture-phase keydown listener the check
installs before the page's code reads `currentTime - baseLatency - outputLatency` before the page's handler runs, and
every key stamp (`stamps()`) must sit within -5..+15 ms of that reading moved back to the event. On a page of its own,
real Space presses 0.3, 0.6 and 0.9 s after Start and after each of three hidden-tab and two Pause resumes are gated
on the maximum of each segment; and at every restart the heard clock (`heardNow()`) is compared with the raw clock
read just before it, within the same bounds.

| Hook | Meaning |
|---|---|
| `bandNotes()` | Observed audio: the band notes felucca reported heard on the active deck this round, `{ part, note, time }`, where `time` is the frame the worklet played the note on divided by the sample rate (`onNote`). Reset when a round starts; at most 4000 a round |
| `heardNow()` | The heard audio time now (the clock inputs are stamped on) |
| `inject(times)` | Queue inputs at exact audio times; each enters `onInput` once the heard clock reaches it |
| `stamps()` | The last real events: `source`, `eventTs`, `handlerNow`, the `stamp`, the mapping used (`via`) and the sync's `mode` at the stamp |
| `level()`, `bandLevel()`, `handLevel()` | Master (before the mute), band (both decks, pre-fader) and hand levels: `{ rms, peak }` |
| `peak()`, `resetPeak()` | The master peak held since the last reset, sampled every 20 ms from a 2048-sample analyser |
| `endNow()` | End the round now (the same path as the round's own end) |
