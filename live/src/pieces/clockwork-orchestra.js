// Clockwork Orchestra: four tin automatons play the band's four felucca parts, each moving on its own notes, while
// vizard draws one oscilloscope beam per part from those exact events. The visitor pins notes on the music-box
// drum; the pins play on the second felucca, on the band's beat, always on the chord sounding then.
import Phaser from 'phaser';
import { Piece, boot } from '../stage/boot.js';
import { art } from '../plugins.js';
import glsl from '../shaders/clockwork-scope.glsl?raw';

const cfg = {
  slug: 'clockwork-orchestra',
  title: 'Clockwork Orchestra',
  lede: 'Four tin musicians play the score. The music box is yours to pin.',
  howto: 'Click the drum to set or pull a pin. Each row is a note of the chord playing, low to high. Keys: arrows move, space or enter sets a pin.',
  begin: 'Wind it up',
  background: '#120a05',
  maxLights: 8,
  check: { actions: [{ click: [0.3, 0.78], wait: 200 }, { click: [0.55, 0.85], wait: 200 }, { key: 'ArrowRight', wait: 50 }, { key: 'Enter', wait: 2600 }], settle: 1200 },
  tracks: [
    { name: 'Tin Parade', file: 'tin-parade.live.json', blurb: '116 BPM, C major: a wind-up march for drum, tuba, music box and horn' },
    { name: 'Porcelain Waltz', file: 'porcelain-waltz.live.json', blurb: '96 BPM waltz, A minor to C: music box, pizzicato and flute' },
  ],
  worlds: [
    { name: 'Brass', blurb: 'A walnut workshop and a marimba drum' },
    { name: 'Porcelain', blurb: 'A pale parlour and glass bells' },
    { name: 'Midnight', blurb: 'Indigo after hours and an 8-bit music box' },
  ],
  knobs: [
    { id: 'echo', label: 'Echo', value: 0.3, hint: 'Echo on the music box' },
    { id: 'glow', label: 'Glow', value: 0.4, hint: 'How brightly the oscilloscope beams bloom' },
    { id: 'swing', label: 'Swing', value: 0, hint: 'Swing on your pins' },
  ],
};

const ROWS = 5;
const ROLES = ['drum', 'bass', 'keys', 'horn'];
const BOX = [['phys', 'MARIMBA', -6], ['fm6', 'GLASS BELL', -8], ['lofi', 'ARP 8BIT', -12]];
const TINT = [0xffffff, 0xe4ecff, 0x9aa0ff];
const AMBIENT = [0x6a4a30, 0xb8c0d0, 0x2a2850];
const DRUM_X = 32, DRUM_Y = 116;
const GRID = { x0: DRUM_X + 22, x1: DRUM_X + 234, y0: DRUM_Y + 12, y1: DRUM_Y + 42 };

class ClockworkOrchestra extends Piece {
  preloadArt() {
    this.loadSprite('automatons', art('automatons/automatons'));
    this.loadSprite('pindrum', art('pindrum/pindrum'));
  }

  build() {
    this.addViz(glsl);
    this.makeAnims('automatons');
    this.makeAnims('pindrum');
    this.drum = this.add.sprite(DRUM_X, DRUM_Y, 'pindrum').setOrigin(0).setLighting(true).setDepth(2).play({ key: 'turn', repeat: -1 });
    this.drum.anims.pause();
    this.players = ROLES.map((role, i) => {
      const x = 52 + i * 72;
      const s = this.loop(this.add.sprite(x, 112, 'automatons').setOrigin(0.5, 1).setLighting(true).setDepth(3), `${role}_idle`, i * 120);
      const spot = this.lights.addLight(x, 72, 70, 0xfff0d0, 0.5);
      return { role, sprite: s, spot, env: 0 };
    });
    this.playheadLight = this.lights.addLight(GRID.x0, DRUM_Y + 20, 46, 0xffe0a0, 1.2);
    this.pinsLayer = this.add.graphics().setDepth(4);
    this.steps = 16;
    this.pins = new Set(['0:0', '4:2', '6:4', '8:0', '10:3', '12:2', '14:4']);
    this.cursor = { c: 0, r: 2, shown: false };
    this.scheduled = -1;
    this.pinEnv = 0;
    this.flashCol = -1;
    this.input.on('pointerdown', (p) => {
      const hit = this.cellAt(p.x, p.y);
      if (hit) this.toggle(hit.c, hit.r);
    });
  }

  cellAt(x, y) {
    if (x < GRID.x0 - 4 || x > GRID.x1 + 4 || y < GRID.y0 - 5 || y > GRID.y1 + 5) return null;
    const c = Phaser.Math.Clamp(Math.round(((x - GRID.x0) / (GRID.x1 - GRID.x0)) * (this.steps - 1)), 0, this.steps - 1);
    const r = Phaser.Math.Clamp(Math.round(((GRID.y1 - y) / (GRID.y1 - GRID.y0)) * (ROWS - 1)), 0, ROWS - 1);
    return { c, r };
  }

  cellXY(c, r) {
    return [GRID.x0 + (c / (this.steps - 1)) * (GRID.x1 - GRID.x0), GRID.y1 - (r / (ROWS - 1)) * (GRID.y1 - GRID.y0)];
  }

  toggle(c, r) {
    this.acted();
    const k = `${c}:${r}`;
    if (this.pins.has(k)) this.pins.delete(k);
    else {
      this.pins.add(k);
      // Audition the pin now so the visitor hears what it is.
      if (this.audio) this.audio.hand.note(0, this.pinNote(r, this.band.tones), 70, 0.4);
    }
  }

  pinNote(r, tones) {
    return this.band.degree(r, 60, tones);
  }

  onTrack(i, score) {
    const steps = score.meter * 4;
    if (steps !== this.steps) {
      // Keep the pattern's shape when the bar length changes (16 steps in 4/4, 12 in 3/4).
      const next = new Set();
      for (const k of this.pins) {
        const [c, r] = k.split(':').map(Number);
        next.add(`${Math.round((c / this.steps) * steps) % steps}:${r}`);
      }
      this.pins = next;
      this.steps = steps;
      this.cursor.c = Math.min(this.cursor.c, steps - 1);
    }
    this.scheduled = -1;
  }

  setWorld(i) {
    for (const p of this.players) p.sprite.setTint(TINT[i]);
    this.drum.setTint(i === 2 ? 0xb8b0ff : 0xffffff);
    this.lights.setAmbientColor(AMBIENT[i]);
    if (this.audio) this.applyVoices();
  }

  onAttach() {
    this.viz.listen(this.audio.meter);
    this.applyVoices();
  }

  applyVoices() {
    const [engine, preset, gain] = BOX[this.world];
    const echo = this.knobs.echo;
    this.audio.hand.voice(0, engine, preset, { gainDb: gain, reverb: 0.35, delay: echo * 0.6 });
    this.audio.hand.fx({ delayMs: 300 + echo * 200, feedback: 0.15 + echo * 0.45, size: 0.55, damp: 0.5 });
  }

  setKnob(id) {
    if (id !== 'echo' || !this.audio) return;
    const echo = this.knobs.echo;
    this.sends(this.audio.hand, 0, { reverb: 0.35, delay: echo * 0.6 });
    this.audio.hand.fx({ delayMs: 300 + echo * 200, feedback: 0.15 + echo * 0.45, size: 0.55, damp: 0.5 });
  }

  onKey(e) {
    const c = this.cursor;
    if (e.key === 'ArrowLeft') c.c = (c.c - 1 + this.steps) % this.steps;
    else if (e.key === 'ArrowRight') c.c = (c.c + 1) % this.steps;
    else if (e.key === 'ArrowUp') c.r = Math.min(ROWS - 1, c.r + 1);
    else if (e.key === 'ArrowDown') c.r = Math.max(0, c.r - 1);
    else if (e.key === ' ' || e.key === 'Enter') this.toggle(c.c, c.r);
    else return;
    c.shown = true;
    e.preventDefault();
  }

  onBandNote({ role, vel }) {
    const p = this.players.find((x) => x.role === role);
    if (!p) return;
    p.env = Math.max(p.env, 0.45 + 0.55 * (vel / 127));
    if (p.sprite.anims.currentAnim?.key !== `${role}_play`) p.sprite.play({ key: `${role}_play`, repeat: 0 }).chain({ key: `${role}_idle`, repeat: -1 });
  }

  onHandNote() {
    this.pinEnv = 1;
    this.viz.pulse(0.4);
  }

  /** Schedule the pins in the next ~120 ms on the band's beat (sixteenths), with optional swing. */
  schedulePins() {
    const { band, audio } = this;
    if (!band?.player || !band.score) return;
    const now = audio.ctx.currentTime;
    const horizon = band.beatAt(now + 0.12) * 4;
    let step = Math.max(this.scheduled + 1, Math.floor(band.beatAt(now) * 4) + 1);
    for (; step <= horizon; step++) {
      const col = ((step % this.steps) + this.steps) % this.steps;
      const swing = step % 2 ? this.knobs.swing * 0.33 : 0;
      const t = band.timeOf((step + swing) / 4);
      const tones = band.tonesAt(step / 4);
      for (let r = 0; r < ROWS; r++) {
        if (this.pins.has(`${col}:${r}`)) audio.hand.note(0, this.pinNote(r, tones), 92 - r * 4, 0.35, t);
      }
      this.scheduled = step;
    }
  }

  tick(t, dt) {
    if (this.audio) this.schedulePins();
    const beat = this.band?.player ? this.band.beatAt(this.audio.ctx.currentTime) : t * 2;
    const meter = this.band?.score?.meter ?? 4;
    const phase = (((beat / meter) % 1) + 1) % 1;
    const col = Math.floor(phase * this.steps);
    if (col !== this.flashCol) {
      this.flashCol = col;
      this.drum.setFrame(this.drum.anims.currentAnim.frames[col % 2].frame.name);
    }
    const [hx] = this.cellXY(phase * (this.steps - 1), 0);
    this.playheadLight.x = hx;

    const g = this.pinsLayer;
    g.clear();
    g.fillStyle(0xffe8a0, 0.18).fillRect(Math.round(hx) - 2, GRID.y0 - 6, 5, GRID.y1 - GRID.y0 + 12);
    for (let c = 0; c < this.steps; c++) {
      for (let r = 0; r < ROWS; r++) {
        const [x, y] = this.cellXY(c, r);
        const on = this.pins.has(`${c}:${r}`);
        const hot = on && c === col;
        if (on) {
          g.fillStyle(hot ? 0xfff6c8 : 0xe8c060, 1).fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
          g.fillStyle(0x5a3a10, 1).fillRect(Math.round(x) - 2, Math.round(y) + 2, 4, 1);
        } else {
          g.fillStyle(0x3a2608, 0.55).fillRect(Math.round(x), Math.round(y), 1, 1);
        }
      }
    }
    if (this.cursor.shown) {
      const [x, y] = this.cellXY(this.cursor.c, this.cursor.r);
      g.lineStyle(1, 0x9fe8ff, 1).strokeRect(Math.round(x) - 4, Math.round(y) - 4, 8, 8);
    }

    for (const p of this.players) {
      p.env = Math.max(0, p.env - dt * 2.6);
      p.spot.intensity = 0.45 + p.env * 2.6;
    }
    this.pinEnv = Math.max(0, this.pinEnv - dt * 3);
    this.vizKnobs = [...this.players.map((p) => p.env), this.world / 2, phase, this.pinEnv, this.knobs.glow];
  }
}

boot(cfg, ClockworkOrchestra);
