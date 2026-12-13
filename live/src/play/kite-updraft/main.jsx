// Kite Updraft: rhythm steering game on /play/kite-updraft/.
// Fly the paper kite across 4 sky corridors (lanes 0..3) to catch updraft gusts pulsing on the beat
// of Paper Updraft (116 BPM, 4/4). Catching a gust boosts altitude and plays a chord-locked wind note.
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
import {
  SONG,
  LANES,
  LANE_KEYS,
  ALT_LANE_KEYS,
  chartFromScore,
  acceptInput,
  createFlightState,
  applyJudgement,
} from './core.mjs';
import { KiteScene } from './KiteScene.jsx';

const SLUG = 'kite-updraft';
const SCORES = [SONG.file];
const HEARD_CAP = 4000;
const params = new URLSearchParams(location.search);

const KEY_TO_LANE = new Map();
LANE_KEYS.forEach((k, i) => KEY_TO_LANE.set(k, i));
ALT_LANE_KEYS.forEach((k, i) => KEY_TO_LANE.set(k, i));

// ---------------------------------------------------------------- the game, outside React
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
  flight: createFlightState(),
  sync: createClockSync(),
  view: { flashAt: null, flashGain: 0 },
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
    for (const m of made) {
      applyJudgement(game.flight, m);
      feedback(m);
    }
    if (made.length) shell.hud(game.judge.result(), made.at(-1));
    if (game.judge.done && now >= game.endAt) endRound();
  },
});

// ---------------------------------------------------------------- probe (before React mounts)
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
      stats: {
        altitude: game.flight.altitude,
        boosts: game.flight.boosts,
        activeLane: game.flight.activeLane,
      },
      hud: shell.hudText(),
      resultText: shell.resultText(),
      calibrationMs: shell.calibration,
      best: store.get(`${SLUG}:best`, null),
      inputs: game.inputs,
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
  /** Queue inputs at exact audio times (numbers or { time, payload }); each enters onInput once heard clock reaches it. */
  inject(entries, source = 'test-injection') {
    const queue = entries
      .map((e) => (typeof e === 'number' ? { time: e, payload: { lane: game.flight.activeLane } } : { time: e.time, payload: e.payload ?? null }))
      .sort((a, b) => a.time - b.time);
    const timer = setInterval(() => {
      if (!queue.length || game.state === 'ended' || game.state === 'title') return clearInterval(timer);
      if (game.state !== 'playing') return;
      const now = game.heardNow();
      while (queue.length && now != null && queue[0].time <= now) {
        const next = queue.shift();
        onInput(next.time, source, next.payload);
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

// ---------------------------------------------------------------- input
function onInput(t, source, payload = null) {
  if (game.state !== 'playing' || t == null) return false;
  if (payload && typeof payload.lane === 'number' && payload.lane >= 0 && payload.lane < LANES) {
    game.flight.activeLane = payload.lane;
  }
  game.judge.press(t, source, payload);
  game.inputs++;
  return true;
}

function stampEvent(e, source, payload = null) {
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

  if (KEY_TO_LANE.has(e.code)) {
    e.preventDefault();
    if (e.repeat) return;
    const lane = KEY_TO_LANE.get(e.code);
    game.flight.activeLane = lane;
    stampEvent(e, 'key', { lane });
    return;
  }
  if (e.code === 'ArrowLeft') {
    e.preventDefault();
    game.flight.activeLane = Math.max(0, game.flight.activeLane - 1);
    return;
  }
  if (e.code === 'ArrowRight') {
    e.preventDefault();
    game.flight.activeLane = Math.min(LANES - 1, game.flight.activeLane + 1);
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    stampEvent(e, 'key', { lane: game.flight.activeLane });
  }
});

// ---------------------------------------------------------------- shell
const shell = createShell(
  {
    slug: SLUG,
    title: 'Kite Updraft',
    eyebrow: 'Rhythm steering · 4 sky corridors',
    lede: `Fly the paper kite across four sky corridors to catch pulsing updraft gusts on the beat of ${SONG.name}.`,
    howTo: 'Press 1–4 (or D, F, J, K), click/tap a sky corridor, or steer with Left/Right and press Space on the beat.',
    keys: '1–4 / D F J K · ←/→ + Space · click lane · P pause · M mute',
    stageLabel: 'A paper kite gliding over green valley hills and four wind-sock towers as updraft rings rise on the beat.',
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
  const normX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
  const lane = Math.min(LANES - 1, Math.max(0, Math.floor(normX * LANES)));
  game.flight.activeLane = lane;
  stampEvent(e, e.pointerType === 'touch' ? 'touch' : 'pointer', { lane });
});

function fail(msg) {
  probe.errors.push(msg);
  shell.failed(msg);
}

// ---------------------------------------------------------------- audio and the round lifecycle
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
      // Airy chord-locked wind voice on hit (part 0), non-melodic wind-snare on miss/stray (part 1).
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
  game.targets = chart.map((c) => ({ id: c.id, beat: c.beat, time: band.timeOf(c.beat), meta: c.meta }));
  game.flight = createFlightState(chart[0]?.lane ?? 1);
  game.judge = createJudge({ targets: game.targets, offset: shell.calibration / 1000, accept: acceptInput });
  game.songEnd = band.startSec + score.bodyFrames / score.sampleRate;
  game.endAt = game.lengthMode === 'full' ? Math.max(game.songEnd, game.judge.settlesAt) : game.judge.settlesAt;
  game.round++;
  game.clockStats = { maxJumpMs: 0, maxStepGapMs: 0 };
  game.lastStep = null;
  game.lastOffset = null;
  game.view.flashAt = null;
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
  const hits = r.judgements.filter((j) => j.input != null);
  const meanOffsetMs = hits.length ? (hits.reduce((s, j) => s + j.dt, 0) / hits.length) * 1000 : null;
  game.rounds.push({
    round: game.round,
    score: r.score,
    maxScore: r.maxScore,
    counts: r.counts,
    strays: r.strays,
    accuracy: r.accuracy,
    offset: r.offset,
    stats: { ...game.flight },
  });
  game.state = 'ended';
  session.paused = true;
  shell.ended({ ...r, meanOffsetMs });
}

function feedback(j) {
  const { audio, band } = game;
  if (j.kind === 'perfect' || j.kind === 'good') {
    const tones = band.tonesAt(j.id);
    const lane = j.meta?.lane ?? 0;
    const note = band.degree(lane + 2, 64, tones);
    audio.hand.note(0, note, j.kind === 'perfect' ? 100 : 76, 0.35);
    game.view.flashAt = j.time;
    game.view.flashGain = j.kind === 'perfect' ? 1.4 : 0.7;
  } else if (j.input != null || j.kind === 'stray') {
    audio.hand.note(1, audio.lib.DRUM.snare, 68, 0.1);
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

// ---------------------------------------------------------------- the stage
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
reduced.addEventListener('change', () => { probe.stage.reducedMotion = reduced.matches; });
shell.stage.tabIndex = -1;

if (!document.createElement('canvas').getContext('webgl2')) {
  fail('This page needs WebGL 2, which this browser has turned off or does not support.');
} else {
  createRoot(shell.stage).render(
    <Stage session={session} stage={probe.stage} onError={fail} camera={{ fov: 44, near: 0.1, far: 200, position: [0, 6.2, 13.8] }}>
      <KiteScene game={game} stage={probe.stage} />
    </Stage>,
  );
}
