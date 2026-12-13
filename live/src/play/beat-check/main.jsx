// Beat Check: the /play/ foundation's demo page (not a game). Tap along to an existing song's beats; every tap is
// judged against the beat times of the score on the AudioContext clock, and the player sets the input offset that
// later games use. It exercises the whole stack end to end: the headless core (judge, clock sync, fixed step), the
// R3F stage with an agent-meshes model, the shared shell, and felucca through the site's own audio.js and band.js.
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
import { BeatScene } from './BeatScene.jsx';

const SLUG = 'beat-check';
const SONG = { index: 0, name: 'Paper Festival', file: 'paper-festival.live.json' };
const SCORES = [SONG.file]; // every score the page needs, fetched before the first round
const COUNT_IN = 4; // one bar to find the beat before the first judged one
const SHORT_BEATS = 32; // "8 bars": the quick check; "whole song" judges every beat after the count-in
const HEARD_CAP = 4000; // band notes kept per round for the probe (a whole song of Paper Festival has 1058)
const TAP_KEYS = new Set(['Space', 'KeyJ', 'KeyF', 'KeyK', 'KeyD']);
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
  endAt: 0,
  songEnd: null,
  lengthMode: 'short',
  sync: createClockSync(),
  view: { lamp: null, baseGlow: 1, flashAt: null, flashGain: 0 },
  notes: { band: 0, hand: 0 },
  // The band notes felucca reported heard on the active deck this round: { part, note, time }, where time is the
  // frame the worklet played the note on divided by the sample rate. Observed audio, not the judge's targets.
  heard: [],
  contexts: 0,
  inputs: 0,
  peak: 0,
  stamps: [],
  // Diagnostics for the probe: the largest jump forward of the clock sync's offset between two steps, and the
  // longest wall-time gap between two steps of a round.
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
  // A suspended clock does not advance: report where it stopped (the envelope assumes a running clock).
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
    if (made.length) shell.hud(game.judge.result(), made.at(-1));
    if (game.judge.done && now >= game.endAt) endRound();
  },
});

// ---------------------------------------------------------------- probe (before React mounts)
const probe = installProbe({
  slug: SLUG,
  kind: 'demo',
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

// Test hooks. Everything here is for the browser checks and labelled as such: an injected input carries the
// source "test-injection" and goes through onInput, the same entry point the key and pointer handlers call.
// There is deliberately no hook that hands out the judge's target times: a check derives them from the score file
// and the band notes heard (bandNotes), so a wrong target cannot vouch for itself.
probe.test = {
  label: 'test hooks: injected inputs are labelled source "test-injection" and enter through onInput like real events; bandNotes are observed audio',
  bandNotes: () => game.heard.map((n) => ({ ...n })),
  heardNow: () => game.heardNow(),
  /** Queue inputs at exact audio times; each is handed to onInput once the heard clock reaches it. */
  inject(times, source = 'test-injection') {
    const queue = [...times].sort((a, b) => a - b);
    const timer = setInterval(() => {
      if (!queue.length || game.state === 'ended' || game.state === 'title') return clearInterval(timer);
      if (game.state !== 'playing') return; // paused: the queue waits with the song
      const now = game.heardNow();
      while (queue.length && now != null && queue[0] <= now) onInput(queue.shift(), source);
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
/** The one judge entry point: real key and pointer handlers and the test injection all call it. */
function onInput(t, source) {
  if (game.state !== 'playing' || t == null) return false;
  game.judge.press(t, source);
  game.inputs++;
  return true;
}

/** Stamp a real event at its own time (event.timeStamp), not when the handler or a step runs. */
function stampEvent(e, source) {
  const ctx = game.audio?.ctx;
  if (game.state !== 'playing' || !ctx || ctx.state !== 'running') return;
  game.heardNow(); // one more reading, here in the handler: the latest reading is never older than the event
  const t = game.sync.toAudio(e.timeStamp);
  game.stamps.push({ source, eventTs: e.timeStamp, handlerNow: performance.now(), stamp: t, via: game.sync.via, mode: game.sync.mode });
  if (game.stamps.length > 400) game.stamps.shift();
  onInput(t, source);
}

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const onControl = e.target instanceof Element && e.target.closest('button, a, input, select, textarea');
  if (e.code === 'KeyM' && !onControl) return toggleMute();
  if ((e.code === 'KeyP' || e.code === 'Escape') && (game.state === 'playing' || game.state === 'paused')) {
    e.preventDefault();
    return setPaused(game.state !== 'paused', 'player');
  }
  if (!TAP_KEYS.has(e.code) || onControl) return; // keys on a focused control belong to that control
  e.preventDefault();
  if (e.repeat) return;
  stampEvent(e, 'key');
});

// ---------------------------------------------------------------- shell
const shell = createShell(
  {
    slug: SLUG,
    title: 'Beat Check',
    eyebrow: 'Calibration · not a game',
    lede: `Tap along to ${SONG.name}. Each tap is judged against the song's own beat times on the audio clock.`,
    howTo: 'Press Space (or J, F, K, D), or tap the picture, on every beat after the one-bar count-in.',
    keys: 'Space / tap · P pause · M mute',
    stageLabel: 'A lighthouse on a rock at night; its lamp pulses on the beat.',
    options: [{ id: 'length', label: 'Length', value: 'short', items: [{ value: 'short', label: '8 bars' }, { value: 'full', label: 'Whole song' }] }],
  },
  {
    start: (opts) => start(opts),
    restart: (opts) => startRound(opts),
    pause: (p) => setPaused(p, 'player'),
    mute: () => toggleMute(),
    calibrate: () => {}, // read when the next round starts: a round keeps the offset it began with
  },
);
shell.muted(params.has('mute') || store.get('muted', false));
if (params.has('length')) game.lengthMode = params.get('length') === 'full' ? 'full' : 'short';

shell.stage.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button > 0) return;
  e.preventDefault(); // no compat mouse events after a touch, so one tap is one input
  stampEvent(e, e.pointerType === 'touch' ? 'touch' : 'pointer');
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
  // startAudio creates the AudioContext before its first await, inside this click or key handler (Safari rule).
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
      // The hand: a felucca voice for hits (part 0), a drum for misses and stray taps (part 1, not melodic).
      audio.hand.voice(0, 'fm6', 'E.PIANO', { gainDb: -4, reverb: 0.2 });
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

// Set synchronously on entry, so a second activation of Play again (a double click, Enter then a click) that runs
// before the first round has started returns instead of starting a second one.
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
  // The new deck's first note is 80 ms ahead and heard later still: every note recorded from now is this round's.
  game.heard = [];
  const last = game.lengthMode === 'full' ? score.lengthBeats : COUNT_IN + SHORT_BEATS;
  game.targets = [];
  for (let b = COUNT_IN; b < last; b++) game.targets.push({ id: b, time: band.timeOf(b) });
  game.judge = createJudge({ targets: game.targets, offset: shell.calibration / 1000 });
  // The song ends at its last frame (felucca has no hard stop: band.stop() releases what still rings).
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
  game.band.stop(); // every note the band started is released
  const r = game.judge.result();
  const hits = r.judgements.filter((j) => j.input != null);
  const meanOffsetMs = hits.length ? (hits.reduce((s, j) => s + j.dt, 0) / hits.length) * 1000 : null;
  game.rounds.push({ round: game.round, score: r.score, maxScore: r.maxScore, counts: r.counts, strays: r.strays, accuracy: r.accuracy, offset: r.offset });
  game.state = 'ended';
  session.paused = true;
  shell.ended({ ...r, meanOffsetMs });
}

function feedback(j) {
  const { audio, band } = game;
  if (j.kind === 'perfect' || j.kind === 'good') {
    // The hit sounds a chord tone of the harmony at that beat.
    const tones = band.tonesAt(j.id);
    const note = band.degree((j.id % 4) + 2, 60, tones);
    audio.hand.note(0, note, j.kind === 'perfect' ? 100 : 76, 0.35);
    game.view.flashAt = j.time;
    game.view.flashGain = j.kind === 'perfect' ? 1.4 : 0.7;
  } else if (j.input != null || j.kind === 'stray') {
    audio.hand.note(1, audio.lib.DRUM.clap, 70, 0.1);
  }
}

// Pause: the game reads the audio clock, so suspending the context pauses both together.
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
  // audio.js suspends the context when the tab hides and resumes it when it shows (or on the next gesture).
  if (document.hidden && game.state === 'playing') setPaused(true, 'hidden');
}

function onContextState() {
  game.sync.reset(); // the clock relation changed while the context was not running
  game.lastOffset = null;
  const ctx = game.audio.ctx;
  if (ctx.state === 'running' && game.state === 'paused' && (game.pausedBy === 'hidden' || game.pausedBy === 'resuming') && !document.hidden) resume();
}

function toggleMute() {
  // Before the first round there is no audio yet: the choice is kept and applied when it starts.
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
    <Stage session={session} stage={probe.stage} onError={fail} camera={{ fov: 42, near: 0.1, far: 200, position: [0, 3.4, 13] }}>
      <BeatScene game={game} stage={probe.stage} />
    </Stage>,
  );
}
