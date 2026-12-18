import '@fontsource/gloock';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import './instrument.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { version as reactDomRuntime } from 'react-dom';
import { REVISION } from 'three';
import { startAudio } from '../../stage/audio.js';
import { Band } from '../../stage/band.js';
import { createSession } from '../core/loop.mjs';
import { controls } from '../core/controls.mjs';
import { Stage } from '../stage/Stage.jsx';
import { el, store } from './shell.js';
import { installProbe } from './probe.js';

export function mountInstrument({ slug, song, title, accent, stageLabel, howTo, keys, Scene, create, step, camera, voice }) {
  let control = controls();
  const game = {
    model: create(), state: 'title', time: 0, beat: 0, round: 0, pausedBy: null,
    get input() { return control.input; },
    get reducedMotion() { return probe.stage.reducedMotion; },
    markAssembled: () => probe.markAssembled(),
  };
  let muted = new URLSearchParams(location.search).has('mute') || store.get('muted', false);
  let audio, band, peak = 0, inputs = 0, roundStartedAt = Infinity;
  const notes = { hand: 0, band: 0 };
  const heard = [];
  const probe = installProbe({
    slug, kind: 'game',
    versions: { ...__PLAY_VERSIONS__, threeRevision: REVISION, reactRuntime: React.version, reactDomRuntime },
    read: () => ({
      song: song.name, scoreFile: song.file, state: game.state, pausedBy: game.pausedBy,
      round: game.round, beat: game.beat, input: game.input, inputs,
      stats: game.model, rig: game.rig, hud: game.model.progress, resultText: result.textContent,
      audio: audio ? {
        state: audio.ctx.state, muted, contexts: 1, players: band.decks.filter(d => d.player).length,
        activeDeck: band.active, notes, sampleRate: audio.ctx.sampleRate,
        baseLatency: audio.ctx.baseLatency, outputLatency: audio.ctx.outputLatency,
      } : null,
    }),
  });
  probe.test = {
    label: 'Observed live performance and audio meters',
    bandNotes: () => heard.slice(), level: () => audio?.level(),
    bandLevel: () => audio?.bandLevel(), handLevel: () => audio?.handLevel(),
    peak: () => peak, resetPeak: () => { peak = 0; },
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  reduced.addEventListener('change', () => { probe.stage.reducedMotion = reduced.matches; });

  const stage = el('div', { id: 'stage', role: 'img', 'aria-label': stageLabel, tabindex: -1 });
  const button = (name, label, onclick) => el('button', { class: name, onclick }, label);
  const startButton = button('begin', 'Start', start);
  const resume = button('begin', 'Resume', () => pause(false));
  const again = button('begin restart', 'Play again', start);
  const pauseButton = button('pause', 'Pause', () => pause(true));
  const finish = button('finish', 'Finish', end);
  const mute = button('mute', '', toggleMute);
  const home = el('a', { class: 'home', href: import.meta.env.BASE_URL }, '← Gallery');
  const progress = el('output', { class: 'progress' });
  const result = el('p', { class: 'result' });
  const nav = el('nav', {}, home, progress, pauseButton, finish, mute);
  const intro = el('section', { class: 'title-panel' },
    el('small', {}, song.name), el('h1', {}, title), el('p', {}, howTo), startButton, el('span', { class: 'keys' }, keys));
  const paused = el('section', { class: 'pause-panel' },
    el('small', {}, title), el('h2', {}, 'Paused'), el('p', {}, howTo), resume, el('span', { class: 'keys' }, keys));
  const endPanel = el('section', { class: 'end-panel' },
    el('small', {}, song.name), el('h2', {}, title), result, again);
  const failure = el('section', { role: 'alert' });
  document.body.className = 'instrument';
  if (accent) document.body.style.setProperty('--accent', accent);
  document.querySelector('#play').append(stage, nav, intro, paused, endPanel, failure);

  function display(state) {
    game.state = document.body.dataset.state = state;
    intro.hidden = state !== 'title' && state !== 'starting';
    paused.hidden = state !== 'paused';
    endPanel.hidden = state !== 'ended';
    failure.hidden = state !== 'failed';
    progress.hidden = finish.hidden = pauseButton.hidden = state !== 'playing';
    startButton.disabled = state === 'starting';
    startButton.textContent = startButton.disabled ? 'Starting…' : 'Start';
    if (state === 'playing') stage.focus({ preventScroll: true });
    if (state === 'paused') resume.focus();
    if (state === 'ended') again.focus();
  }
  function fail(message) {
    band?.stop();
    probe.errors.push(message);
    failure.textContent = message;
    display('failed');
  }
  function updateProgress() {
    const { label, value, goal } = game.model.progress;
    const text = value >= goal ? label + ' · ' + value + ' ✓' : label + ' · ' + value + ' / ' + goal;
    if (text !== progress.textContent) progress.textContent = text;
  }
  function play(degree, velocity = 90, seconds = 0.35, floor = 60) {
    if (game.state !== 'playing') return;
    const pitch = band.degree(degree, floor, band.tonesAt(game.beat));
    audio.hand.note(0, pitch, velocity, seconds);
  }
  const session = createSession({
    onStep(dt) {
      if (game.state === 'title' || game.state === 'playing') game.time += dt;
      if (game.state !== 'playing') return;
      audio.pump();
      game.beat = Math.max(0, band.beatAt(audio.ctx.currentTime));
      control.advance(dt);
      step(game.model, game.input, dt, game.beat, play);
      control.consume();
      updateProgress();
    },
  });

  async function start() {
    if (!['title', 'ended'].includes(game.state)) return;
    display('starting');
    try {
      if (!audio) {
        audio = game.audio = await startAudio({ muted });
        audio.setMuted(muted);
        band = game.band = new Band(audio);
        band.decks.forEach((deck, index) => deck.live.onNote(({ part, note, time }) => {
          if (index !== band.active || time < roundStartedAt) return;
          notes.band++;
          if (heard.length < 4000) heard.push({ part, note, time });
        }));
        // Worklet reports may still be in flight when Finish flushes its
        // queue. Attribute notes by the frame that sounded, even on replay.
        audio.hand.onNote(({ time }) => {
          if (time >= roundStartedAt) notes.hand++;
        });
        audio.hand.voice(0, ...(voice ?? ['fm6', 'E.PIANO', { gainDb: -4, reverb: 0.3 }]));
        setInterval(() => { peak = Math.max(peak, audio.level().peak); }, 20);
        audio.ctx.addEventListener('statechange', resumeIfReady);
      }
      await band.play(song.index, song.file);
      if (game.state === 'failed') return band.stop();
      roundStartedAt = audio.ctx.currentTime;
      audio.handBus.gain.setTargetAtTime(1, roundStartedAt, .018);
      game.model = create();
      control = controls();
      resize();
      heard.length = notes.hand = notes.band = inputs = game.beat = 0;
      game.round++;
      session.paused = false;
      updateProgress();
      display('playing');
      if (document.hidden) pause(true, 'hidden');
    } catch (error) {
      fail('Sound could not start. ' + error.message);
    }
  }
  function end() {
    if (game.state !== 'playing') return;
    band.stop();
    // Flushing cancels queued note-offs as well as queued attacks. Release
    // active voices explicitly, and fade any remaining delay and reverb.
    audio.hand.flush();
    audio.hand.panic();
    audio.handBus.gain.setTargetAtTime(0, audio.ctx.currentTime, .035);
    session.paused = true;
    result.textContent = progress.textContent;
    display('ended');
  }
  function resumeIfReady() {
    if (game.state !== 'paused' || game.pausedBy === 'player' || audio.ctx.state !== 'running' || document.hidden) return;
    session.paused = false;
    game.pausedBy = null;
    display('playing');
  }
  function pause(stop, by = 'player') {
    if (stop && game.state === 'playing') {
      session.paused = true;
      control.clear();
      game.pausedBy = by;
      display('paused');
      if (by === 'player') audio.pause(true);
    } else if (!stop && game.state === 'paused') {
      game.pausedBy = 'resuming';
      audio.pause(false).then(resumeIfReady);
    }
  }
  function showMute() {
    mute.setAttribute('aria-pressed', String(muted));
    mute.textContent = muted ? 'Unmute' : 'Mute';
  }
  function toggleMute() {
    muted = !muted;
    audio?.setMuted(muted);
    store.set('muted', muted);
    showMute();
    if (game.state === 'playing') stage.focus();
  }
  document.addEventListener('visibilitychange', () => document.hidden ? pause(true, 'hidden') : resumeIfReady());
  addEventListener('blur', () => control.clear());
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM' && !e.repeat) return toggleMute();
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (!e.repeat) pause(game.state === 'playing');
      return;
    }
    if (game.state !== 'playing' || e.target.closest('button,a')) return;
    if (control.key(e.code, true)) {
      e.preventDefault();
      if (!e.repeat) inputs++;
    }
  });
  addEventListener('keyup', e => control.key(e.code, false));
  function point(e) {
    const rect = stage.getBoundingClientRect();
    control.move((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    inputs++;
  }
  stage.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || game.state !== 'playing') return;
    stage.focus();
    stage.setPointerCapture(e.pointerId);
    point(e);
    control.pointer(true);
  });
  stage.addEventListener('pointermove', e => {
    if (e.isPrimary && game.state === 'playing') point(e);
  });
  stage.addEventListener('lostpointercapture', e => {
    if (e.isPrimary && game.input.pointer) control.pointer(false);
  });
  function resize() { game.input.aspect = stage.clientWidth / stage.clientHeight; }
  new ResizeObserver(resize).observe(stage);
  resize();
  display('title');
  showMute();
  if (!document.createElement('canvas').getContext('webgl2')) return fail('This instrument needs WebGL 2.');
  createRoot(stage).render(
    <Stage session={session} stage={probe.stage} onError={fail} camera={camera}>
      <Scene game={game} stage={probe.stage} />
    </Stage>,
  );
}
