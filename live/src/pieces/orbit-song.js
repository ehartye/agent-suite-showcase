// Orbit Song: a small solar system. The band's four felucca parts are four planets; each pulses and lights its
// moons on its own part's notes, as they are heard. The visitor flings comets that fall under the sun's and the
// planets' gravity and sing on the second felucca as they pass a planet: the distance from the sun sets the
// register, the chord sounding then sets the note, and a gravity slingshot bends it upward. vizard draws the sky
// and flares where a comet sang.
import Phaser from 'phaser';
import { Piece, boot } from '../stage/boot.js';
import { art } from '../plugins.js';
import glsl from '../shaders/orbit-sky.glsl?raw';

const cfg = {
  slug: 'orbit-song',
  title: 'Orbit Song',
  lede: 'Four planets play the song around their sun. The comets are yours to throw.',
  howto:
    'Drag and let go to fling a comet; a tap throws one at the nearest planet. A comet sings as it passes a planet: nearer the sun sings higher, and a sharp slingshot bends the note up. Keys: 1 to 4 fling one past a planet (nearest the sun first); arrows move the launcher; space or enter flings from it.',
  begin: 'Light the sun',
  background: '#03040c',
  maxLights: 12,
  check: {
    actions: [{ key: '1', wait: 2400 }, { drag: [0.12, 0.2, 0.3, 0.42], wait: 1600 }, { key: '2', wait: 4400 }],
    settle: 1500,
    // check.mjs: a key whose comet passes a planet and fires the backdrop flare (probe.effects, 1.6 s long), for the R4 pixel check.
    effect: { key: '2', ms: 1700 },
  },
  tracks: [
    { name: 'Cold Orbit', file: 'cold-orbit.live.json', blurb: '66 BPM, F# minor: a slow ambient drift between the planets' },
    { name: 'Escape Velocity', file: 'escape-velocity.live.json', blurb: '128 BPM, A minor: a driving 4/4 synth run' },
  ],
  worlds: [
    { name: 'Blue nebula', blurb: 'A blue-white star in a cold nebula, and glass bells' },
    { name: 'Red giant', blurb: 'A swollen red sun in ember dust, and temple bells' },
    { name: 'Binary suns', blurb: 'A gold sun and its teal companion, and ring bells' },
  ],
  knobs: [
    { id: 'echo', label: 'Echo', value: 0.35, hint: 'Echo on the comets' },
    { id: 'space', label: 'Space', value: 0.5, hint: 'How much room the comets ring in' },
    { id: 'shimmer', label: 'Shimmer', value: 0.25, hint: 'Chorus shimmer on the comets' },
  ],
};

const WORLDS = ['nebula', 'giant', 'binary'];
// Band part roles, in part order (both songs use these names). Each planet sings its passes on the hand part of the same index.
const ROLES = ['drift', 'pulse', 'core', 'beacon'];
// Keys 1 to 4: the planets from the sun outward.
const ORDER = ['core', 'pulse', 'beacon', 'drift'];
const SUN = { x: 160, y: 90 };
const TILT = 0.57;
const MOON_TILT = 0.42;
// Orbits: semi-axes (px), period (s), start phase; mass (GM, px^3/s^2); moons [radius px, period s].
// The periods are a 2:3 resonant chain (20, 30, 45, 67.5 s), so the whole pattern repeats every 540 s and each
// neighbouring pair always meets at the same place. The phases put every such meeting on the long axis, where the
// lanes are widest (a differs by at least the two discs' radii plus 2 px), keep no three planets within 30 degrees
// for the first two minutes, and keep all four spread over at least 150 degrees from 5 s to 70 s. The inner orbit
// clears the red giant's corona (b = 43.9 px), and the binary companion's orbit stays well inside it.
// orbit-checks.mjs --only layout sweeps all of this in the page.
const ORBITS = {
  core: { a: 77, b: 77 * TILT, period: 20, phase: 2.9671, gm: 9000, moons: [[13, 5]] },
  pulse: { a: 97, b: 97 * TILT, period: 30, phase: 3.0252, gm: 9000, moons: [[15, 6.5]] },
  beacon: { a: 114, b: 114 * TILT, period: 45, phase: 2.0168, gm: 7000, moons: [[11, 4.5], [15, 7]] },
  drift: { a: 135, b: 135 * TILT, period: 67.5, phase: 1.3445, gm: 14000, moons: [[16, 8], [20, 11.5]] },
};
const SUN_GM = 220000;
const SUN_R = [11, 21, 14]; // the sun disc's radius per world (a comet that falls in burns up)
// The binary pair: the companion carries 15% of the mass, so the primary circles the barycentre 0.18 as far out.
const COMPANION = { a: 30, b: 11, period: 14, mass: 0.15, bary: 0.18 };
const COMET_CAP = 6;
const COMET_LIGHTS = 4;
const COMET_LIFE = 8;
const PASS_R = 22;
const KEY_GAP = 0.07; // keys fling at most one comet per 70 ms (each runs the aim simulation); faster repeats are dropped
// The visitor's voices per world, one hand part per planet (ROLES order): [engine, preset, gainDb].
const VOICES = [
  [['fm6', 'GLASS BELL', -11], ['phase', 'BELL', -12], ['fm6', 'TUBULAR', -12], ['fm6', 'GLASS BELL', -12]],
  [['phys', 'TEMPLE BELL', -12], ['phys', 'MARIMBA', -8], ['phys', 'SYMP HARP', -9], ['phys', 'TEMPLE BELL', -12]],
  [['trio', 'RING BELL', -12], ['phase', 'BELL', -12], ['fm6', 'TUBULAR', -12], ['trio', 'RING BELL', -12]],
];
// The red giant's ambient and sun run higher: its dim crimson albedos under an orange sun otherwise sink into the
// ember sky on both sides.
const AMBIENT = [0x34406e, 0x8f4a3f, 0x2a4a42];
const SUN_LIGHT = [0xc8dcff, 0xff8a50, 0xffd890];
const SUN_POWER = [1.7, 2.4, 1.7];
const PLANET_LIGHT = { drift: 0x9fc8ff, pulse: 0xffd08a, core: 0xff9a70, beacon: 0xc8f6ff };
// At rest each planet's own light is a rim light: it sits RIM_GAP px past the night-side limb (the disc radius per
// role), low (RIM_Z), in the world's rim colour, so the night side keeps its outline against the sky while the sun
// still lights the day side. Strength per world and role. The core is a dark rock: against the red giant's and the
// binary's brighter skies it reads as a silhouette and gets none; its navy albedo matches the blue nebula, so there it
// gets a closer, lower rim (RIM_SHAPE) that outlines its night limb.
const DISC_R = { drift: 12, pulse: 8, core: 10, beacon: 7 };
const RIM_GAP = 10;
const RIM_Z = 3;
const RIM_SHAPE = { core: { gap: 6, z: 1.5 } };
const FLASH_Z = 4.4;
const RIM_RETURN = 0.25;
const RIM_COLOR = [0x9fb8ff, 0xffb8a0, 0x98f0ff];
const RIM = [
  { drift: 1.3, pulse: 0.8, core: 1.5, beacon: 0.2 },
  { drift: 0.6, pulse: 0.55, core: 0, beacon: 0.2 },
  { drift: 1, pulse: 0.5, core: 0, beacon: 0.4 },
];
const rgb = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const COMET_LIGHT = [0x9fe8ff, 0xffc070, 0xf8f0a0];

/** A planet plays one band part: every heard note of that part is one reaction (light, animation, moons). */
class Planet {
  constructor(scene, role) {
    this.scene = scene;
    this.role = role;
    this.orbit = ORBITS[role];
    this.reactions = 0;
    this.env = 0;
    this.lastAnim = -1;
    this.litUntil = 0;
    this.x = SUN.x;
    this.y = SUN.y;
    this.sprite = scene.add.sprite(0, 0, 'orbit-planets').setLighting(true);
    this.light = scene.lights.addLight(0, 0, 44, PLANET_LIGHT[role], 0, FLASH_Z);
    this.ownRgb = rgb(PLANET_LIGHT[role]);
    this.rimRgb = RIM_COLOR.map(rgb);
    this.moons = this.orbit.moons.map(([r, period], i) => ({
      r,
      period,
      phase: i * 2.4 + r,
      lit: false,
      sprite: scene.add.sprite(0, 0, 'orbit-bits').setLighting(true),
    }));
  }

  key(state) {
    return `${this.role}_${state}_${WORLDS[this.scene.world]}`;
  }

  moonKey(state) {
    return `moon_${this.role}_${state}_${WORLDS[this.scene.world]}`;
  }

  /** Show the current world's tags (a reaction in flight returns to the new world's idle). */
  dress() {
    this.sprite.anims.chain();
    this.scene.loop(this.sprite, this.key('idle'), this.role.length * 70);
    for (const m of this.moons) {
      m.lit = false;
      this.scene.loop(m.sprite, this.moonKey('dim'));
    }
  }

  /** One heard note of this planet's part. Every note counts and lights; the animation restart is throttled. */
  react(vel, now) {
    this.reactions++;
    this.env = Math.max(this.env, 0.5 + 0.5 * (vel / 127));
    this.litUntil = now + 0.5;
    // The animation restarts at most once per eighth note (and never before its 0.19 s run ends), so a fast part
    // (Escape Velocity's kit plays sixteenths) pulses on the eighths instead of flickering; every note still counts.
    const bpm = this.scene.band?.score?.bpm ?? 120;
    if (now - this.lastAnim < Math.max(this.scene.reduced ? 0.4 : 0.2, 30 / bpm)) return;
    this.lastAnim = now;
    const s = this.sprite;
    s.anims.chain();
    s.play({ key: this.key('pulse'), repeat: 0 });
    s.chain({ key: this.key('idle'), repeat: -1 });
    for (const m of this.moons) {
      m.lit = true;
      m.sprite.play({ key: this.moonKey('lit'), repeat: 0 });
    }
  }

  /** Position on the orbit at orbital time T (seconds of orbital motion). */
  at(T) {
    const o = this.orbit;
    const th = o.phase + (Math.PI * 2 * T) / o.period;
    return [SUN.x + Math.cos(th) * o.a, SUN.y + Math.sin(th) * o.b];
  }

  update(T, dt, now) {
    [this.x, this.y] = this.at(T);
    const front = this.y >= SUN.y;
    this.sprite.setPosition(Math.round(this.x), Math.round(this.y)).setDepth((front ? 5 : 3) + this.y / 1000);
    this.env = Math.max(0, this.env - dt * 3);
    // A note of this planet's part pulls its light from the rim to the disc's centre at full height, in the
    // planet's own colour (the flash); it stays centred while the envelope is above RIM_RETURN (so a part that
    // plays on and on, like Escape Velocity's kit, flashes from the centre and keeps its terminator) and slides
    // back to the rim over the envelope's last stretch. Only this planet's own notes (env) move it.
    const sun = this.scene.sunLight;
    const w = this.scene.world;
    const k = Math.max(0, 1 - this.env / RIM_RETURN), e = 1 - k;
    const dx = this.x - sun.x, dy = this.y - sun.y;
    const shape = RIM_SHAPE[this.role];
    const out = ((DISC_R[this.role] + (shape?.gap ?? RIM_GAP)) * k) / (Math.hypot(dx, dy) || 1);
    this.light.x = this.x + dx * out;
    this.light.y = this.y + dy * out;
    this.light.z = FLASH_Z + ((shape?.z ?? RIM_Z) - FLASH_Z) * k;
    this.light.intensity = RIM[w][this.role] + this.env * 2.4;
    const rim = this.rimRgb[w], own = this.ownRgb;
    this.light.color.set(rim[0] * k + own[0] * e, rim[1] * k + own[1] * e, rim[2] * k + own[2] * e);
    for (const m of this.moons) {
      const th = m.phase + (Math.PI * 2 * T) / m.period;
      const my = this.y + Math.sin(th) * m.r * MOON_TILT;
      m.sprite.setPosition(Math.round(this.x + Math.cos(th) * m.r), Math.round(my)).setDepth(this.sprite.depth + (Math.sin(th) > 0 ? 0.0005 : -0.0005));
      if (m.lit && now > this.litUntil) {
        m.lit = false;
        this.scene.loop(m.sprite, this.moonKey('dim'));
      }
    }
  }
}

class OrbitSong extends Piece {
  preloadArt() {
    this.loadSprite('orbit-sun', art('orbit-sun/orbit-sun'));
    this.loadSprite('orbit-planets', art('orbit-planets/orbit-planets'));
    this.loadSprite('orbit-bits', art('orbit-bits/orbit-bits'));
  }

  build() {
    // Reduced motion compiles the sky without its moving parts (the flare's ring, drift and twinkle).
    this.addViz(this.reduced ? glsl.replace('#define STILL 0', '#define STILL 1') : glsl);
    this.makeAnims('orbit-sun');
    this.makeAnims('orbit-planets');
    this.makeAnims('orbit-bits');
    // Reduced motion holds the orbits at the pattern's most open moment (16 s in: whole planet sprites 88 px apart
    // or more), not at its start.
    this.orbitT = this.reduced ? 16 : 0;
    this.motion = this.reduced ? 0 : 1;
    this.env = { sun: 0, beacon: 0, drift: 0 };
    this.flare = { x: 0, y: 0, at: -9 };
    this.queue = [];
    this.pending = [];
    this.scheduled = -1;
    this.lastSunFlare = 0;
    this.lastKeyFling = -1;
    this.cometSeq = 0;

    // The sun is its own light source: unlit sprite, plus a Phaser light that shades every normal-mapped body.
    this.sun = this.add.sprite(SUN.x, SUN.y, 'orbit-sun').setDepth(4);
    this.companion = this.add.sprite(SUN.x, SUN.y, 'orbit-sun').setDepth(4).setVisible(false);
    this.sunLight = this.lights.addLight(SUN.x, SUN.y, 340, SUN_LIGHT[0], 1.7);
    this.companionLight = this.lights.addLight(SUN.x, SUN.y, 220, 0x90fff0, 0);
    this.planets = ROLES.map((role) => new Planet(this, role));
    this.planetBy = Object.fromEntries(this.planets.map((p) => [p.role, p]));

    // Fixed pools: comets, their lights, trail puffs and sparks are reused, never created per fling.
    this.comets = [];
    this.cometPool = Array.from({ length: COMET_CAP }, () =>
      this.add.sprite(0, 0, 'orbit-bits').setOrigin(11.5 / 16, 8.5 / 16).setLighting(true).setDepth(8).setVisible(false),
    );
    this.cometLights = Array.from({ length: COMET_LIGHTS }, () => this.lights.addLight(0, 0, 40, COMET_LIGHT[0], 0));
    const oneShot = (depth) => {
      const s = this.add.sprite(-50, -50, 'orbit-bits').setDepth(depth).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
      s.on('animationcomplete', () => s.setVisible(false));
      return s;
    };
    this.trails = Array.from({ length: 48 }, () => oneShot(7));
    this.nextTrail = 0;
    this.sparks = Array.from({ length: 8 }, () => oneShot(9));
    this.nextSpark = 0;

    this.aimG = this.add.graphics().setDepth(10);
    this.cursor = { x: 36, y: 150, shown: false };
    this.drag = null;
    this.input.on('pointerdown', (p) => {
      this.drag = { x: p.x, y: p.y, cx: p.x, cy: p.y };
    });
    this.input.on('pointermove', (p) => {
      if (!this.drag) return;
      this.drag.cx = p.x;
      this.drag.cy = p.y;
    });
    const release = (p) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      // A cancelled touch (the system took the gesture) arrives as an up with wasCanceled: it flings nothing.
      if (p.wasCanceled) return;
      const dx = p.x - d.x, dy = p.y - d.y;
      if (Math.hypot(dx, dy) < 6) this.flingAt(d.x, d.y, this.nearestPlanet(d.x, d.y));
      else this.fling(d.x, d.y, dx * 2.4, dy * 2.4);
    };
    // A release outside the canvas still flings (Phaser reports it as pointerupoutside).
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);

    // Probe fields for the checks (nothing on the page reads them).
    const probe = this.probe;
    probe.reduced = this.reduced;
    probe.cometCap = COMET_CAP;
    probe.heard = Object.fromEntries(ROLES.map((r) => [r, 0]));
    probe.flung = 0;
    probe.passes = 0;
    probe.sung = 0;
    probe.effects = [];
    probe.effectCount = 0;
    // Recent passes: which comet (its fling number) passed which planet, and whether its note was heard.
    probe.passLog = [];
    probe.orbit = { tilt: TILT, sun: SUN, companion: COMPANION, orbits: ORBITS, keys: ORDER };
    Object.defineProperty(probe, 'comets', { enumerable: true, get: () => this.comets.length });
    Object.defineProperty(probe, 'planets', {
      enumerable: true,
      get: () => Object.fromEntries(this.planets.map((p) => [p.role, { reactions: p.reactions }])),
    });
    probe.lights = () => ({ count: this.lights.getLightCount(), visible: this.lights.visibleLights, max: this.lights.maxLights, cfg: cfg.maxLights });
    // Whether any visible sprite overlaps a rectangle (the R4 check samples sky that no sprite covers).
    probe.occupied = (x, y, w, h) => {
      const r = new Phaser.Geom.Rectangle(x - 1, y - 1, w + 2, h + 2);
      return this.children.list.some((o) => o instanceof Phaser.GameObjects.Sprite && o.visible && Phaser.Geom.Intersects.RectangleToRectangle(r, o.getBounds()));
    };
  }

  setWorld(i, instant) {
    this.worldTarget = i / 2;
    if (instant || this.worldMix == null) this.worldMix = this.worldTarget;
    const w = WORLDS[i];
    this.sun.anims.chain();
    this.loop(this.sun, `sun_idle_${w}`);
    this.companion.anims.chain();
    this.companion.setVisible(i === 2);
    if (i === 2) this.loop(this.companion, 'companion_idle_binary');
    this.lights.setAmbientColor(AMBIENT[i]);
    this.sunLight.setColor(SUN_LIGHT[i]);
    this.companionLight.intensity = i === 2 ? 1.1 : 0;
    for (const p of this.planets) p.dress();
    for (const c of this.comets) this.loop(c.sprite, `comet_fly_${w}`);
    for (const l of this.cometLights) l.setColor(COMET_LIGHT[i]);
    if (this.audio) this.applyVoices();
  }

  onAttach() {
    this.viz.listen(this.audio.meter);
    this.applyVoices();
  }

  fxSettings() {
    const { echo, space, shimmer } = this.knobs;
    return {
      sends: { reverb: 0.2 + space * 0.6, delay: echo * 0.6, chorus: shimmer * 0.7 },
      fx: { delayMs: 320 + echo * 280, feedback: 0.15 + echo * 0.45, size: 0.5 + space * 0.45, damp: 0.4 },
    };
  }

  /** The world's voices: set on attach and on a world change only (knobs never reload presets). */
  applyVoices() {
    const { sends, fx } = this.fxSettings();
    VOICES[this.world].forEach(([engine, preset, gainDb], part) => this.audio.hand.voice(part, engine, preset, { gainDb, ...sends }));
    this.audio.hand.fx(fx);
  }

  setKnob() {
    if (!this.audio) return;
    const { sends, fx } = this.fxSettings();
    for (let part = 0; part < ROLES.length; part++) this.sends(this.audio.hand, part, sends);
    this.audio.hand.fx(fx);
  }

  onKey(e) {
    const n = Number(e.key);
    const c = this.cursor;
    const flingKey = (n >= 1 && n <= 4) || e.key === ' ' || e.key === 'Enter';
    if (flingKey) {
      const now = performance.now() / 1000;
      if (now - this.lastKeyFling < KEY_GAP) return e.preventDefault();
      this.lastKeyFling = now;
    }
    if (n >= 1 && n <= 4) this.flingPast(this.planetBy[ORDER[n - 1]]);
    else if (e.key === 'ArrowLeft') c.x = Math.max(6, c.x - 8);
    else if (e.key === 'ArrowRight') c.x = Math.min(this.W - 6, c.x + 8);
    else if (e.key === 'ArrowUp') c.y = Math.max(6, c.y - 8);
    else if (e.key === 'ArrowDown') c.y = Math.min(this.H - 6, c.y + 8);
    else if (e.key === ' ' || e.key === 'Enter') this.flingAt(c.x, c.y, this.nearestPlanet(c.x, c.y));
    else return;
    if (e.key.startsWith('Arrow')) {
      c.shown = true;
      this.acted();
    }
    e.preventDefault();
  }

  nearestPlanet(x, y) {
    return this.planets.reduce((best, p) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(best.x - x, best.y - y) ? p : best));
  }

  /** Key 1 to 4: launch from a point off the planet's flank, from the first spot whose simulated comet passes it. */
  flingPast(planet) {
    const out = Math.atan2(planet.y - SUN.y, planet.x - SUN.x);
    let tried = 0;
    for (const dist of [70, 85, 55]) {
      for (const turn of [0.9, -0.9, 1.7, -1.7, 0, 2.5, -2.5, Math.PI]) {
        const x = planet.x + Math.cos(out + turn) * dist;
        const y = planet.y + Math.sin(out + turn) * dist;
        if (x < 12 || x > this.W - 12 || y < 12 || y > this.H - 12 || Math.hypot(x - SUN.x, y - SUN.y) < 50) continue;
        if (this.planets.some((o) => o !== planet && Math.hypot(o.x - x, o.y - y) < 24)) continue;
        const v = this.aim(x, y, planet);
        if (v) return this.fling(x, y, v[0], v[1]);
        if (++tried >= 6) break;
      }
      if (tried >= 6) break;
    }
    return this.flingAt(planet.x > SUN.x ? 20 : this.W - 20, 20, planet);
  }

  /** Fling from (x, y) at a velocity found by simulating the same gravity, so the comet passes `planet` closely. */
  flingAt(x, y, planet) {
    const v = this.aim(x, y, planet);
    if (v) return this.fling(x, y, v[0], v[1]);
    // No simulated launch passes it from here: throw straight at where it will be.
    const [tx, ty] = planet.at(this.orbitT + 0.5 * this.motion);
    const ang = Math.atan2(ty - y, tx - x);
    return this.fling(x, y, Math.cos(ang) * 120, Math.sin(ang) * 120);
  }

  /** A launch velocity whose simulated comet makes a full pass of `planet` (and survives it), or null. */
  aim(x0, y0, planet) {
    const [tx, ty] = planet.at(this.orbitT + 0.5 * this.motion);
    const base = Math.atan2(ty - y0, tx - x0);
    let best = null;
    for (const speed of [120, 150, 95]) {
      for (let k = 0; k <= 24; k++) {
        const ang = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.05;
        const vx = Math.cos(ang) * speed, vy = Math.sin(ang) * speed;
        const r = this.simulatePass(x0, y0, vx, vy, planet);
        if (!r) continue;
        const score = Math.abs(r.minD - 9) + r.t * 4;
        if (!best || score < best.score) best = { score, vx, vy };
        if (r.minD >= 5 && r.minD <= 13 && r.t < 0.9) break;
      }
      if (best) break;
    }
    return best ? [best.vx, best.vy] : null;
  }

  /**
   * The live physics and pass rule (moveComets, watchPass) run ahead for 2 s: when a comet launched so would sing at
   * `planet` (inside PASS_R, then receding), with how close it came, or null if it never does, leaves the stage
   * first, or falls into a sun before or within 0.1 s after the pass.
   */
  simulatePass(x, y, vx, vy, planet) {
    const h = 1 / 120;
    let inside = false, minD = 1e9, sangAt = -1;
    for (let s = 1; s <= 240; s++) {
      const T = this.orbitT + s * h * this.motion;
      const [ax, ay, dead] = this.gravity(x, y, T);
      if (dead) return null;
      vx += ax * h;
      vy += ay * h;
      const sp = Math.hypot(vx, vy);
      if (sp > 420) {
        vx *= 420 / sp;
        vy *= 420 / sp;
      }
      x += vx * h;
      y += vy * h;
      if (x < -30 || x > this.W + 30 || y < -30 || y > this.H + 30) return null;
      if (sangAt > 0) {
        if (s - sangAt >= 12) return { t: sangAt * h, minD };
        continue;
      }
      const [px, py] = planet.at(T);
      const d = Math.hypot(px - x, py - y);
      if (!inside) {
        if (d < PASS_R) {
          inside = true;
          minD = d;
        }
      } else if (d > PASS_R + 4) return null;
      else if (d < minD) minD = d;
      else if (d > minD + 0.5) sangAt = s;
    }
    return null;
  }

  /** Acceleration at (x, y) from the sun (or the binary pair) and the planets at orbital time T; dead = fell into a sun. */
  gravity(x, y, T) {
    let ax = 0, ay = 0, dead = false;
    const pull = (bx, by, gm, eps) => {
      const dx = bx - x, dy = by - y;
      const r2 = dx * dx + dy * dy;
      const k = gm / Math.pow(r2 + eps * eps, 1.5);
      ax += dx * k;
      ay += dy * k;
      return r2;
    };
    if (this.world === 2) {
      const [cx, cy] = this.companionAt(T);
      const px = SUN.x - (cx - SUN.x) * COMPANION.bary, py = SUN.y - (cy - SUN.y) * COMPANION.bary;
      if (pull(px, py, SUN_GM * (1 - COMPANION.mass), 9) < SUN_R[2] ** 2 * 0.6) dead = true;
      if (pull(cx, cy, SUN_GM * COMPANION.mass, 6) < 25) dead = true;
    } else if (pull(SUN.x, SUN.y, SUN_GM, 10) < SUN_R[this.world] ** 2 * 0.6) dead = true;
    for (const p of this.planets) {
      const [px, py] = p.at(T);
      pull(px, py, p.orbit.gm, 5);
    }
    return [ax, ay, dead];
  }

  companionAt(T) {
    const th = (Math.PI * 2 * T) / COMPANION.period;
    return [SUN.x + Math.cos(th) * COMPANION.a, SUN.y + Math.sin(th) * COMPANION.b];
  }

  /** Launch a comet; at the cap, the oldest retires first. */
  fling(x, y, vx, vy) {
    this.acted();
    const speed = Math.hypot(vx, vy);
    const k = speed > 240 ? 240 / speed : speed < 50 && speed > 0 ? 50 / speed : 1;
    if (this.comets.length >= COMET_CAP) this.retire(this.comets[0]);
    const id = ++this.cometSeq;
    const sprite = this.cometPool.find((s) => !s.visible);
    sprite.setVisible(true).setPosition(x, y).setScale(1).setAlpha(1);
    this.loop(sprite, `comet_fly_${WORLDS[this.world]}`);
    this.comets.push({ id, sprite, x, y, vx: vx * k, vy: vy * k, age: 0, glow: 0.6, trailAt: 0, near: new Map() });
    this.probe.flung++;
  }

  retire(c) {
    const i = this.comets.indexOf(c);
    if (i >= 0) this.comets.splice(i, 1);
    c.sprite.anims.stop();
    c.sprite.setVisible(false);
    for (const q of this.queue) if (q.comet === c) q.comet = null;
  }

  /** Advance every comet; a closest approach to a planet (inside PASS_R) queues its note. */
  moveComets(dt, T0) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (const c of [...this.comets]) {
      let dead = false;
      for (let s = 1; s <= steps && !dead; s++) {
        const T = T0 + s * h * this.motion;
        const [ax, ay, fell] = this.gravity(c.x, c.y, T);
        dead = fell;
        c.vx += ax * h;
        c.vy += ay * h;
        const sp = Math.hypot(c.vx, c.vy);
        if (sp > 420) {
          c.vx *= 420 / sp;
          c.vy *= 420 / sp;
        }
        c.x += c.vx * h;
        c.y += c.vy * h;
      }
      c.age += dt;
      c.glow = Math.max(0.35, c.glow - dt * 1.2);
      if (dead) this.spark(c.x, c.y);
      if (dead || c.age > COMET_LIFE || c.x < -30 || c.x > this.W + 30 || c.y < -30 || c.y > this.H + 30) {
        this.retire(c);
        continue;
      }
      c.sprite.setPosition(c.x, c.y).setRotation(Math.atan2(c.vy, c.vx));
      if (c.age > COMET_LIFE - 1) c.sprite.setAlpha(COMET_LIFE - c.age);
      if (c.age >= c.trailAt) {
        c.trailAt = c.age + 0.06;
        const t = this.trails[this.nextTrail];
        this.nextTrail = (this.nextTrail + 1) % this.trails.length;
        t.setVisible(true).setPosition(c.x, c.y).setRotation(Math.atan2(c.vy, c.vx)).play({ key: `trail_fade_${WORLDS[this.world]}`, repeat: 0 });
      }
      for (const p of this.planets) this.watchPass(c, p);
    }
  }

  watchPass(c, p) {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    let st = c.near.get(p);
    if (!st) c.near.set(p, (st = { inside: false, sung: false, minD: 1e9, vx: 0, vy: 0, cool: -1 }));
    if (!st.inside) {
      if (d < PASS_R && c.age > st.cool) Object.assign(st, { inside: true, sung: false, minD: d, vx: c.vx, vy: c.vy });
      return;
    }
    if (d > PASS_R + 4) {
      st.inside = false;
      st.cool = c.age + 1.2;
      return;
    }
    if (d < st.minD) st.minD = d;
    else if (!st.sung && d > st.minD + 0.5) {
      st.sung = true;
      this.pass(c, p, st);
    }
  }

  /**
   * A comet at its closest approach to a planet. Register from the distance to the sun (30 px from it = MIDI 84,
   * 140 px = MIDI 60, nearer is higher); the slingshot is the bend of the comet's path during the pass (radians)
   * plus its relative speed gain: under 0.1 the note is the first chord tone at or above the register, 0.1+ one
   * chord tone higher, 0.25+ two, 0.45+ three. The note itself is picked from the chord at the step it plays on.
   */
  pass(c, p, st) {
    this.probe.passes++;
    const dSun = Math.hypot(c.x - SUN.x, c.y - SUN.y);
    const floor = Math.round(84 - Phaser.Math.Clamp((dSun - 30) / 110, 0, 1) * 24);
    const v0 = Math.hypot(st.vx, st.vy) || 1;
    const v1 = Math.hypot(c.vx, c.vy);
    const bend = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(c.vy, c.vx) - Math.atan2(st.vy, st.vx)));
    const sling = bend + Math.max(0, (v1 - v0) / v0);
    const steps = sling >= 0.45 ? 3 : sling >= 0.25 ? 2 : sling >= 0.1 ? 1 : 0;
    if (this.queue.length >= 6) this.queue.shift();
    const log = { id: c.id, role: p.role, sung: false };
    this.probe.passLog.push(log);
    if (this.probe.passLog.length > 100) this.probe.passLog.shift();
    this.queue.push({ comet: c, planet: p, log, floor, steps, x: c.x, y: c.y, vel: Math.min(112, 84 + v1 / 10), at: this.audio?.ctx.currentTime ?? 0, wall: performance.now() });
  }

  /** Look-ahead: queued passes play on the band's next sixteenths (two per step at most), on the chord sounding then. */
  schedule() {
    const { band, audio } = this;
    if (!audio || !this.queue.length && !band?.player) return;
    const now = audio.ctx.currentTime;
    // Stale passes are dropped by the audio clock and by the wall clock (a hidden tab suspends the audio clock, and
    // passes made then must not play as a burst on return).
    const wall = performance.now();
    this.queue = this.queue.filter((q) => now - q.at < 1 && wall - q.wall < 1000);
    if (!band?.player || !band.score) {
      for (const q of this.queue.splice(0, 2)) this.sing(q, band?.tones ?? [0, 2, 4, 7, 9], now + 0.02);
      return;
    }
    const horizon = band.beatAt(now + 0.12) * 4;
    let step = Math.max(this.scheduled + 1, Math.floor(band.beatAt(now) * 4) + 1);
    for (; step <= horizon; step++) {
      for (const q of this.queue.splice(0, 2)) this.sing(q, band.tonesAt(step / 4), band.timeOf(step / 4));
      this.scheduled = step;
    }
  }

  sing(q, tones, t) {
    const part = ROLES.indexOf(q.planet.role);
    const note = this.band.degree(q.steps, q.floor, tones);
    this.audio.hand.note(part, note, Math.round(q.vel), 1.1, t);
    this.pending.push({ part, note, q, until: t + 2 });
  }

  onTrack() {
    this.scheduled = -1;
  }

  /** A comet's note is heard: the sky flares where it passed, a spark bursts, the sun flares, the comet glows. */
  onHandNote(n) {
    const k = this.pending.findIndex((p) => p.part === n.part && p.note === n.note);
    if (k < 0) return;
    const { q } = this.pending.splice(k, 1)[0];
    this.probe.sung++;
    q.log.sung = true;
    this.spark(q.x, q.y);
    this.flare = { x: q.x, y: q.y, at: performance.now() / 1000 };
    this.env.sun = 1;
    // The comet, its spark and the sky light up; the planet's own light stays with its band part.
    if (q.comet) q.comet.glow = 1;
    const now = performance.now() / 1000;
    if (now - this.lastSunFlare > 0.25) {
      this.lastSunFlare = now;
      const body = this.world === 2 && n.note % 2 ? this.companion : this.sun;
      const w = WORLDS[this.world];
      const tag = body === this.companion ? 'binary' : w;
      body.anims.chain();
      body.play({ key: `${body === this.companion ? 'companion' : 'sun'}_flare_${tag}`, repeat: 0 });
      body.chain({ key: `${body === this.companion ? 'companion' : 'sun'}_idle_${tag}`, repeat: -1 });
    }
    this.probe.effectCount++;
    this.probe.effects.push({ x: Math.round(q.x), y: Math.round(q.y), t: performance.now(), n: this.probe.effectCount });
    if (this.probe.effects.length > 20) this.probe.effects.shift();
  }

  spark(x, y) {
    const s = this.sparks[this.nextSpark];
    this.nextSpark = (this.nextSpark + 1) % this.sparks.length;
    s.setVisible(true).setPosition(x, y).play({ key: `spark_burst_${WORLDS[this.world]}`, repeat: 0 });
  }

  /** The band, as heard: each note of a part is one reaction of that part's planet. */
  onBandNote({ role, vel }) {
    this.probe.heard[role] = (this.probe.heard[role] ?? 0) + 1;
    const p = this.planetBy[role];
    if (!p) return;
    p.react(vel, performance.now() / 1000);
    if (role === 'beacon') this.env.beacon = 1;
    else if (role === 'drift') this.env.drift = Math.min(1, this.env.drift + 0.35 * (vel / 127));
  }

  tick(t, dt) {
    dt = Math.min(dt, 0.05);
    const now = performance.now() / 1000;
    if (this.audio) this.schedule();
    this.worldMix += (this.worldTarget - this.worldMix) * Math.min(1, dt * 3);
    const T0 = this.orbitT;
    this.orbitT += dt * this.motion;
    const T = this.orbitT;

    // The binary pair circles its barycentre; elsewhere the sun sits still.
    const [cx, cy] = this.companionAt(T);
    if (this.world === 2) {
      const px = SUN.x - (cx - SUN.x) * COMPANION.bary, py = SUN.y - (cy - SUN.y) * COMPANION.bary;
      this.sun.setPosition(Math.round(px), Math.round(py));
      this.companion.setPosition(Math.round(cx), Math.round(cy)).setDepth(cy >= SUN.y ? 4.5 : 3.5);
      this.sunLight.x = px;
      this.sunLight.y = py;
      this.companionLight.x = cx;
      this.companionLight.y = cy;
    } else {
      this.sun.setPosition(SUN.x, SUN.y);
      this.sunLight.x = SUN.x;
      this.sunLight.y = SUN.y;
    }
    this.sunLight.intensity = SUN_POWER[this.world] + this.env.sun * 0.8;

    for (const p of this.planets) p.update(T, dt, now);
    this.moveComets(dt, T0);

    // The fixed comet-light pool follows the newest comets.
    const lit = this.comets.slice(-COMET_LIGHTS);
    this.cometLights.forEach((l, i) => {
      const c = lit[i];
      if (c) {
        l.x = c.x;
        l.y = c.y;
        l.intensity = 0.5 + c.glow * 2.2;
      } else l.intensity = 0;
    });

    // Aim line while dragging; the keyboard launcher once it has been moved.
    const g = this.aimG;
    g.clear();
    if (this.drag) {
      const d = this.drag;
      g.lineStyle(1, 0xffffff, 0.7).lineBetween(d.x, d.y, d.cx, d.cy);
      g.fillStyle(0xffffff, 0.9).fillRect(Math.round(d.x) - 1, Math.round(d.y) - 1, 3, 3);
    }
    if (this.cursor.shown) g.lineStyle(1, 0x9fe8ff, 1).strokeCircle(this.cursor.x, this.cursor.y, 4);

    this.pending = this.pending.filter((p) => !this.audio || p.until > this.audio.ctx.currentTime);
    this.env.sun = Math.max(0, this.env.sun - dt * 1.5);
    this.env.beacon = Math.max(0, this.env.beacon - dt * 2.5);
    this.env.drift = Math.max(0, this.env.drift - dt * 0.25);
    // The flare runs on the wall clock (dt is clamped on slow frames), so it always lasts 1.6 s.
    const f = this.flare;
    const age = now - f.at;
    this.vizKnobs = [
      this.worldMix,
      this.env.sun,
      f.x / this.W,
      1 - f.y / this.H,
      age < 1.6 ? Math.max(0.005, age / 1.6) : 0,
      this.reduced ? 0 : this.env.beacon * 0.6,
      ((T / COMPANION.period) % 1 + 1) % 1,
      this.env.drift,
    ];
  }
}

boot(cfg, OrbitSong);
