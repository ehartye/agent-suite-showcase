// Marble Chime Run: rhythm puzzle on a 4-column pegboard.
import '@fontsource/gloock';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '../shell/play.css';
import React from 'react';
import { version as reactDomVersion } from 'react-dom';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { startAudio } from '../../stage/audio.js';
import { Band, loadScore } from '../../stage/band.js';
import { createJudge } from '../core/rhythm.mjs';
import { createClockSync, readHeard } from '../core/clock.mjs';
import { createSession } from '../core/loop.mjs';
import { createShell, store } from '../shell/shell.js';
import { installProbe } from '../shell/probe.js';
import { Stage } from '../stage/Stage.jsx';
import { MarbleScene } from './MarbleScene.jsx';
import { SONG, chartFromScore, acceptInput, countUnlockedBars } from './core.mjs';

const SLUG = 'marble-chime-run';
const SCORES = [SONG.file];
const HEARD_CAP = 4000;
const params = new URLSearchParams(location.search);

const KEY_TO_ACTION = Object.freeze({
  Digit1: { col: 0, slant: -1 },
  Digit2: { col: 1, slant: -1 },
  Digit3: { col: 2, slant: -1 },
  Digit4: { col: 3, slant: -1 },
  KeyD: { col: 0, slant: 1 },
  KeyF: { col: 1, slant: 1 },
  KeyJ: { col: 2, slant: 1 },
  KeyK: { col: 3, slant: 1 },
});

const game = {
  state: 'title',
  pausedBy: null,
  audio: null,
  band: null,
  judge: null,
  round: 0,
  rounds: [],
  targets: [],
  endAt: 0,
  songEnd: null,
  lengthMode: 'short',
  sync: createClockSync(),
  stats: { barsUnlocked: 0, activeSlant: -1 },
  view: {
    colSlant: [-1, -1, -1, -1],
    colFlashAt: [null, null, null, null],
    colFlashGain: [0, 0, 0, 0],
  },
  notes: { band: 0, hand: 0 },
  heard: [],
  contexts: 0,
  inputs: 0,
  peak: 0,
  stamps: [],
  clockStats: { maxJumpMs: 0, maxStepGapMs: 0 },
  lastStep: null,
  lastOffset: null,
  heardNow: () => null,
};

game.heardNow = () => {
  const ctx = game.audio?.ctx;
  if (!ctx) return null;
  const perf = performance.now();
  const r = readHeard(ctx, perf);
  if (ctx.state !== 'running') return r.audio;
  game.sync.add(r.perf, r.audio, r.via, r.latency);
  return game.sync.toAudio(perf);
};

const session = createSession({
  step: 1 / 60,
  onStep() {
    if (game.state !== 'playing') return;
    const now = game.heardNow();
    if (now == null) return;
    const wall = performance.now();
    if (game.lastStep != null) game.clockStats.maxStepGapMs = Math.max(game.clockStats.maxStepGapMs, wall - game.lastStep);
    game.lastStep = wall;
    const off = game.sync.offset;
    if (game.lastOffset != null && Number.isFinite(off)) game.clockStats.maxJumpMs = Math.max(game.clockStats.maxJumpMs, (off - game.lastOffset) * 1000);
    game.lastOffset = Number.isFinite(off) ? off : null;
    const made = game.judge.step(now, wall / 1000);
    for (const m of made) feedback(m);
    if (made.length) {
      const r = game.judge.result();
      game.stats.barsUnlocked = countUnlockedBars(game.targets, r.judgements);
      shell.hud(r, made.at(-1));
    }
    if (game.judge.done && now >= game.endAt) endRound();
  },
});

const probe = installProbe({
  slug: SLUG,
  kind: 'game',
  versions: { ...__PLAY_VERSIONS__, threeRevision: THREE.REVISION, reactRuntime: React.version, reactDomRuntime: reactDomVersion },
  read: () => {
    const a = game.audio;
    return {
      state: game.state,
      pausedBy: game.pausedBy,
      song: SONG.name,
      scoreFile: SONG.file,
      lengthMode: game.lengthMode,
      round: game.round,
      result: game.judge?.result() ?? null,
      rounds: game.rounds,
      hud: shell.hudText(),
      resultText: shell.resultText(),
      calibrationMs: shell.calibration,
      best: store.get(`${SLUG}:best`, null),
      inputs: game.inputs,
      stats: { ...game.stats },
      clock: { via: game.sync.via, mode: game.sync.mode, readings: game.sync.size, ...game.sync.counts, ...game.clockStats },
      audio: a
        ? {
            state: a.ctx.state,
            muted: a.muted,
            contexts: game.contexts,
            players: game.band.decks.filter((d) => d.player).length,
            activeDeck: game.band.active,
            notes: { ...game.notes },
            sampleRate: a.ctx.sampleRate,
            baseLatency: a.ctx.baseLatency ?? null,
            outputLatency: a.ctx.outputLatency ?? null,
          }
        : null,
    };
  },
});

game.markAssembled = () => probe.markAssembled();

probe.test = {
  label: 'test hooks: injected inputs are labelled source "test-injection" and enter through onInput like real events; bandNotes are observed audio',
  bandNotes: () => game.heard.map((n) => ({ ...n })),
  heardNow: () => game.heardNow(),
  inject(entries, source = 'test-injection') {
    const queue = entries
      .map((e) => (typeof e === 'number' ? { time: e, payload: null } : { time: e.time, payload: e.payload ?? null }))
      .sort((a, b) => a.time - b.time);
    const timer = setInterval(() => {
      if (!queue.length || game.state === 'ended' || game.state === 'title') return clearInterval(timer);
      if (game.state !== 'playing') return;
      const now = game.heardNow();
      while (queue.length && now != null && queue[0].time <= now) {
        const item = queue.shift();
        onInput(item.time, source, item.payload);
      }
    }, 4);
    return queue.length;
  },
  level: () => game.audio?.level() ?? null,
  bandLevel: () => game.audio?.bandLevel() ?? null,
  handLevel: () => game.audio?.handLevel() ?? null,
  peak: () => game.peak,
  resetPeak: () => { game.peak = 0; },
  stamps: () => game.stamps.slice(),
  endNow: () => endRound(),
};

function onInput(t, source, payload = null) {
  if (game.state !== 'playing' || t == null) return false;
  if (payload && typeof payload.col === 'number' && (payload.slant === -1 || payload.slant === 1)) {
    game.stats.activeSlant = payload.slant;
    if (payload.col >= 0 && payload.col < 4) game.view.colSlant[payload.col] = payload.slant;
  }
  game.judge.press(t, source, payload);
  game.inputs++;
  return true;
}

function stampEvent(e, source, payload) {
  const ctx = game.audio?.ctx;
  if (game.state !== 'playing' || !ctx || ctx.state !== 'running') return;
  game.heardNow();
  const t = game.sync.toAudio(e.timeStamp);
  game.stamps.push({ source, eventTs: e.timeStamp, handlerNow: performance.now(), stamp: t, via: game.sync.via, mode: game.sync.mode });
  if (game.stamps.length > 400) game.stamps.shift();
  onInput(t, source, payload);
}

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const onControl = e.target instanceof Element && e.target.closest('button, a, input, select, textarea');
  if (e.code === 'KeyM' && !onControl) return toggleMute();
  if ((e.code === 'KeyP' || e.code === 'Escape') && (game.state === 'playing' || game.state === 'paused')) {
    e.preventDefault();
    return setPaused(game.state !== 'paused', 'player');
  }
  if (onControl) return;
  if (e.code === 'KeyQ' || e.code === 'KeyE') {
    e.preventDefault();
    if (e.repeat) return;
    game.stats.activeSlant = -game.stats.activeSlant;
    return;
  }
  const action = KEY_TO_ACTION[e.code];
  if (!action) return;
  e.preventDefault();
  if (e.repeat) return;
  stampEvent(e, 'key', { ...action });
});

const shell = createShell(
  {
    slug: SLUG,
    title: 'Marble Chime Run',
    eyebrow: 'Rhythm puzzle · 4-column pegboard',
    lede: `Turn chime blocks on the pegboard so falling marbles strike in time with ${SONG.name}.`,
    howTo: 'Press 1–4 for / slant or D, F, J, K for \\ slant on columns 1–4 (Q/E flips slant), or tap a column top (/) / bottom (\\).',
    keys: '1–4 (/) · D F J K (\\) · Q/E flip · tap · P pause · M mute',
    stageLabel: 'A hardwood and brass pegboard with four marble hoppers, rotatable chime blocks, and falling glass marbles.',
    options: [{ id: 'length', label: 'Length', value: 'short', items: [{ value: 'short', label: '8 bars' }, { value: 'full', label: 'Whole song' }] }],
  },
  {
    start: (opts) => start(opts),
    restart: (opts) => startRound(opts),
    pause: (p) => setPaused(p, 'player'),
    mute: () => toggleMute(),
    calibrate: () => {},
  },
);
shell.muted(params.has('mute') || store.get('muted', false));
if (params.has('length')) game.lengthMode = params.get('length') === 'full' ? 'full' : 'short';

shell.stage.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button > 0) return;
  e.preventDefault();
  const rect = shell.stage.getBoundingClientRect();
  const nx = Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / Math.max(1, rect.width)));
  const ny = Math.max(0, Math.min(0.9999, (e.clientY - rect.top) / Math.max(1, rect.height)));
  const col = Math.floor(nx * 4);
  const slant = ny < 0.5 ? -1 : 1;
  stampEvent(e, e.pointerType === 'touch' ? 'touch' : 'pointer', { col, slant });
});

function fail(msg) {
  probe.errors.push(msg);
  shell.failed(msg);
}

function start(opts) {
  if (game.audio) return startRound(opts);
  if (game.state === 'starting') return;
  shell.setState('starting');
  game.state = 'starting';
  const starting = startAudio({ muted: params.has('mute') || store.get('muted', false) });
  game.contexts++;
  starting
    .then(async (audio) => {
      game.audio = audio;
      const band = (game.band = new Band(audio));
      band.decks.forEach((deck, i) =>
        deck.live.onNote(({ part, note, time }) => {
          if (band.active !== i) return;
          game.notes.band++;
          if (game.heard.length < HEARD_CAP) game.heard.push({ part, note, time });
        }),
      );
      audio.hand.onNote(() => game.notes.hand++);
      // Bright chord-locked chime on hit; non-melodic 808 wood/clack on miss/stray.
      audio.hand.voice(0, 'fm6', 'E.PIANO', { gainDb: -4, reverb: 0.25 });
      audio.hand.voice(1, 'drum', 'ANALOG 808', { gainDb: -8 });
      audio.ctx.addEventListener('statechange', onContextState);
      document.addEventListener('visibilitychange', onVisibility);
      setInterval(() => { const l = audio.level(); if (l.peak > game.peak) game.peak = l.peak; }, 20);
      await Promise.all(SCORES.map(loadScore));
      shell.muted(audio.muted);
      await startRound(opts);
    })
    .catch((err) => {
      game.state = 'failed';
      fail(typeof AudioWorkletNode === 'undefined' ? 'This browser cannot run live audio (no AudioWorklet).' : `Sound could not start: ${err?.message ?? err}`);
    });
}

let roundStarting = false;

async function startRound(opts = {}) {
  const { band } = game;
  if (!band || roundStarting || game.state === 'playing' || game.state === 'paused') return;
  roundStarting = true;
  try {
    await beginRound(opts);
  } finally {
    roundStarting = false;
  }
}

async function beginRound(opts) {
  const { band } = game;
  game.lengthMode = params.has('length') ? game.lengthMode : opts.length === 'full' ? 'full' : 'short';
  const score = await loadScore(SONG.file);
  await band.play(SONG.index, SONG.file, { loop: false });
  game.heard = [];
  const chart = chartFromScore(score, game.lengthMode);
  game.targets = chart.map((t) => ({ ...t, time: band.timeOf(t.beat) }));
  game.judge = createJudge({ targets: game.targets, offset: shell.calibration / 1000, accept: acceptInput });
  game.songEnd = band.startSec + score.bodyFrames / score.sampleRate;
  game.endAt = game.lengthMode === 'full' ? Math.max(game.songEnd, game.judge.settlesAt) : game.judge.settlesAt;
  game.round++;
  game.stats.barsUnlocked = 0;
  game.stats.activeSlant = -1;
  game.view.colSlant = [-1, -1, -1, -1];
  game.view.colFlashAt = [null, null, null, null];
  game.view.colFlashGain = [0, 0, 0, 0];
  game.clockStats = { maxJumpMs: 0, maxStepGapMs: 0 };
  game.lastStep = null;
  game.lastOffset = null;
  game.state = 'playing';
  game.pausedBy = null;
  session.paused = false;
  shell.hud(game.judge.result(), null);
  shell.setState('playing');
  shell.stage.focus({ preventScroll: true });
}

function endRound() {
  if (game.state !== 'playing' && game.state !== 'paused') return;
  game.band.stop();
  const r = game.judge.result();
  game.stats.barsUnlocked = countUnlockedBars(game.targets, r.judgements);
  const hits = r.judgements.filter((j) => j.input != null);
  const meanOffsetMs = hits.length ? (hits.reduce((s, j) => s + j.dt, 0) / hits.length) * 1000 : null;
  game.rounds.push({ round: game.round, score: r.score, maxScore: r.maxScore, counts: r.counts, strays: r.strays, accuracy: r.accuracy, offset: r.offset, barsUnlocked: game.stats.barsUnlocked });
  const prevBest = store.get(`${SLUG}:best`, null);
  if (!prevBest || r.score > prevBest.score) {
    store.set(`${SLUG}:best`, { score: r.score, accuracy: r.accuracy, barsUnlocked: game.stats.barsUnlocked });
  }
  game.state = 'ended';
  session.paused = true;
  shell.ended({ ...r, meanOffsetMs });
}

function feedback(j) {
  const { audio, band } = game;
  if (j.kind === 'perfect' || j.kind === 'good') {
    const col = j.meta?.col ?? 0;
    const tones = band.tonesAt(j.id);
    const note = band.degree(col + 2, 60, tones);
    audio.hand.note(0, note, j.kind === 'perfect' ? 104 : 78, 0.38);
    game.view.colFlashAt[col] = j.time;
    game.view.colFlashGain[col] = j.kind === 'perfect' ? 1.4 : 0.75;
  } else if (j.input != null || j.kind === 'stray') {
    audio.hand.note(1, audio.lib.DRUM.rim ?? audio.lib.DRUM.clap, 72, 0.1);
  }
}

function setPaused(p, by) {
  if (!game.audio) return;
  if (p && game.state === 'playing') {
    game.state = 'paused';
    game.pausedBy = by;
    session.paused = true;
    shell.setState('paused');
    if (by === 'player') game.audio.pause(true);
  } else if (!p && game.state === 'paused') {
    if (game.pausedBy === 'player') game.audio.pause(false);
    else game.audio.ctx.resume();
    game.pausedBy = 'resuming';
    if (game.audio.ctx.state === 'running' && !document.hidden) resume();
  }
}

function resume() {
  game.sync.reset();
  game.lastStep = null;
  game.lastOffset = null;
  game.state = 'playing';
  game.pausedBy = null;
  session.paused = false;
  shell.setState('playing');
  shell.stage.focus({ preventScroll: true });
}

function onVisibility() {
  if (document.hidden && game.state === 'playing') setPaused(true, 'hidden');
}

function onContextState() {
  game.sync.reset();
  game.lastOffset = null;
  const ctx = game.audio.ctx;
  if (ctx.state === 'running' && game.state === 'paused' && (game.pausedBy === 'hidden' || game.pausedBy === 'resuming') && !document.hidden) resume();
}

function toggleMute() {
  const m = game.audio ? !game.audio.muted : !store.get('muted', false);
  game.audio?.setMuted(m);
  store.set('muted', m);
  shell.muted(m);
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
reduced.addEventListener('change', () => { probe.stage.reducedMotion = reduced.matches; });
shell.stage.tabIndex = -1;

if (!document.createElement('canvas').getContext('webgl2')) {
  fail('This page needs WebGL 2, which this browser has turned off or does not support.');
} else {
  createRoot(shell.stage).render(
    <Stage session={session} stage={probe.stage} onError={fail} camera={{ fov: 44, near: 0.1, far: 120, position: [0, 2.85, 7.4] }}>
      <MarbleScene game={game} stage={probe.stage} />
    </Stage>,
  );
}
