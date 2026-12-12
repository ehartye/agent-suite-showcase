// Weather Engine: a valley whose weather is the score. The band's parts are the weather (pad = fog, hats = rain,
// bass = thunder, lead = lightning). The visitor is the wind: the pointer blows a felucca noise voice and rings
// chimes pitched by altitude; a tap on the sky calls down your own lightning and a chime chord.
import Phaser from 'phaser';
import { Piece, boot } from '../stage/boot.js';
import { art } from '../plugins.js';
import glsl from '../shaders/weather-sky.glsl?raw';

const cfg = {
  slug: 'weather-engine',
  title: 'Weather Engine',
  lede: 'The song is the weather. You are the wind.',
  howto: 'Move across the valley to blow (left or right, harder toward the edges). Higher up rings higher chimes. Tap the sky for lightning. Keys: arrows blow and climb, space strikes.',
  begin: 'Let the weather in',
  background: '#1a2230',
  maxLights: 8,
  check: { actions: [{ key: ' ', wait: 600 }, { drag: [0.5, 0.3, 0.95, 0.2], wait: 400 }, { click: [0.3, 0.2], wait: 600 }] },
  tracks: [
    { name: 'Squall Line', file: 'squall-line.live.json', blurb: '124 BPM, E minor: a storm front with lightning on the lead' },
    { name: 'After the Rain', file: 'after-the-rain.live.json', blurb: '84 BPM, G major: drips, a soft ground bass and a rainbow' },
  ],
  worlds: [
    { name: 'Meadow', blurb: 'Green hills, a windmill and a cottage' },
    { name: 'Mesa', blurb: 'Red rock at sunset, saguaros, a koto for chimes' },
    { name: 'Alpine', blurb: 'Snow instead of rain, pines and glass chimes' },
  ],
  knobs: [
    { id: 'wind', label: 'Wind', value: 0.3, hint: 'How hard the wind blows when you are not blowing it' },
    { id: 'rain', label: 'Rain', value: 0.35, hint: 'Rain (or snow) and its hiss' },
    { id: 'fog', label: 'Fog', value: 0.3, hint: 'Fog in the valley' },
  ],
};

const VALLEY_Y = 180 - 72;
const MID = [
  (x) => 42 + 6 * Math.sin(x / 29 + 2) + 2 * Math.sin(x / 9),
  (x) => (Math.sin(x / 23 + 2) > 0.5 ? 34 : 46) + 1.5 * Math.sin(x / 7 + 1),
  (x) => 42 + 7 * Math.sin(x / 31 + 1) + 2 * Math.sin(x / 11),
];
const TREE = ['oak', 'saguaro', 'pine'];
// The visitor's chimes (part 1) and lightning chord voice per world; part 0 is the wind, part 2 the rumble, part 3 the rain.
const CHIMES = [['phys', 'TEMPLE BELL', -9], ['phys', 'KOTO', -7], ['fm6', 'GLASS BELL', -9]];
const AMBIENT_CLEAR = [0x9aa8c0, 0xb07a6a, 0xb8c4dc];
const AMBIENT_STORM = [0x3a4252, 0x3e2e36, 0x6a7284];
// How stormy each section is (the sky follows the song's form).
const STORMINESS = { calm: 0.55, front: 0.85, storm: 1, passing: 0.6, drizzle: 0.4, clearing: 0.18, rainbow: 0, eaves: 0.32 };

class WeatherEngine extends Piece {
  preloadArt() {
    this.loadSprite('valley', art('valley/valley'));
    this.loadSprite('wprops', art('weather-props/wprops'));
  }

  build() {
    const { W, H } = this;
    this.addViz(glsl);
    const tags = this.makeAnims('valley').map((a) => a.key);
    this.makeAnims('wprops');
    this.valleyFrames = ['meadow', 'mesa', 'alpine'].map((k) => this.anims.get(k).frames.map((f) => f.frame.name));
    void tags;
    this.valley = this.add.image(0, VALLEY_Y, 'valley', this.valleyFrames[0][0]).setOrigin(0).setLighting(true).setDepth(2);
    const onHill = (x, w) => VALLEY_Y + MID[w](x) + 3;
    this.props = [];
    for (let w = 0; w < 3; w++) {
      const mill = this.loop(this.add.sprite(236, onHill(236, w), 'wprops').setOrigin(0.5, 1).setLighting(true).setDepth(3), 'windmill');
      const cottage = this.loop(this.add.sprite(78, onHill(78, w), 'wprops').setOrigin(0.5, 1).setLighting(true).setDepth(3), 'cottage_lit');
      const chimes = this.loop(this.add.sprite(93, onHill(78, w) - 34, 'wprops').setOrigin(0.5, 0).setScale(0.8).setLighting(true).setDepth(4), 'chimes');
      const trees = [30, 128, 172, 292].map((x, i) =>
        this.loop(this.add.sprite(x, onHill(x, w) + (i % 2) * 6, 'wprops').setOrigin(0.5, 1).setLighting(true).setDepth(3 + (i % 2)), TREE[w], i * 170),
      );
      for (const s of [mill, cottage, chimes, ...trees]) {
        s.world = w;
        this.props.push(s);
      }
      if (w === 0) Object.assign(this, { mills: [], chimeSprites: [] });
      this.mills.push(mill);
      this.chimeSprites.push(chimes);
    }
    this.bolt = this.add.graphics().setDepth(1);
    this.sun = this.lights.addLight(W * 0.76, H * 0.28, 360, 0xfff0d0, 1.2);
    this.flash = this.lights.addLight(W / 2, 30, 300, 0xdfe6ff, 0);
    this.windowLight = this.lights.addLight(70, VALLEY_Y + 36, 40, 0xffc870, 1.2);
    const dot = this.textures.createCanvas('drop', 1, 2);
    dot.context.fillStyle = '#cfe0ff';
    dot.context.fillRect(0, 0, 1, 2);
    dot.refresh();
    this.splashes = this.add.particles(0, 0, 'drop', { lifespan: 380, speedY: { min: -40, max: -18 }, speedX: { min: -14, max: 14 }, gravityY: 160, alpha: { start: 0.9, end: 0 }, emitting: false }).setDepth(5);

    this.env = { rain: 0, fog: 0, flash: 0, rumble: 0 };
    this.storm = 0.5;
    this.stormTarget = 0.5;
    this.windPointer = null;
    this.windNow = 0;
    this.altitude = 0.5;
    this.input.on('pointermove', (p) => this.steer(p.x, p.y));
    this.input.on('pointerdown', (p) => {
      this.steer(p.x, p.y);
      if (p.y < VALLEY_Y + 30) this.strike(p.x);
    });
    this.input.on('gameout', () => (this.windPointer = null));
    this.keysHeld = this.input.keyboard.addKeys('LEFT,RIGHT,UP,DOWN');
  }

  steer(x, y) {
    this.windPointer = Phaser.Math.Clamp((x / this.W - 0.5) * 2.2, -1, 1);
    this.altitude = Phaser.Math.Clamp(1 - y / this.H, 0, 1);
  }

  setWorld(i, instant) {
    this.worldTarget = i / 2;
    if (instant || this.worldMix == null) this.worldMix = this.worldTarget;
    for (const p of this.props) p.setVisible(p.world === i);
    this.valley.setFrame(this.valleyFrames[i][0]);
    if (this.audio) this.applyVoices();
  }

  onAttach() {
    this.viz.listen(this.audio.meter);
    this.applyVoices();
  }

  applyVoices() {
    const { hand } = this.audio;
    hand.noteOff(0, 60);
    hand.noteOff(3, 64);
    hand.voice(0, 'noise', 'WIND', { gainDb: -30, reverb: 0.3 });
    const [engine, preset, gain] = CHIMES[this.world];
    hand.voice(1, engine, preset, { gainDb: gain, reverb: 0.55, delay: 0.25 });
    hand.voice(2, 'analog', 'SUB BASS', { gainDb: -8, reverb: 0.2 });
    hand.voice(3, 'noise', 'RAIN', { gainDb: -40 });
    hand.fx({ delayMs: 420, feedback: 0.35, size: 0.8, damp: 0.5 });
    this.setKnob('rain', this.knobs.rain);
    this.lastWind = null;
    const t = this.audio.ctx.currentTime + 0.05;
    hand.noteOn(0, 60, 100, t);
    hand.noteOn(3, 64, 90, t);
  }

  setKnob(id, v) {
    if (id === 'rain' && this.audio) this.audio.hand.mix(3, -46 + v * 30, 0);
  }

  onKey(e) {
    if (e.key === ' ') this.strike(this.W * (0.25 + Math.random() * 0.5));
    else return;
    e.preventDefault();
  }

  /** The visitor's lightning: a chime chord from the band's harmony, register by altitude, and a low rumble. */
  strike(x) {
    if (!this.audio) return;
    this.acted();
    const t = this.audio.ctx.currentTime + 0.01;
    const floor = 60 + Math.round(this.altitude * 18);
    for (let k = 0; k < 3; k++) this.audio.hand.note(1, this.band.degree(k, floor), 96 - k * 10, 2.2, t + k * 0.045);
    this.audio.hand.note(2, this.band.degree(0, 28), 110, 1.6, t + 0.12);
    this.drawBolt(x, true);
  }

  drawBolt(x, mine) {
    const g = this.bolt;
    g.clear();
    let px = x, py = 18;
    const ground = VALLEY_Y + MID[this.world](Math.max(0, Math.min(this.W - 1, x))) + 2;
    const pts = [[px, py]];
    const forks = [];
    while (py < ground) {
      px += Phaser.Math.Between(-5, 5);
      py = Math.min(ground, py + Phaser.Math.Between(5, 10));
      pts.push([px, py]);
      if (Math.random() < 0.2) forks.push([px, py, px + Phaser.Math.Between(-14, 14), py + Phaser.Math.Between(6, 12)]);
    }
    const stroke = (width, color, alpha) => {
      g.lineStyle(width, color, alpha);
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
      for (const [x0, y0, x1, y1] of forks) {
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
      }
      g.strokePath();
    };
    stroke(4, mine ? 0xffd870 : 0x9fb8ff, 0.35);
    stroke(2, mine ? 0xfff8e0 : 0xf4f8ff, 1);
    g.setAlpha(1);
    this.boltAge = 0;
    this.env.flash = 1;
    this.flashX = x / this.W;
    this.flash.x = x;
    if (!this.reduced) this.viz.stinger('Flash', 0.08);
  }

  onSection({ name }) {
    this.stormTarget = STORMINESS[name] ?? 0.5;
  }

  onTrack(i) {
    this.stormTarget = i === 0 ? 0.6 : 0.3;
  }

  onBandNote({ role, note, vel }) {
    const v = vel / 127;
    if (role === 'rain') {
      if (note === 42 || note === 46) this.env.rain = Math.min(1, this.env.rain + 0.12 * v);
      if (note === 36) this.env.rumble = Math.min(1, this.env.rumble + 0.3 * v);
      if (!this.reduced && this.world !== 2) this.splashes.emitParticleAt(Phaser.Math.Between(8, this.W - 8), VALLEY_Y + 60 + Phaser.Math.Between(0, 10), 2);
    } else if (role === 'fog') {
      this.env.fog = Math.min(1, this.env.fog + 0.25 * v);
    } else if (role === 'thunder') {
      this.env.rumble = Math.min(1, this.env.rumble + 0.5 * v);
      if (!this.reduced && this.storm > 0.7) this.cameras.main.shake(120, 0.004 * v);
    } else if (role === 'bolt') {
      if (this.storm > 0.5) this.drawBolt(((note * 41) % (this.W - 60)) + 30, false);
      else this.glint(((note * 41) % (this.W - 60)) + 30);
    }
  }

  /** In clear weather the lead is a sun glint on the hills, not lightning. */
  glint(x) {
    this.env.flash = Math.max(this.env.flash, 0.35);
    this.flashX = x / this.W;
    this.flash.x = x;
  }

  onHandNote(n) {
    if (n.part === 1) {
      const c = this.chimeSprites[this.world];
      c.anims.timeScale = 3;
      this.viz.pulse(0.5);
    }
  }

  tick(t, dt) {
    const k = this.keysHeld;
    if (k.LEFT.isDown || k.RIGHT.isDown) this.windPointer = Phaser.Math.Clamp((this.windPointer ?? 0) + (k.RIGHT.isDown ? 1 : -1) * dt * 1.5, -1, 1);
    if (k.UP.isDown || k.DOWN.isDown) this.altitude = Phaser.Math.Clamp(this.altitude + (k.UP.isDown ? 1 : -1) * dt, 0, 1);
    const base = this.knobs.wind;
    const target = this.windPointer ?? base * Math.sin(t * 0.13);
    this.windNow += (target - this.windNow) * Math.min(1, dt * 1.8);
    const strength = Math.max(Math.abs(this.windNow), base * 0.6);
    this.worldMix += (this.worldTarget - this.worldMix) * Math.min(1, dt * 2);
    this.storm += (this.stormTarget - this.storm) * Math.min(1, dt * 0.5);

    // The wind is a held felucca noise voice: louder and brighter as it blows harder.
    if (this.audio && (this.lastWind == null || Math.abs(this.lastWind - strength) > 0.02)) {
      this.lastWind = strength;
      this.audio.hand.mix(0, -34 + strength * 24, Phaser.Math.Clamp(this.windNow, -0.8, 0.8));
      this.audio.hand.param(0, 'FREQ', 40 + strength * 70);
    }
    // Chimes ring when the wind gusts.
    if (this.audio && Math.random() < strength * strength * dt * 4) {
      const floor = 64 + Math.round(this.altitude * 22);
      this.audio.hand.note(1, this.band.degree(Phaser.Math.Between(0, 3), floor), 60 + strength * 50, 1.6);
    }
    for (const m of this.mills) m.anims.timeScale = 0.15 + strength * 2.4;
    for (const c of this.chimeSprites) c.anims.timeScale = Math.max(0.2 + strength, c.anims.timeScale - dt * 4);

    for (const key of Object.keys(this.env)) this.env[key] = Math.max(0, this.env[key] - dt * (key === 'flash' ? 3.2 : key === 'rumble' ? 1.2 : 0.35));
    this.boltAge = (this.boltAge ?? 9) + dt;
    this.bolt.setAlpha(this.boltAge < 0.18 ? 1 : 0);
    this.flash.intensity = this.env.flash * 7;
    const amb = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(AMBIENT_CLEAR[this.world]),
      Phaser.Display.Color.ValueToColor(AMBIENT_STORM[this.world]),
      100,
      this.storm * 100,
    );
    this.lights.setAmbientColor(Phaser.Display.Color.GetColor(amb.r, amb.g, amb.b));
    this.sun.intensity = 1.4 * (1 - this.storm);
    this.vizKnobs = [
      this.worldMix,
      Phaser.Math.Clamp(0.5 + this.windNow * 0.5, 0, 1),
      Phaser.Math.Clamp(this.knobs.rain * 0.6 + this.env.rain * 0.6 * (0.3 + this.storm), 0, 1),
      Phaser.Math.Clamp(this.knobs.fog * 0.7 + this.env.fog * 0.4, 0, 1),
      this.env.flash,
      this.flashX ?? 0.5,
      this.storm,
      this.env.rumble,
    ];
  }
}

boot(cfg, WeatherEngine);
