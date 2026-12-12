// Boots one piece: the Phaser stage, its controls, and (after a click) the two feluccas and the band.
// window.__vignette is the probe the checks read; nothing on the page depends on it.
import Phaser from 'phaser';
import '@fontsource/gloock';
import '@fontsource/silkscreen';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import './stage.css';
import { vizard } from '../plugins.js';
import { startAudio } from './audio.js';
import { Band, loadScore } from './band.js';
import { createHud } from './hud.js';

const params = new URLSearchParams(location.search);

/** Base class for a piece. Subclasses fill in preloadArt, build, setWorld, setKnob, onBandNote, onHandNote, tick. */
export class Piece extends Phaser.Scene {
  constructor(cfg) {
    super({ key: 'piece' });
    this.cfg = cfg;
    this.audio = null;
    this.band = null;
    this.world = 0;
    this.knobs = Object.fromEntries(cfg.knobs.map((k) => [k.id, k.value]));
    this.vizKnobs = [0, 0, 0, 0, 0, 0, 0, 0];
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('still');
  }

  preload() {
    this.preloadArt?.();
  }

  create() {
    this.W = this.scale.gameSize.width;
    this.H = this.scale.gameSize.height;
    this.lights.enable();
    this.build();
    this.applyWorld(Number(params.get('world') ?? 0), true);
    this.probe.ready = true;
  }

  /** A vizard Custom GLSL layer rendered into a canvas Phaser draws as a texture, refreshed every frame. */
  addViz(glsl, { width = this.W, height = this.H, depth = 0 } = {}) {
    const { VizardSource } = this.vizardLib;
    this.viz = new VizardSource({ width, height, scene: 'Custom GLSL Shader', glsl, palette: this.cfg.palette ?? 0 });
    this.probe.glslError = this.viz.glslError;
    if (this.viz.glslError) this.probe.errors.push(`glsl: ${this.viz.glslError}`);
    this.vizTexture = this.textures.addCanvas('viz', this.viz.canvas);
    return this.add.image(0, 0, 'viz').setOrigin(0).setDisplaySize(this.W, this.H).setDepth(depth);
  }

  /** Aseprite atlas plus its normal-map atlas, as exported by agent-sprites. */
  loadSprite(key, base) {
    this.load.atlas(key, [`${base}.png`, `${base}.normal.png`], `${base}.atlas.json`);
    this.load.json(`${key}:aseprite`, `${base}.atlas.json`);
  }

  /** Count a visitor action (the checks assert that playing changes something). */
  acted() {
    this.probe.actions++;
  }

  /** Change a felucca part's effect sends without reloading its preset (knobs move while notes ring). */
  sends(live, part, { chorus = 0, delay = 0, reverb = 0 }) {
    live.send([this.audio.lib.sendCommand(-1, part, chorus, delay, reverb)]);
  }

  /** Loop an animation, showing its first frame during any start delay (not frame 0 of the whole sheet). */
  loop(sprite, key, delay = 0) {
    sprite.setFrame(this.anims.get(key).frames[0].frame.name);
    return sprite.play({ key, repeat: -1, delay });
  }

  makeAnims(key) {
    this.cache.json.add(key, this.cache.json.get(`${key}:aseprite`));
    return this.anims.createFromAseprite(key);
  }

  attach(audio, band) {
    this.audio = audio;
    this.band = band;
    // Only the deck on stage drives pictures; a deck fading out is already gone from the mix.
    band.decks.forEach((deck, i) => {
      deck.live.onNote((n) => {
        if (band.active !== i) return;
        this.probe.notes.band++;
        const role = deck.score?.parts.find((p) => p.part === n.part)?.name ?? `part${n.part}`;
        this.onBandNote?.({ ...n, role });
      });
    });
    audio.hand.onNote((n) => {
      this.probe.notes.hand++;
      this.onHandNote?.(n);
    });
    this.onAttach?.();
    for (const [id, v] of Object.entries(this.knobs)) this.setKnob(id, v);
  }

  applyWorld(i, instant = false) {
    this.world = (i + this.cfg.worlds.length) % this.cfg.worlds.length;
    this.probe.world = this.world;
    this.setWorld(this.world, instant);
  }

  applyKnob(id, v) {
    this.knobs[id] = v;
    this.setKnob(id, v);
  }

  update(time, delta) {
    this.audio?.pump();
    const t = time / 1000;
    this.tick?.(t, delta / 1000);
    if (this.viz) {
      this.viz.setParams(this.vizKnobs);
      this.viz.render(t);
      this.vizTexture.refresh();
    }
    const f = this.probe.frames;
    f.push(delta);
    if (f.length > 240) f.shift();
  }
}

export async function boot(cfg, PieceClass) {
  const probe = (window.__vignette = {
    slug: cfg.slug,
    ready: false,
    started: false,
    errors: [],
    glslError: null,
    track: -1,
    world: 0,
    section: null,
    notes: { band: 0, hand: 0 },
    actions: 0,
    frames: [],
  });
  window.addEventListener('error', (e) => probe.errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => probe.errors.push(String(e.reason?.message ?? e.reason)));

  // The pieces need WebGL (Phaser's lights and vizard's shaders); say so instead of failing silently.
  if (!document.createElement('canvas').getContext('webgl')) {
    const hud = createHud(cfg, { start() {}, track() {}, world() {}, knob() {}, mute() {} });
    hud.failed('This piece needs WebGL, which this browser has turned off or does not support.');
    document.querySelector('.begin')?.setAttribute('disabled', '');
    probe.errors.push('WebGL unavailable');
    return { probe };
  }
  const vizardLib = await vizard();
  const piece = new PieceClass(cfg);
  piece.probe = probe;
  piece.vizardLib = vizardLib;
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: 'game',
    width: cfg.width ?? 320,
    height: cfg.height ?? 180,
    pixelArt: true,
    backgroundColor: cfg.background ?? '#0b0d1a',
    audio: { noAudio: true },
    render: { maxLights: cfg.maxLights ?? 10 },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: piece,
  });
  window.__game = game;

  let audio = null;
  let band = null;
  let starting = false;
  const pickTrack = (i) => {
    if (!band) return;
    const n = (i + cfg.tracks.length) % cfg.tracks.length;
    hud.track(n);
    probe.track = n;
    band.play(n, cfg.tracks[n].file);
  };
  const hud = createHud(cfg, {
    async start() {
      if (starting || audio) return;
      starting = true;
      hud.starting();
      try {
        audio = await startAudio({ muted: params.has('mute') });
        band = new Band(audio, {
          onSection: (s) => {
            probe.section = s.name;
            hud.status(`${cfg.tracks[band.track]?.name ?? ''} · ${s.name}`);
            piece.onSection?.(s);
          },
          onTrack: (i, score) => piece.onTrack?.(i, score),
        });
        piece.attach(audio, band);
        // Fetch every song now, so a track switch never waits on the network.
        await Promise.all(cfg.tracks.map((t) => loadScore(t.file)));
        hud.started();
        hud.muted(audio.muted);
        hud.world(piece.world);
        pickTrack(Number(params.get('track') ?? 0));
        probe.started = true;
      } catch (err) {
        probe.errors.push(String(err?.message ?? err));
        audio = null;
        hud.failed(
          typeof AudioWorkletNode === 'undefined'
            ? 'This browser cannot run live audio (no AudioWorklet). Try a current Chrome, Edge, Firefox or Safari.'
            : `Sound could not start: ${err?.message ?? err}`,
        );
      } finally {
        starting = false;
      }
    },
    track: pickTrack,
    world(i) {
      piece.applyWorld(i);
      hud.world(piece.world);
    },
    knob(id, v) {
      piece.applyKnob(id, v);
    },
    resized() {
      requestAnimationFrame(() => game.scale.refresh());
    },
    mute() {
      if (!audio) return;
      audio.setMuted(!audio.muted);
      hud.muted(audio.muted);
    },
  });

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey || !audio) return;
    const k = e.key.toLowerCase();
    if (k === 't') pickTrack(probe.track + (e.shiftKey ? -1 : 1));
    else if (k === 'w') {
      piece.applyWorld(piece.world + (e.shiftKey ? -1 : 1));
      hud.world(piece.world);
    } else if (k === 'm') {
      audio.setMuted(!audio.muted);
      hud.muted(audio.muted);
    } else {
      // Keys on a focused control belong to that control.
      if (e.target instanceof Element && e.target.closest('button, a, input, select')) return;
      return piece.onKey?.(e);
    }
    e.preventDefault();
  });

  // Probe helpers for the checks.
  probe.level = () => audio?.level() ?? null;
  probe.bandLevel = () => audio?.bandLevel() ?? null;
  probe.handLevel = () => audio?.handLevel() ?? null;
  probe.deckLevel = (i) => audio?.deckLevel(i) ?? null;
  probe.frameStats = () => {
    const f = [...probe.frames].sort((a, b) => a - b);
    return f.length ? { n: f.length, p50: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1] } : null;
  };
  probe.piece = piece;
  probe.sample = (x, y, w = 8, h = 8) =>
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
  return { game, piece, probe };
}
