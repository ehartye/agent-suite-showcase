// Joints spike: proves the pieces fit before any vignette is built.
//  - VizardSource renders into a canvas that Phaser uses as a texture, refreshed every frame
//  - an agent-sprites lantern with its paired normal atlas is lit by Phaser lights
//  - a felucca note, heard on the audio clock (live.pump), makes its lantern sing, flashes its light, pulses vizard
//  - Phaser's own audio is off: felucca's AudioContext is the only one
import Phaser from 'phaser';
import { art, felucca, vizard } from './plugins.js';

const params = new URLSearchParams(location.search);
const MUTED = params.has('mute');
const SCALE = [62, 65, 67, 69, 72]; // D minor pentatonic-ish, one note per lantern
const W = 320;
const H = 180;
const state = (window.__spike = { ready: false, started: false, heard: [], flashes: 0, errors: [] });
window.addEventListener('error', (e) => state.errors.push(String(e.message)));

const { VizardSource } = await vizard();
const { startFelucca, startStepClock } = await felucca();

class Spike extends Phaser.Scene {
  preload() {
    this.load.atlas('lantern', [art('lantern/lantern.png'), art('lantern/lantern.normal.png')], art('lantern/lantern.atlas.json'));
    this.load.json('lanternJson', art('lantern/lantern.atlas.json'));
  }

  create() {
    this.viz = new VizardSource({ width: 160, height: 90, scene: 'EYESY Orbit', palette: 'Bioluminescent', flags: { trails: true } });
    this.vizTexture = this.textures.addCanvas('viz', this.viz.canvas);
    this.add.image(W / 2, H / 2, 'viz').setDisplaySize(W, H).setAlpha(0.85);

    this.cache.json.add('lantern', this.cache.json.get('lanternJson'));
    this.anims.createFromAseprite('lantern');
    this.lights.enable().setAmbientColor(0x1a1830);
    this.sweep = this.lights.addLight(0, 70, 140, 0x8fb8ff, 1.4);

    this.lanterns = SCALE.map((note, i) => {
      const x = 48 + i * 56;
      const sprite = this.add.sprite(x, 82, 'lantern').setOrigin(0.5, 0).setScale(2).setLighting(true).setInteractive({ useHandCursor: true });
      sprite.play({ key: 'idle', repeat: -1, delay: i * 90 });
      const light = this.lights.addLight(x, 112, 70, 0xffb060, 0.4);
      sprite.on('pointerdown', () => this.live?.note(0, note, 110, 0.6));
      return { sprite, light, note, glow: 0 };
    });
    state.ready = true;
  }

  async startSound() {
    this.live = await startFelucca({ muted: MUTED });
    this.live.voice(0, 'fm6', 'GLASS BELL', { reverb: 0.45, delay: 0.2 });
    this.live.voice(1, 'fm6', 'WARM PAD', { gainDb: -9, chorus: 0.4, reverb: 0.5 });
    this.live.fx({ delayMs: 410, feedback: 0.35, size: 0.75 });
    this.viz.listen(this.live.analyser);
    this.live.onNote(({ part, note, vel }) => {
      if (part !== 0) return;
      const lantern = this.lanterns.find((l) => l.note === note);
      if (!lantern) return;
      lantern.glow = 1;
      lantern.sprite.play({ key: 'sing', repeat: 2 }).chain({ key: 'idle', repeat: -1 });
      this.viz.pulse(vel / 127);
      state.heard.push({ note, at: this.live.ctx.currentTime });
      state.flashes++;
    });
    let chord = 0;
    this.clock = startStepClock(this.live, {
      bpm: 84,
      onStep: (step, t) => {
        if (step % 16 === 0) for (const n of [[50, 57, 62], [46, 53, 62], [48, 55, 60]][chord++ % 3]) this.live.note(1, n, 70, 2.6, t);
        if (step % 3 === 0 && step % 16 !== 15) this.live.note(0, SCALE[(step * 7) % 5], 90 + (step % 4) * 8, 0.5, t);
      },
    });
    state.started = true;
  }

  update(time) {
    this.live?.pump();
    this.viz.render(time / 1000);
    this.vizTexture.refresh();
    this.sweep.x = W / 2 + Math.sin(time / 1600) * (W / 2 + 20);
    for (const l of this.lanterns) {
      l.glow = Math.max(0, l.glow - 0.035);
      l.light.intensity = 0.4 + l.glow * 3.2;
      const [r, g, b] = this.viz.paletteColor(0.75 + l.glow * 0.2);
      l.light.color.set(Math.min(1, 0.6 + r / 640), Math.min(1, 0.45 + g / 640), Math.min(1, 0.3 + b / 900));
    }
    state.lightIntensities = this.lanterns.map((l) => +l.light.intensity.toFixed(2));
    state.stats = this.live?.stats ?? null;
  }
}

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  width: W,
  height: H,
  pixelArt: true,
  backgroundColor: '#07080f',
  audio: { noAudio: true },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: Spike,
});
window.__game = game;

/** Average RGB of a w x h block of the rendered frame, read after the next render. */
state.sample = (x, y, w = 6, h = 6) =>
  new Promise((resolve) =>
    game.renderer.snapshotArea(x, y, w, h, (img) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, w, h).data;
      let r = 0, gg = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      resolve([Math.round(r / n), Math.round(gg / n), Math.round(b / n)]);
    }),
  );

const button = document.getElementById('start');
button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    await game.scene.getScene('default').startSound();
    button.remove();
  } catch (err) {
    state.errors.push(String(err));
    button.textContent = 'Sound could not start: ' + (err.message || err);
    button.disabled = false;
  }
});
