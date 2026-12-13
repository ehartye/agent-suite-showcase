// Bell Foundry: rhythm memory call-and-response game (/play/bell-foundry/).
// Watch and hear the rigged automaton strike a bell phrase during each call bar, then answer the exact sequence
// back on the response bar.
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
import { FoundryScene } from './FoundryScene.jsx';
import {
  SONG,
  chartFromScore,
  callEventsFromScore,
  acceptInput,
  bellFromKey,
  bellFromPointerNorm,
} from './core.mjs';

const SLUG = 'bell-foundry';
const SCORES = [SONG.file];
const HEARD_CAP = 4000;
const params = new URLSearchParams(location.search);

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
  calls: [],
  nextCallIdx: 0,
  endAt: 0,
  songEnd: null,
  lengthMode: 'short',
  sync: createClockSync(),
  view: {
    mixer: null,
    actions: null,
    bone: null,
    bells: null,
    clappers: null,
    halos: null,
    haloBase: null,
    bellHits: [null, null, null, null],
    triggerStrike: () => {},
  },
  rig: {
    model: 'bell-foundry-automaton',
    clips: [],
    activeClip: null,
    bone: 'forearm_r',
    bonePos: [0, 0, 0],
    boneQuat: [0, 0, 0, 1],
  },
  stats: {
    phrasesAnswered: 0,
    currentPhraseLen: 2,
  },
  phraseHits: new Map(),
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

/** A fresh reading of the audio clock (heard time), then the heard time of now. */
game.heardNow = () => {
  const ctx = game.audio?.ctx;
  if (!ctx) return null;
  const perf = performance.now();
  const r = readHeard(ctx, perf);
  if (ctx.state !== 'running') return r.audio;
  game.sync.add(r.perf, r.audio, r.via, r.latency);
  return game.sync.toAudio(perf);
};

function ringBellVisual(bell, at, gain = 1) {
  if (bell >= 0 && bell < 4) {
    game.view.bellHits[bell] = { at, gain };
  }
}

function playBellVoice(beat, bell, velocity, duration = 0.45) {
  const { audio, band } = game;
  if (!audio || !band) return;
  const tones = band.tonesAt(beat);
  const note = band.degree(bell + 1, 60, tones);
  audio.hand.note(0, note, velocity, duration);
}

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

    // Trigger automaton call strikes as the song reaches them
    while (game.nextCallIdx < game.calls.length && game.calls[game.nextCallIdx].time <= now) {
      const ev = game.calls[game.nextCallIdx++];
      game.stats.currentPhraseLen = ev.phraseLen;
      game.view.triggerStrike(ev.bell);
      ringBellVisual(ev.bell, ev.time, 1.1);
      playBellVoice(ev.beat, ev.bell, 66, 0.38);
    }

    const made = game.judge.step(now, wall / 1000);
    for (const m of made) feedback(m);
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
      hud: shell.hudText(),
      resultText: shell.resultText(),
      calibrationMs: shell.calibration,
      best: store.get(`${SLUG}:best`, null),
      inputs: game.inputs,
      rig: {
        model: game.rig.model,
        clips: [...game.rig.clips],
        activeClip: game.rig.activeClip,
        bone: game.rig.bone,
        bonePos: [...game.rig.bonePos],
        boneQuat: [...game.rig.boneQuat],
      },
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
  /** Queue inputs at exact audio times; each entry is a number or { time, payload }. */
  inject(entries, source = 'test-injection') {
    const queue = [...entries]
      .map((e) => (typeof e === 'number' ? { time: e, payload: { bell: 0 } } : { time: e.time, payload: e.payload ?? null }))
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

// ---------------------------------------------------------------- input
function onInput(t, source, payload = null) {
  if (game.state !== 'playing' || t == null) return false;
  game.judge.press(t, source, payload);
  game.inputs++;
  const bell = payload?.bell;
  if (typeof bell === 'number' && bell >= 0 && bell < 4) {
    game.view.triggerStrike(bell);
    ringBellVisual(bell, t, 0.9);
  }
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
  const bell = bellFromKey(e.code);
  if (bell == null || onControl) return;
  e.preventDefault();
  if (e.repeat) return;
  stampEvent(e, 'key', { bell });
});

// ---------------------------------------------------------------- shell
const shell = createShell(
  {
    slug: SLUG,
    title: 'Bell Foundry',
    eyebrow: 'Rhythm memory · call and response',
    lede: `Watch the clockwork automaton strike a bell phrase in ${SONG.name}, then ring the exact sequence back on the beat.`,
    howTo: 'Press 1–4 (or D, F, J, K), or tap across the 4 bells on screen, to answer each call phrase.',
    keys: '1–4 / D F J K / tap · P pause · M mute',
    stageLabel: 'A brass automaton behind a four-bell foundry rack; it strikes call phrases for you to echo back.',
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
  const nx = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
  const bell = bellFromPointerNorm(nx);
  stampEvent(e, e.pointerType === 'touch' ? 'touch' : 'pointer', { bell });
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
      // Bell-like FM6 tubular voice for hits & calls (part 0); non-melodic 808 clank for misses/strays (part 1).
      audio.hand.voice(0, 'fm6', 'TUBULAR', { gainDb: -4, reverb: 0.25 });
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

  const callChart = callEventsFromScore(score, game.lengthMode);
  const respChart = chartFromScore(score, game.lengthMode);
  game.calls = callChart.map((c) => ({ ...c, time: band.timeOf(c.beat) }));
  game.nextCallIdx = 0;
  game.targets = respChart.map((t) => ({ id: t.id, time: band.timeOf(t.beat), meta: t.meta }));

  game.judge = createJudge({
    targets: game.targets,
    offset: shell.calibration / 1000,
    accept: acceptInput,
  });

  game.songEnd = band.startSec + score.bodyFrames / score.sampleRate;
  game.endAt = game.lengthMode === 'full' ? Math.max(game.songEnd, game.judge.settlesAt) : game.judge.settlesAt;
  game.round++;
  game.stats = { phrasesAnswered: 0, currentPhraseLen: respChart[0]?.phraseLen ?? 2 };
  game.phraseHits = new Map();
  game.clockStats = { maxJumpMs: 0, maxStepGapMs: 0 };
  game.lastStep = null;
  game.lastOffset = null;
  game.view.bellHits = [null, null, null, null];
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
  game.rounds.push({ round: game.round, score: r.score, maxScore: r.maxScore, counts: r.counts, strays: r.strays, accuracy: r.accuracy, offset: r.offset });
  game.state = 'ended';
  session.paused = true;
  shell.ended({ ...r, meanOffsetMs });
}

function feedback(j) {
  const { audio } = game;
  if (j.kind === 'perfect' || j.kind === 'good') {
    const bell = j.meta?.bell ?? 0;
    playBellVoice(j.id, bell, j.kind === 'perfect' ? 104 : 80, 0.45);
    ringBellVisual(bell, j.time, j.kind === 'perfect' ? 1.5 : 0.9);
    const pIdx = j.meta?.phraseIndex;
    const pLen = j.meta?.phraseLen ?? 2;
    if (pIdx != null) {
      const n = (game.phraseHits.get(pIdx) ?? 0) + 1;
      game.phraseHits.set(pIdx, n);
      if (n === pLen) game.stats.phrasesAnswered++;
    }
  } else if (j.input != null || j.kind === 'stray') {
    audio.hand.note(1, audio.lib.DRUM.clap, 72, 0.12);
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
    <Stage session={session} stage={probe.stage} onError={fail} camera={{ fov: 42, near: 0.1, far: 200, position: [0, 3.1, 9.2] }}>
      <FoundryScene game={game} stage={probe.stage} />
    </Stage>,
  );
}
