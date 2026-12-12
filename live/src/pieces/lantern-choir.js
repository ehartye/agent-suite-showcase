// Lantern Choir: lantern spirits over a night pond. The band plays a beeps-composed song on felucca; tap a spirit
// and it sings on the second felucca, pitched by its height and locked to the chord sounding now. Spirits near it
// join in harmony. Each voice lights the normal-mapped scene and sends a vizard ripple across the water.
import Phaser from 'phaser';
import { Piece, boot } from '../stage/boot.js';
import { art } from '../plugins.js';
import glsl from '../shaders/lantern-pond.glsl?raw';

const HORIZON = 0.46; // matches the shader
const SPIRITS = 7;

const cfg = {
  slug: 'lantern-choir',
  title: 'Lantern Choir',
  lede: 'A harbor hymn plays on the water. The lantern spirits are yours to sing.',
  howto: 'Tap or click a lantern (or press 1 to 7). Higher lanterns sing higher, and the ones floating near it join in harmony.',
  begin: 'Wake the lanterns',
  background: '#05060f',
  maxLights: 12,
  tracks: [
    { name: 'Harbor Vespers', file: 'harbor-vespers.live.json', blurb: '72 BPM, D dorian: a hymn without a melody, so you sing it' },
    { name: 'Paper Festival', file: 'paper-festival.live.json', blurb: '108 BPM, F major: a parade with a hummable lead' },
    { name: 'Tide of Wishes', file: 'tide-of-wishes.live.json', blurb: '88 BPM waltz, A minor: koto, bowed cello, temple bells' },
  ],
  worlds: [
    { name: 'Harbor night', blurb: 'A lighthouse, mooring posts and a choir voice' },
    { name: 'Festival dusk', blurb: 'Bunting, candle boats and a harp' },
    { name: 'First snow', blurb: 'Frosted reeds, falling snow and tubular bells' },
  ],
  check: { actions: [{ key: '3', wait: 500 }, { key: '5', wait: 500 }, { click: [0.5, 0.3], wait: 400 }] },
  knobs: [
    { id: 'mist', label: 'Mist', value: 0.25, hint: 'Fog on the water, and more reverb on the lanterns' },
    { id: 'echo', label: 'Echo', value: 0.35, hint: 'How long each lantern echoes over the water' },
    { id: 'drift', label: 'Drift', value: 0.4, hint: 'How fast the lanterns wander' },
  ],
};

// The visitor's two voices in each world: [part, engine, preset, options]. Part 0 sings, part 1 harmonizes.
const VOICES = [
  [[0, 'trio', 'CHIP CHOIR', { gainDb: -7 }], [1, 'fm6', 'GLASS BELL', { gainDb: -11 }]],
  [[0, 'phys', 'SYMP HARP', { gainDb: -5 }], [1, 'phys', 'NYLON GTR', { gainDb: -10 }]],
  [[0, 'fm6', 'TUBULAR', { gainDb: -8 }], [1, 'phys', 'TEMPLE BELL', { gainDb: -12 }]],
];
const AMBIENT = [0x1c2246, 0x3a1f36, 0x46506e];
const LIGHT_TINT = [[1, 0.78, 0.45], [1, 0.62, 0.32], [0.82, 0.9, 1]];

class LanternChoir extends Piece {
  preloadArt() {
    this.loadSprite('lantern', art('lantern/lantern'));
    this.loadSprite('pond', art('pond/pond'));
  }

  build() {
    const { W, H } = this;
    this.horizonY = Math.round(H * (1 - HORIZON));
    this.addViz(glsl);
    this.makeAnims('lantern');
    this.makeAnims('pond');
    this.ripples = [{ x: 0, y: 0, age: 9 }, { x: 0, y: 0, age: 9 }];
    this.nextRipple = 0;
    this.pending = [];

    const prop = (x, y, anim, world, opts = {}) => {
      const s = this.add.sprite(x, y, 'pond').setOrigin(0.5, opts.originY ?? 1).setLighting(true).setDepth(opts.depth ?? 2);
      this.loop(s, anim, opts.delay ?? 0);
      if (opts.scale) s.setScale(opts.scale);
      s.world = world;
      return s;
    };
    const hy = this.horizonY;
    this.props = [
      prop(48, hy + 3, 'lighthouse', 0, { depth: 1, scale: 0.75 }),
      prop(86, H + 6, 'post', 0),
      prop(258, H + 2, 'post', 0),
      prop(14, H + 2, 'reeds', 0),
      prop(306, H + 4, 'reeds', 0, { delay: 300 }),
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => prop(16 + i * 32, -2, 'bunting', 1, { originY: 0, depth: 5, delay: i * 80 })),
      prop(110, H - 8, 'boat', 1),
      prop(226, H - 20, 'boat', 1, { delay: 200 }),
      prop(14, H + 2, 'reeds_frost', 2),
      prop(306, H + 4, 'reeds_frost', 2, { delay: 300 }),
      prop(86, H + 6, 'post_snow', 2),
      prop(258, H + 2, 'post_snow', 2),
    ];
    this.boatLights = [this.lights.addLight(110, H - 18, 46, 0xffc870, 0), this.lights.addLight(226, H - 30, 46, 0xffc870, 0)];
    this.moonLight = this.lights.addLight(W * 0.78, H * (1 - 0.8), 260, 0x9fb4ff, 0.7);

    const dot = this.textures.createCanvas('dot', 1, 1);
    dot.context.fillStyle = '#ffffff';
    dot.context.fillRect(0, 0, 1, 1);
    dot.refresh();
    this.snow = this.add
      .particles(0, -4, 'dot', {
        x: { min: 0, max: W },
        lifespan: 9000,
        speedY: { min: 7, max: 15 },
        speedX: { min: -5, max: 3 },
        alpha: { min: 0.5, max: 1 },
        frequency: 70,
        emitting: false,
      })
      .setDepth(6);
    this.sparkles = this.add
      .particles(0, 0, 'dot', {
        lifespan: 900,
        speed: { min: 6, max: 18 },
        scale: { start: 2, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: 0xfff3c0,
        emitting: false,
      })
      .setDepth(1);

    const rand = mulberry(7);
    this.spirits = Array.from({ length: SPIRITS }, (_, i) => {
      const x = 26 + i * (W - 52) / (SPIRITS - 1) + (rand() - 0.5) * 14;
      const baseY = 30 + ((i * 3) % 5) * 15 + rand() * 6;
      const sprite = this.add.sprite(x, baseY, 'lantern').setOrigin(0.5).setLighting(true).setDepth(4);
      this.loop(sprite, 'idle', i * 110);
      sprite.setInteractive(new Phaser.Geom.Rectangle(-6, -4, 36, 40), Phaser.Geom.Rectangle.Contains);
      sprite.input.cursor = 'pointer';
      sprite.on('pointerdown', () => this.sing(i));
      const reflection = this.add.sprite(x, 0, 'lantern').setFlipY(true).setScale(1, 0.55).setAlpha(0.12).setDepth(3).setTint(0x8fa8ff);
      this.loop(reflection, 'idle', i * 110);
      const light = this.lights.addLight(x, baseY, 64, 0xffb060, 0.35);
      return { sprite, reflection, light, x, baseY, y: baseY, phase: rand() * 6.28, vx: (rand() < 0.5 ? -1 : 1) * (2 + rand() * 3), glow: 0, bob: 0 };
    });
  }

  setWorld(i, instant) {
    this.worldTarget = i / 2;
    if (instant || this.worldMix == null) this.worldMix = this.worldTarget;
    for (const p of this.props) p.setVisible(p.world === i);
    this.snow.emitting = i === 2;
    if (i !== 2) this.snow.killAll();
    for (const l of this.boatLights) l.intensity = i === 1 ? 1.2 : 0;
    this.lights.setAmbientColor(AMBIENT[i]);
    this.moonLight.setColor(i === 1 ? 0xffb070 : i === 2 ? 0xd8e4ff : 0x9fb4ff);
    if (this.audio) this.applyVoices();
  }

  applyVoices() {
    const { hand } = this.audio;
    const mist = this.knobs.mist;
    const echo = this.knobs.echo;
    for (const [part, engine, preset, opts] of VOICES[this.world]) {
      hand.voice(part, engine, preset, { ...opts, reverb: 0.25 + mist * 0.6, delay: echo * 0.7, chorus: 0.2 });
    }
    hand.fx({ delayMs: 380 + echo * 240, feedback: 0.15 + echo * 0.5, size: 0.6 + mist * 0.35, damp: 0.4 });
  }

  onAttach() {
    this.applyVoices();
    this.viz.listen(this.audio.meter);
  }

  setKnob(id) {
    if ((id === 'mist' || id === 'echo') && this.audio) this.applySends();
  }

  applySends() {
    const { mist, echo } = this.knobs;
    for (const [part] of VOICES[this.world]) this.sends(this.audio.hand, part, { reverb: 0.25 + mist * 0.6, delay: echo * 0.7, chorus: 0.2 });
    this.audio.hand.fx({ delayMs: 380 + echo * 240, feedback: 0.15 + echo * 0.5, size: 0.6 + mist * 0.35, damp: 0.4 });
  }

  onKey(e) {
    const n = Number(e.key);
    if (n >= 1 && n <= SPIRITS) {
      this.sing(n - 1);
      e.preventDefault();
    }
  }

  /** A spirit sings: its height picks the pitch, the band's chord picks the note; neighbours harmonize. */
  sing(i) {
    if (!this.audio) return;
    this.acted();
    const s = this.spirits[i];
    const t = this.audio.ctx.currentTime + 0.01;
    const wanted = Math.round(86 - ((s.y - 20) / 110) * 26);
    const note = this.band.snap(wanted);
    this.audio.hand.note(0, note, 104, 0.85, t);
    this.pending.push({ part: 0, note, i, until: t + 2 });
    const near = this.spirits
      .map((o, j) => ({ j, d: Math.hypot(o.x - s.x, o.y - s.y) }))
      .filter((o) => o.j !== i && o.d < 72)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    near.forEach(({ j }, k) => {
      const below = this.band.snap(note - (k === 0 ? 4 : 8));
      const h = below === note ? this.band.snap(note - 9) : below;
      this.audio.hand.note(1, h, 70, 1.1, t + 0.07 * (k + 1));
      this.pending.push({ part: 1, note: h, i: j, until: t + 2 });
    });
  }

  onHandNote(n) {
    const k = this.pending.findIndex((p) => p.part === n.part && p.note === n.note);
    if (k < 0) return;
    const { i } = this.pending.splice(k, 1)[0];
    const s = this.spirits[i];
    s.glow = n.part === 0 ? 1 : 0.7;
    s.sprite.play({ key: 'sing', repeat: 1 }).chain({ key: 'idle', repeat: -1 });
    this.viz.pulse(n.part === 0 ? 0.9 : 0.5);
    const slot = this.ripples[this.nextRipple];
    this.nextRipple = 1 - this.nextRipple;
    const waterY = Math.min(this.H - 6, Math.max(this.horizonY + 5, this.horizonY + (this.horizonY - s.y) * 0.5 + 8));
    slot.x = s.x / this.W;
    slot.y = (1 - waterY / this.H) / HORIZON;
    slot.age = 0;
  }

  onBandNote({ role, note, vel }) {
    if (role === 'bass') this.viz.pulse(0.35 * (vel / 127));
    else if (/bell|lead|keys/.test(role)) {
      if (!this.reduced) this.sparkles.emitParticleAt(((note * 37) % (this.W - 40)) + 20, 12 + ((note * 13) % 50), 3);
    } else if (/pulse|koto|drums/.test(role)) {
      for (const s of this.spirits) s.bob = Math.min(1, s.bob + 0.25 * (vel / 127));
    }
  }

  tick(t, dt) {
    const drift = this.knobs.drift;
    this.worldMix += (this.worldTarget - this.worldMix) * Math.min(1, dt * 2.5);
    const motion = this.reduced ? 0.25 : 1;
    for (const s of this.spirits) {
      s.x += s.vx * dt * drift * motion;
      if (s.x < 10 || s.x > this.W - 10) s.vx *= -1;
      s.bob *= 0.9;
      s.y = s.baseY + Math.sin(t * 0.9 + s.phase) * 3 * motion - s.bob * 4;
      s.sprite.setPosition(Math.round(s.x), Math.round(s.y));
      const ry = this.horizonY + (this.horizonY - s.y) * 0.5 + 8;
      s.reflection.setPosition(Math.round(s.x + Math.sin(t * 3 + s.phase) * 1.2), Math.round(ry)).setVisible(ry < this.H + 16);
      s.glow = Math.max(0, s.glow - dt * 1.4);
      s.light.x = s.x;
      s.light.y = s.y;
      s.light.intensity = 0.35 + s.glow * 3.4;
      const [r, g, b] = LIGHT_TINT[this.world];
      s.light.color.set(r, g, b);
      s.reflection.setAlpha(0.1 + s.glow * 0.45);
    }
    for (const r of this.ripples) r.age += dt;
    this.pending = this.pending.filter((p) => !this.audio || p.until > this.audio.ctx.currentTime);
    const [a, b] = this.ripples;
    this.vizKnobs = [
      this.worldMix,
      this.knobs.mist,
      a.x, Math.min(1, a.y), a.age < 2.5 ? Math.max(0.005, a.age / 2.55) : 0,
      b.x, Math.min(1, b.y), b.age < 2.5 ? Math.max(0.005, b.age / 2.55) : 0,
    ];
  }
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

boot(cfg, LanternChoir);
