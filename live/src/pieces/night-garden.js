// Night Garden: plant seeds that grow through their animation tags into looping voices on the second felucca,
// each kind on its own part, on the band's beat and always on its chord. Fireflies (Phaser lights, and vizard
// halos) fly to whichever plant is singing and relight the normal-mapped garden.
import Phaser from 'phaser';
import { Piece, boot } from '../stage/boot.js';
import { art } from '../plugins.js';
import glsl from '../shaders/garden-night.glsl?raw';

const cfg = {
  slug: 'night-garden',
  title: 'Night Garden',
  lede: 'A slow song plays over the beds. Everything you plant joins in.',
  howto: 'Pick a seed packet, then tap the soil to plant it. Each kind sings its own part once it blooms; tap a plant to pull it up. Keys: 1 to 4 pick a seed, arrows move, space plants.',
  begin: 'Open the gate',
  background: '#04060e',
  maxLights: 10,
  check: { actions: [{ key: '1', wait: 50 }, { click: [0.45, 0.85], wait: 300 }, { key: '2', wait: 50 }, { click: [0.7, 0.85], wait: 300 }, { key: ' ', wait: 5200 }], settle: 1500 },
  tracks: [
    { name: 'Moonflower', file: 'moonflower.live.json', blurb: '64 BPM, Db lydian: a slow night with room for your garden' },
    { name: 'Glowworm Reel', file: 'glowworm-reel.live.json', blurb: '104 BPM in three, D mixolydian: a garden that dances' },
  ],
  worlds: [
    { name: 'Moon garden', blurb: 'Moonlight, mist and bells' },
    { name: 'Dawn garden', blurb: 'The first light, plucked strings and wooden bells' },
    { name: 'Glow cave', blurb: 'A cave of glowing moss and chiptune blossoms' },
  ],
  knobs: [
    { id: 'fireflies', label: 'Fireflies', value: 0.6, hint: 'How many fireflies tend the garden' },
    { id: 'breeze', label: 'Breeze', value: 0.4, hint: 'How much the plants sway and the fireflies wander' },
    { id: 'echo', label: 'Echo', value: 0.35, hint: 'Echo on the garden' },
  ],
};

const KINDS = ['bell', 'lily', 'cap', 'vine'];
const GROUND = 162;
const MAX_PLANTS = 12;
// [engine, preset, gainDb] per kind, per world. Each kind is one part of the second felucca.
const VOICES = [
  [['fm6', 'TUBULAR', -11], ['phys', 'SYMP HARP', -9], ['phys', 'MARIMBA', -7], ['analog', 'SOFT PAD', -15]],
  [['phase', 'BELL', -12], ['phys', 'NYLON GTR', -8], ['phys', 'KOTO', -8], ['fm6', 'WARM PAD', -15]],
  [['trio', 'RING BELL', -12], ['lofi', 'ARP 8BIT', -14], ['phys', 'MARIMBA', -7], ['trio', 'CHIP CHOIR', -15]],
];
// Each kind's phrase over a two-bar cycle: [fraction of the cycle, chord degree offset, length in beats].
const PHRASES = {
  bell: [[0, 0, 1.5], [0.375, 1, 1.5], [0.75, 2, 1.5]],
  lily: [[0, 0, 0.5], [1 / 32, 1, 0.5], [2 / 32, 2, 0.5], [0.5, 1, 0.5]],
  cap: [[0, 0, 1], [0.5, 0, 0.75]],
  vine: [[0, 0, 7]],
};
const FLOOR = { bell: 72, lily: 62, cap: 38, vine: 55 };
const LIGHT = [0xd8ff70, 0xffd070, 0x70ffd8];
const AMBIENT = [0x182040, 0x4a3040, 0x103830];

class NightGarden extends Piece {
  preloadArt() {
    this.loadSprite('garden', art('garden/garden'));
  }

  build() {
    this.addViz(glsl);
    this.makeAnims('garden');
    this.selected = 0;
    this.packets = KINDS.map((kind, i) => {
      const s = this.add.sprite(16, 48 + i * 30, 'garden').setOrigin(0.5, 1).setLighting(true).setDepth(5).play(`${kind}_packet`);
      s.setInteractive({ useHandCursor: true }).on('pointerdown', (p, x, y, ev) => {
        ev?.stopPropagation();
        this.select(i);
      });
      return s;
    });
    this.packetLight = this.lights.addLight(16, 40, 36, 0xfff0c0, 1.4);
    this.plants = [];
    this.fireflies = [];
    this.pending = [];
    this.scheduled = -1;
    this.cursorX = 160;
    this.cursorShown = false;
    this.cursorG = this.add.graphics().setDepth(6);
    this.env = { mist: 0, bob: 0 };
    const dot = this.textures.createCanvas('fly', 2, 2);
    dot.context.fillStyle = '#ffffff';
    dot.context.fillRect(0, 0, 2, 2);
    dot.refresh();
    this.sparkles = this.add.particles(0, 0, 'fly', { lifespan: 700, speed: { min: 4, max: 14 }, scale: { start: 0.8, end: 0 }, alpha: { start: 1, end: 0 }, emitting: false }).setDepth(6);
    this.moon = this.lights.addLight(this.W * 0.8, 30, 380, 0x9fb4ff, 0.9);
    for (let i = 0; i < 6; i++) {
      const sprite = this.add.image(Phaser.Math.Between(60, 300), Phaser.Math.Between(60, 140), 'fly').setDepth(7).setBlendMode(Phaser.BlendModes.ADD);
      const light = this.lights.addLight(sprite.x, sprite.y, 44, LIGHT[0], 0);
      this.fireflies.push({ sprite, light, x: sprite.x, y: sprite.y, vx: 0, vy: 0, target: null, glow: 0, phase: Math.random() * 6 });
    }
    this.input.on('pointerdown', (p) => {
      if (p.x < 34) return;
      if (p.y > 110) this.plantOrPull(p.x);
    });
    // Three plants to start, so the garden shows how it works.
    this.plant(100, 1, true);
    this.plant(190, 2, true);
    this.plant(276, 3, true);
    this.select(0);
  }

  select(i) {
    this.selected = i;
    this.packets.forEach((s, j) => s.setY(48 + j * 30 - (i === j ? 4 : 0)));
    this.packetLight.y = 30 + i * 30;
  }

  plantOrPull(x) {
    this.acted();
    const near = this.plants.findIndex((p) => Math.abs(p.x - x) < 9);
    if (near >= 0) return this.pull(near);
    if (this.plants.length >= MAX_PLANTS) return;
    this.plant(x, this.selected);
  }

  plant(x, kindIndex, grown = false) {
    const kind = KINDS[kindIndex];
    x = Phaser.Math.Clamp(Math.round(x), 44, this.W - 10);
    const sprite = this.add.sprite(x, GROUND, 'garden').setOrigin(0.5, 1).setLighting(true).setDepth(4 + (x % 3) * 0.01);
    const plant = { kind, part: kindIndex, x, sprite, grown, degree: Math.floor((x / this.W) * 4), offset: Math.round(((x * 7) % 64) / 8) * 2, glow: 0 };
    if (grown) sprite.play({ key: `${kind}_sway`, repeat: -1 });
    else
      sprite.play(`${kind}_grow`).once('animationcomplete', () => {
        plant.grown = true;
        sprite.play({ key: `${kind}_sway`, repeat: -1 });
      });
    this.plants.push(plant);
  }

  pull(i) {
    const p = this.plants.splice(i, 1)[0];
    this.tweens.add({ targets: p.sprite, alpha: 0, y: GROUND + 6, duration: this.reduced ? 1 : 300, onComplete: () => p.sprite.destroy() });
    for (const f of this.fireflies) if (f.target === p) f.target = null;
  }

  setWorld(i, instant) {
    this.worldTarget = i / 2;
    if (instant || this.worldMix == null) this.worldMix = this.worldTarget;
    this.lights.setAmbientColor(AMBIENT[i]);
    this.moon.setColor(i === 0 ? 0x9fb4ff : i === 1 ? 0xffb090 : 0x60e0c0);
    for (const f of this.fireflies) {
      f.light.setColor(LIGHT[i]);
      f.sprite.setTint(LIGHT[i]);
    }
    if (this.audio) this.applyVoices();
  }

  onAttach() {
    this.viz.listen(this.audio.meter);
    this.applyVoices();
  }

  applyVoices() {
    const echo = this.knobs.echo;
    VOICES[this.world].forEach(([engine, preset, gain], part) => this.audio.hand.voice(part, engine, preset, { gainDb: gain, reverb: 0.45, delay: echo * 0.6, chorus: part === 3 ? 0.4 : 0.1 }));
    this.audio.hand.fx({ delayMs: 360 + echo * 260, feedback: 0.2 + echo * 0.45, size: 0.8, damp: 0.45 });
  }

  setKnob(id) {
    if (id !== 'echo' || !this.audio) return;
    const echo = this.knobs.echo;
    for (let part = 0; part < 4; part++) this.sends(this.audio.hand, part, { reverb: 0.45, delay: echo * 0.6, chorus: part === 3 ? 0.4 : 0.1 });
    this.audio.hand.fx({ delayMs: 360 + echo * 260, feedback: 0.2 + echo * 0.45, size: 0.8, damp: 0.45 });
  }

  onKey(e) {
    const n = Number(e.key);
    if (n >= 1 && n <= 4) this.select(n - 1);
    else if (e.key === 'ArrowLeft') this.cursorX = Math.max(44, this.cursorX - 8);
    else if (e.key === 'ArrowRight') this.cursorX = Math.min(this.W - 10, this.cursorX + 8);
    else if (e.key === ' ' || e.key === 'Enter') this.plantOrPull(this.cursorX);
    else return;
    this.cursorShown = true;
    e.preventDefault();
  }

  /** Schedule each grown plant's phrase in the next ~150 ms, on the band's beat and chord. */
  schedule() {
    const { band, audio } = this;
    if (!band?.player || !band.score) return;
    const now = audio.ctx.currentTime;
    const cycle = band.score.meter * 2 * 4;
    const horizon = band.beatAt(now + 0.15) * 4;
    let step = Math.max(this.scheduled + 1, Math.floor(band.beatAt(now) * 4) + 1);
    for (; step <= horizon; step++) {
      for (const p of this.plants) {
        if (!p.grown) continue;
        const pos = (((step - p.offset) % cycle) + cycle) % cycle;
        for (const [frac, deg, beats] of PHRASES[p.kind]) {
          if (pos !== Math.round(frac * cycle)) continue;
          const tones = band.tonesAt(step / 4);
          const note = band.degree(p.degree + deg, FLOOR[p.kind], tones);
          const t = band.timeOf(step / 4);
          audio.hand.note(p.part, note, p.kind === 'vine' ? 70 : 88, (beats * 60) / band.score.bpm, t);
          this.pending.push({ part: p.part, note, plant: p, until: t + 2 });
        }
      }
      this.scheduled = step;
    }
  }

  onTrack() {
    this.scheduled = -1;
  }

  onHandNote(n) {
    const k = this.pending.findIndex((p) => p.part === n.part && p.note === n.note);
    if (k < 0) return;
    const { plant } = this.pending.splice(k, 1)[0];
    if (!this.plants.includes(plant)) return;
    plant.glow = 1;
    this.viz.pulse(0.3);
    // The nearest free firefly flies to the singing plant.
    const active = this.fireflies.slice(0, this.flyCount);
    const free = active.filter((f) => !f.target || f.glow < 0.3);
    const f = (free.length ? free : active).sort((a, b) => Math.abs(a.x - plant.x) - Math.abs(b.x - plant.x))[0];
    if (f) {
      f.target = plant;
      f.glow = 1;
    }
  }

  onBandNote({ role, vel }) {
    const v = vel / 127;
    if (role === 'bed') this.env.mist = Math.min(1, this.env.mist + 0.3 * v);
    else if (role === 'root') this.env.bob = Math.min(1, this.env.bob + 0.6 * v);
    else if (role === 'dew' && this.plants.length && !this.reduced) {
      const p = this.plants[Math.floor(Math.random() * this.plants.length)];
      this.sparkles.emitParticleAt(p.x, GROUND - 24, 3);
    }
  }

  tick(t, dt) {
    if (this.audio) this.schedule();
    this.worldMix += (this.worldTarget - this.worldMix) * Math.min(1, dt * 2);
    this.flyCount = Math.round(this.knobs.fireflies * 6);
    const breeze = this.knobs.breeze;
    const motion = this.reduced ? 0.3 : 1;
    this.env.mist = Math.max(0, this.env.mist - dt * 0.3);
    this.env.bob = Math.max(0, this.env.bob - dt * 2.5);
    for (const p of this.plants) {
      p.glow = Math.max(0, p.glow - dt * 1.5);
      if (p.grown) p.sprite.anims.timeScale = 0.3 + breeze * 1.4 + p.glow;
      p.sprite.setScale(1, 1 + this.env.bob * 0.04 * motion);
    }
    this.fireflies.forEach((f, i) => {
      const on = i < this.flyCount;
      f.glow = Math.max(0, f.glow - dt * 0.7);
      let tx, ty;
      if (f.target && this.plants.includes(f.target)) {
        tx = f.target.x + Math.sin(t * 3 + f.phase) * 5;
        ty = GROUND - 26 + Math.cos(t * 2.3 + f.phase) * 5;
      } else {
        f.target = null;
        tx = 60 + ((Math.sin(t * 0.13 * (1 + breeze) + f.phase * 3) + 1) / 2) * 240;
        ty = 70 + ((Math.cos(t * 0.17 * (1 + breeze) + f.phase * 2) + 1) / 2) * 70;
      }
      f.vx += (tx - f.x) * dt * 1.2 * motion;
      f.vy += (ty - f.y) * dt * 1.2 * motion;
      f.vx *= 0.94;
      f.vy *= 0.94;
      f.x += f.vx * dt * 3;
      f.y += f.vy * dt * 3;
      const blink = 0.55 + 0.45 * Math.sin(t * 2.2 + f.phase * 5);
      f.sprite.setPosition(Math.round(f.x), Math.round(f.y)).setVisible(on).setAlpha(Math.min(1, blink * 0.6 + f.glow));
      f.light.x = f.x;
      f.light.y = f.y;
      f.light.intensity = on ? 0.4 + blink * 0.4 + f.glow * 2.6 : 0;
    });
    const g = this.cursorG;
    g.clear();
    if (this.cursorShown) g.lineStyle(1, 0x9fe8ff, 1).strokeRect(this.cursorX - 5, GROUND - 4, 10, 6);
    this.pending = this.pending.filter((p) => !this.audio || p.until > this.audio.ctx.currentTime);
    const top = this.fireflies.slice(0, this.flyCount).sort((a, b) => b.glow - a.glow).slice(0, 3);
    const halos = [0, 1, 2].flatMap((i) => (top[i] && top[i].glow > 0.05 ? [top[i].x / this.W, 1 - top[i].y / this.H] : [0, 0]));
    this.vizKnobs = [this.worldMix, this.env.mist, ...halos];
  }
}

boot(cfg, NightGarden);
