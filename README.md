# agent-suite-showcase

Four small interactive worlds that are built live in the browser. Nothing in them is a recording:

- [agent-beeps](https://github.com/ehartye/agent-beeps) composes each song and exports it as a score,
- [agent-felucca](https://github.com/ehartye/agent-felucca) synthesizes every note in an AudioWorklet, both the band and the visitor's instrument,
- [agent-sprites](https://github.com/ehartye/agent-sprites) draws every sprite with a matching normal map,
- [agent-vizard](https://github.com/ehartye/agent-vizard) renders a custom shader per piece into the scene, driven by exact note events.

**Play them:** https://ehartye.github.io/agent-suite-showcase/

| Piece | You | Songs | Worlds |
|---|---|---|---|
| [Lantern Choir](https://ehartye.github.io/agent-suite-showcase/lantern-choir/) | tap lantern spirits to sing; neighbours harmonize | Harbor Vespers, Paper Festival, Tide of Wishes | harbor night, festival dusk, first snow |
| [Weather Engine](https://ehartye.github.io/agent-suite-showcase/weather-engine/) | blow the wind, ring chimes, call lightning | Squall Line, After the Rain | meadow, mesa, alpine |
| [Clockwork Orchestra](https://ehartye.github.io/agent-suite-showcase/clockwork-orchestra/) | pin a tune on the music-box drum | Tin Parade, Porcelain Waltz | brass, porcelain, midnight |
| [Night Garden](https://ehartye.github.io/agent-suite-showcase/night-garden/) | plant seeds that grow into voices | Moonflower, Glowworm Reel | moon garden, dawn garden, glow cave |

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
- **Stage.** Phaser 4.2.1 with its own audio off. Sprites are agent-sprites Aseprite atlases with normal-map
  atlases, lit by Phaser lights. Pictures follow notes as they are heard (felucca `onNote` + `pump`), not a
  fixed-step clock.
- **Light.** A vizard `VizardSource` renders the piece's Custom GLSL shader (`live/src/shaders`) into a canvas
  that Phaser draws as a texture every frame. Its eight knobs carry the scene's state: ripple rings, lightning,
  per-part envelopes, firefly positions.

## Layout

```
live/
  index.html, <piece>/index.html   the hub and the four pieces (Vite multi-page)
  src/stage/                       audio bus, band decks, controls, the Piece base class
  src/pieces/                      one scene per piece
  src/shaders/                     vizard Custom GLSL, one per piece and one for the hub sky
  art/<sheet>/generate.mjs         agent-sprites generators; built sheets go to public/art/<sheet>/
  music/src, music/felucca         beeps songs and the felucca arrangements that perform them
  public/scores, public/posters    compiled live-scores and native-resolution posters
  plugins.json, plugins.lock.json  pinned plugin browser code (see below)
  scripts/check.mjs                browser checks for every piece
site/media/                        the earlier music videos, served until the plugin sites stop embedding them
audio/, scenes/, scripts/          sources for those videos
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
knobs answer the keyboard; frame time; master peak; and every band note released after a stop.

Rebuilding the music needs agent-beeps 0.42.0 or later and agent-felucca 0.4.0 or later: `beeps song score`
in `live/music`, then `felucca live-score music/felucca/<song>.arrangement.json --out public/scores/<song>.live.json`.
Rebuilding a sprite sheet needs agent-sprites: run its `build` on `live/art/<sheet>/sprite-project.json`.

## Licence

MIT, see [LICENSE](LICENSE). `audio/crystal-marimba.engine.mjs` comes from agent-felucca (MIT).
The deployed site serves agent-felucca's browser host and WASM (MIT) and agent-vizard's `VizardSource` with
the VizardFM renderer files it imports (MPL-2.0, from [VizardFM](https://github.com/grownseed/vizardfm)),
unmodified and with their licence files, under `vendor/`. They are fetched at build time and not committed.
