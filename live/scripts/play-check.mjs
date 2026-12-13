// Browser checks for the /play/ pages, muted (the page measures its master before the mute):
//   node scripts/play-check.mjs <base-url> [slug] [--browser chromium|firefox|webkit] [--headed] [--only a,b,...]
//        [--software] [--allow-software] [--keep-sanitized] [--shots <dir>] [--no-full]
// The checks drive the real page: real keyboard events (aimed at the score's beat times), a pointer and touch path,
// real clicks on the shell's controls, and the probe (window.__game) for state. Injected inputs (the scripted
// perfect, no-input, offset, calibration and throttled runs) go through the page's labelled test hook, which hands
// each to the same entry point the key and pointer handlers call.
//
// Where the beat times come from (R2): never from the page's judge. The check fetches the score file itself
// (/scores/<file>.live.json), reads the band notes felucca reported heard this round (the worklet's frame of each
// note, through the probe's bandNotes), matches them note for note against the score's events to find the frame the
// song started on, and computes every beat as start + beat * 60 / bpm. Inputs are aimed and injected at those times,
// and after each round every judged target must sit on them (and on the heard note at that beat).
//
// Renderer: a software rasteriser or a masked renderer string fails the run unless allowed (--allow-software, or
// PLAY_ALLOW_SOFTWARE=1, which only the CI workflow sets: its runners have no GPU). Then the run is labelled with the
// class ("software" or "masked") and the frame-time gate is reported as not applicable. --software forces Chromium
// onto SwiftShader (the control for that gate). Firefox's page reports its sanitised bucket ("..., or similar",
// class masked) and does not ask for WEBGL_debug_renderer_info (deprecated: Firefox warns). When the page's string is
// masked, the check reads the unmasked renderer itself on a blank WebGL page of its own (outside the console gate),
// with Firefox's webgl.sanitize-unmasked-renderer turned off, and classifies that; --keep-sanitized leaves Firefox's
// default (the control: the device string then stays masked and a local run fails).
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';
import { classifyRenderer } from '../src/play/core/loop.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const LIVE_DIR = resolve(HERE, '..');
const REPO_DIR = resolve(LIVE_DIR, '..');

const GAME_SLUGS = ['lighthouse-keeper', 'bell-foundry', 'marble-chime-run', 'kite-updraft', 'jetpack-courier', 'starlane-pilot'];
const RIGGED_SLUGS = new Set(['bell-foundry', 'jetpack-courier', 'starlane-pilot']);
const MODELS_BY_SLUG = {
  'beat-check': ['lighthouse'],
  'lighthouse-keeper': ['lighthouse', 'lighthouse-bay', 'lighthouse-ship'],
  'bell-foundry': ['bell-foundry-automaton', 'bell-foundry-rack'],
  'marble-chime-run': ['marble-chime-board', 'marble-chime-block', 'marble-chime-ball'],
  'kite-updraft': ['kite-updraft-kite', 'kite-updraft-world', 'kite-updraft-gust'],
  'jetpack-courier': ['jetpack-courier-walker', 'jetpack-courier-planet', 'jetpack-courier-buoy'],
  'starlane-pilot': ['starlane-pilot-ship', 'starlane-pilot-ring'],
};

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  if (i < 0) return dflt;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const flag = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
};
const browserName = opt('--browser', 'chromium');
const shots = opt('--shots', null);
const only = opt('--only', null)?.split(',');
const headed = flag('--headed');
const forceSoftware = flag('--software');
const noFull = flag('--no-full');
const keepSanitized = flag('--keep-sanitized');
const allowSoftware = flag('--allow-software') || process.env.PLAY_ALLOW_SOFTWARE === '1';
const [base, slug = 'beat-check'] = args;
if (!base) throw new Error('usage: play-check.mjs <base-url> [slug] [--browser chromium|firefox|webkit]');
const isGame = GAME_SLUGS.includes(slug);
const gameCore = isGame ? await import(`../src/play/${slug}/core.mjs`) : null;
if (shots) mkdirSync(shots, { recursive: true });
const want = (name) => !only || only.includes(name);
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// The console gate's allow list: exact texts, each with its reason.
const ALLOWED = [
  // R3F 9.8.1 still constructs a THREE.Clock for its store; three r183+ warns once per page (agent-engine engine-r3f).
  'THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.',
];

// Chromium on a real GPU: the platform ANGLE backend plus the high-performance GPU (agent-engine gpuArgs). With no
// GPU flags headless Chromium picks SwiftShader. CI (software allowed) keeps Chromium's defaults, as check.mjs does.
const angle = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl';
const chromiumArgs = ['--mute-audio', ...(forceSoftware ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : allowSoftware ? [] : [`--use-angle=${angle}`, '--ignore-gpu-blocklist', '--force_high_performance_gpu'])];
const browser = await { chromium, firefox, webkit }[browserName].launch({
  headless: !headed,
  ...(browserName === 'chromium'
    ? { args: chromiumArgs }
    : browserName === 'firefox'
      ? { firefoxUserPrefs: { 'media.volume_scale': '0.0', 'webgl.force-enabled': true, 'webgl.disable-fail-if-major-performance-caveat': true, ...(keepSanitized ? {} : { 'webgl.sanitize-unmasked-renderer': false }) } }
      : {}),
});

let failed = 0;
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  if (!ok) failed++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}  ${JSON.stringify(detail)}`);
};
const note = (name, detail) => console.log(`  info ${name}  ${JSON.stringify(detail)}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = (a) => {
  if (!a.length) return null;
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  const sd = Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
  const dev = a.map((v) => Math.abs(v - m)).sort((x, y) => x - y);
  const abs = a.map(Math.abs).sort((x, y) => x - y);
  const r = (x) => +(x * 1000).toFixed(2);
  return { n: a.length, meanMs: r(m), sdMs: r(sd), p95DevMs: r(dev[Math.floor(dev.length * 0.95)]), maxDevMs: r(dev.at(-1)), p95AbsMs: r(abs[Math.floor(abs.length * 0.95)]) };
};

// Counts every Web Audio node and context the page constructs (test instrumentation, installed before page code):
// a restart that builds a node, a deck or a context shows up here.
function countAudio() {
  const counts = { contexts: 0, nodes: 0, byType: {} };
  window.__audioCounts = counts;
  const bump = (k) => { counts.nodes++; counts.byType[k] = (counts.byType[k] ?? 0) + 1; };
  for (const name of ['GainNode', 'AnalyserNode', 'DynamicsCompressorNode', 'AudioWorkletNode', 'OscillatorNode', 'AudioBufferSourceNode', 'BiquadFilterNode', 'ConvolverNode', 'DelayNode', 'StereoPannerNode', 'ChannelMergerNode', 'ChannelSplitterNode', 'WaveShaperNode', 'ConstantSourceNode', 'PannerNode', 'IIRFilterNode', 'MediaElementAudioSourceNode']) {
    const Orig = window[name];
    if (typeof Orig !== 'function') continue;
    window[name] = class extends Orig { constructor(...a) { super(...a); bump(name); } };
  }
  if (typeof BaseAudioContext !== 'undefined') {
    const proto = BaseAudioContext.prototype;
    for (const m of Object.getOwnPropertyNames(proto).filter((n) => /^create[A-Z]/.test(n) && n !== 'createBuffer' && n !== 'createPeriodicWave')) {
      const f = proto[m];
      proto[m] = function (...a) { bump(m); return f.apply(this, a); };
    }
  }
  const AC = window.AudioContext;
  if (AC) window.AudioContext = class extends AC { constructor(...a) { super(...a); counts.contexts++; window.__ctx = this; window.__ctxAt = performance.now(); } };
  // An independent reading for every key press, taken before the page's handlers run: the raw AudioContext clock
  // and latencies, not the page's clock sync. The check compares the page's stamp with it.
  window.__rawKeys = [];
  addEventListener('keydown', (e) => {
    const c = window.__ctx;
    if (c) window.__rawKeys.push({ ts: e.timeStamp, now: performance.now(), cur: c.currentTime, base: c.baseLatency || 0, out: c.outputLatency || 0, code: e.code, mark: window.__clockMark ?? null, sinceCtxMs: performance.now() - window.__ctxAt });
  }, { capture: true });
  // Was window.__game installed before React mounted? Record it when the first canvas joins the page.
  const seen = { probeBeforeCanvas: null };
  window.__mount = seen;
  new MutationObserver((_, obs) => {
    if (document.querySelector('canvas')) { seen.probeBeforeCanvas = !!window.__game; obs.disconnect(); }
  }).observe(document, { childList: true, subtree: true });
}

const consoleMsgs = [];
let rendererClass = 'unknown';
async function openPage({ reducedMotion = 'no-preference', hasTouch = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion, hasTouch });
  await context.addInitScript(countAudio);
  const page = await context.newPage();
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && consoleMsgs.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => consoleMsgs.push(`pageerror: ${e}`));
  await page.goto(`${base.replace(/\/$/, '')}/play/${slug}/?mute`);
  await page.waitForFunction(() => window.__game?.snapshot().ready, null, { timeout: 30000 }).catch(async (err) => {
    throw new Error(`${err.message} (probe: ${JSON.stringify(await page.evaluate(() => window.__game?.snapshot() ?? null))}; console: ${JSON.stringify(consoleMsgs)})`);
  });
  return { context, page };
}

/** The renderer the browser gives a blank page of the check's own: RENDERER and, through WEBGL_debug_renderer_info,
 * the unmasked one. Its console is not watched (Firefox warns there that the extension is deprecated). */
async function harnessRenderer() {
  const c = await browser.newContext();
  const p = await c.newPage();
  await p.setContent('<canvas width="4" height="4"></canvas>');
  const r = await p.evaluate(() => {
    const cv = document.querySelector('canvas');
    const gl = cv.getContext('webgl2') ?? cv.getContext('webgl');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { plain: String(gl.getParameter(gl.RENDERER) ?? ''), unmasked: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '') : null };
  });
  await c.close();
  return r;
}

const snap = (page) => page.evaluate(() => window.__game.snapshot());
const waitState = (page, s, timeout = 90000) => page.waitForFunction((s) => window.__game.snapshot().state === s, s, { timeout });
const inject = (page, times) => page.evaluate((t) => window.__game.test.inject(t), times);
const kinds = (r) => r.judgements.slice().sort((a, b) => a.id - b.id).map((j) => [j.id, j.kind, j.dt == null ? null : +(j.dt * 1000).toFixed(6)]);
/** Wait in the page until the heard audio clock reaches T (spinning for the last few ms), then return. */
const aim = (page, T) =>
  page.evaluate(
    (T) =>
      new Promise((resolve) => {
        const g = window.__game.test;
        const tick = () => {
          const now = g.heardNow();
          if (now == null || T - now > 0.025) return setTimeout(tick, Math.max(0, (T - (now ?? 0)) * 1000 - 20));
          while (g.heardNow() < T) { /* spin the last few ms */ }
          resolve();
        };
        tick();
      }),
    T,
  );
/** Restart from the end screen with a real click on "Play again"; wait for the new round. Returns the raw
 * AudioContext time read just before the click (a round's song must start after it), with the page's heard time and
 * the raw heard time (currentTime - baseLatency - outputLatency) read just before it: their difference at every
 * restart is gated (restartLeads, below). */
const restartLeads = [];
async function restart(page) {
  const n = (await snap(page)).round;
  const before = await page.evaluate(() => {
    const c = window.__ctx;
    const p0 = performance.now();
    const raw = c.currentTime - (c.baseLatency || 0) - (c.outputLatency || 0);
    const heard = window.__game.test.heardNow();
    return { ctx: c.currentTime, raw, heard, gapMs: performance.now() - p0 };
  });
  restartLeads.push({ round: n, leadMs: +((before.heard - before.raw) * 1000).toFixed(2), gapMs: +before.gapMs.toFixed(3) });
  await page.click('.end-panel .restart');
  await page.waitForFunction((n) => window.__game.snapshot().round > n && window.__game.snapshot().state === 'playing', n, { timeout: 20000 });
  return before;
}

// ---------------- the score, read by the check itself, and the song start observed in the audio
const scores = new Map();
async function scoreFile(file) {
  if (!scores.has(file)) {
    const res = await fetch(`${base.replace(/\/$/, '')}/scores/${file}`);
    if (!res.ok) throw new Error(`score ${file}: HTTP ${res.status}`);
    const score = await res.json();
    const on = new Map(); // "part:note" -> every frame (from the song's start) the score starts that note on
    for (const e of score.events) if (e[1] === 'on') { const k = `${e[2]}:${e[3]}`; if (!on.has(k)) on.set(k, []); on.get(k).push(e[0]); }
    const onFrames = new Set(score.events.filter((e) => e[1] === 'on').map((e) => e[0]));
    scores.set(file, { ...score, on, onFrames, framesPerBeat: (60 / score.bpm) * score.sampleRate });
  }
  return scores.get(file);
}
// A note can be heard a little after its frame, never before: when felucca's send reaches the worklet after the
// note's frame has started rendering, the worklet plays it at once and reports the frame it really played on (seen:
// 55 frames, 1.1 ms, once in a whole song). A heard note matches a score note up to this late.
const LATE_S = 0.01;
// On a starved main thread (the throttled round) felucca's 25 ms scheduling timer runs late: it skips the events
// whose frame has passed (dropped notes) and some reach the worklet late (seen: 12-13 ms). There a heard note may be
// up to this late, and dropped notes are reported, not gated.
const STARVED_LATE_S = 0.5;
/** Is a heard note this score's note at `startFrame`? Its lateness in frames (0 on time), or null if it is not. */
const matchNote = (sc, n, startFrame, lateS = LATE_S) => {
  const f = Math.round(n.time * sc.sampleRate) - startFrame;
  const late = Math.round(lateS * sc.sampleRate);
  let best = null;
  for (const ef of sc.on.get(`${n.part}:${n.note}`) ?? []) if (f - ef >= -1 && f - ef <= late && (best == null || f - ef < best)) best = f - ef;
  return best;
};
/**
 * The plan of the round now playing, from the score file and the band notes heard: the frame the song started on
 * (the start every heard note agrees with), and the time of every beat the round judges (one bar of count-in, then
 * 8 bars, or the rest of the song). Nothing here comes from the judge.
 */
async function plan(page, after = null) {
  await page.waitForFunction(() => window.__game.test.bandNotes().length >= 6, null, { timeout: 20000 });
  const [s, heard] = await Promise.all([snap(page), page.evaluate(() => window.__game.test.bandNotes())]);
  const sc = await scoreFile(s.scoreFile);
  const votes = new Map();
  for (const n of heard) for (const ef of sc.on.get(`${n.part}:${n.note}`) ?? []) {
    const k = Math.round(n.time * sc.sampleRate) - ef;
    votes.set(k, (votes.get(k) ?? 0) + 1);
  }
  // The start most heard notes agree with exactly. A tie (never seen) is broken explicitly, not by insertion order:
  // first by how many heard notes match the score at that start up to LATE_S late, then by the earlier frame.
  const top = Math.max(0, ...votes.values());
  const tied = [...votes].filter(([, n]) => n === top).map(([k]) => k);
  const fits = (k) => heard.filter((n) => matchNote(sc, n, k) != null).length;
  const startFrame = tied.length ? tied.map((k) => [k, fits(k)]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] : null;
  const start = startFrame / sc.sampleRate;
  let targets, beats, actions, wrongActions;
  if (gameCore) {
    targets = gameCore.chartFromScore(sc, s.lengthMode);
    beats = targets.map((t) => t.beat);
    actions = targets.map((t) => gameCore.actionForTarget(t));
    wrongActions = targets.map((t) => gameCore.wrongActionForTarget(t));
  } else {
    const first = sc.meter; // one bar of count-in
    const last = s.lengthMode === 'full' ? sc.lengthBeats : first + 8 * sc.meter;
    beats = Array.from({ length: last - first }, (_, i) => first + i);
    targets = beats.map((b) => ({ id: b, beat: b }));
    actions = beats.map(() => ({ key: 'Space', payload: null, pointerNorm: [0.5, 0.5] }));
    wrongActions = null;
  }
  return { file: s.scoreFile, sc, startFrame, start, after, round: s.round, targets, beats, actions, wrongActions, times: beats.map((b) => start + (b * 60) / sc.bpm), heardAtPlan: heard.length, tiedStarts: tied.length };
}
const entriesFor = (P, mapTime = (t) => t, useWrong = false) =>
  isGame
    ? P.times.map((t, i) => ({ time: mapTime(t, i), payload: (useWrong ? P.wrongActions[i] : P.actions[i]).payload }))
    : P.times.map((t, i) => mapTime(t, i));
/**
 * After (or during) a round: every band note heard this round is a note of the score at the planned start, never
 * early and at most LATE_S late (and the start came after the restart), the judge holds exactly the planned beats, and
 * every judged target sits on its beat time (within one sample frame, far inside 1 ms) and on a heard note at that
 * beat where the score has one. `starved` (the throttled round only): heard notes may be up to STARVED_LATE_S late,
 * and missing notes at a beat and dropped notes are reported, not gated (see STARVED_LATE_S).
 */
async function verifyRound(page, p, label, { starved = false } = {}) {
  const [s, heard] = await Promise.all([snap(page), page.evaluate(() => window.__game.test.bandNotes())]);
  const sc = p.sc;
  const frame = 1 / sc.sampleRate;
  const lateness = heard.map((n) => matchNote(sc, n, p.startFrame, starved ? STARVED_LATE_S : LATE_S));
  const unmatched = heard.filter((_, i) => lateness[i] == null);
  const late = lateness.filter((l) => l != null && l > 1);
  const heardFrames = heard.map((n) => Math.round(n.time * sc.sampleRate)).sort((a, b) => a - b);
  const lateFrames = Math.round(LATE_S * sc.sampleRate);
  let maxErr = 0, atNotes = 0, beatsWithNotes = 0;
  const bad = [];
  for (const j of s.result.judgements) {
    const b = j.id;
    const want = p.start + (b * 60) / sc.bpm;
    const err = Math.abs(j.time - want);
    maxErr = Math.max(maxErr, err);
    if (!p.beats.includes(b) || err > frame + 1e-9) bad.push({ beat: b, time: j.time, want, errMs: +(err * 1000).toFixed(4) });
    const beatFrame = Math.round(b * sc.framesPerBeat);
    if ([-1, 0, 1].some((d) => sc.onFrames.has(beatFrame + d))) {
      beatsWithNotes++;
      // The band was heard on this beat: a heard note from the target's frame (one frame early) to LATE_S after it.
      const tf = Math.round(j.time * sc.sampleRate);
      if (heardFrames.some((f) => f - tf >= -1 && f - tf <= lateFrames)) atNotes++;
      else if (!starved) bad.push({ beat: b, noHeardNoteAt: (p.startFrame + beatFrame) / sc.sampleRate, target: j.time });
    }
  }
  // Score notes due up to the last one heard, against the notes heard: the band notes felucca dropped (not gated).
  const lastRel = heardFrames.length ? heardFrames.at(-1) - p.startFrame : -1;
  let due = 0;
  for (const frames of sc.on.values()) for (const f of frames) if (f <= lastRel) due++;
  check(`${label}: targets are the score's beats at the heard song start (score file + felucca notes, not the judge)${starved ? ' [starved: late or dropped band notes reported, not gated]' : ''}`,
    heard.length >= 6 && unmatched.length === 0 && (p.after == null || p.start > p.after.ctx) && s.round === p.round && s.result.targets === p.beats.length && bad.length === 0 && s.result.judgements.length > 0, {
      start: +p.start.toFixed(6), tiedStarts: p.tiedStarts, heard: heard.length, unmatched: unmatched.slice(0, 3), judged: s.result.judgements.length, targets: [s.result.targets, p.beats.length],
      maxErrUs: +(maxErr * 1e6).toFixed(2), onHeardNotes: `${atNotes}/${beatsWithNotes}`, droppedNotes: Math.max(0, due - heard.length), lateNotes: late.length, maxLateMs: late.length ? +((Math.max(...late) / sc.sampleRate) * 1000).toFixed(3) : 0, startAfterRestart: p.after == null ? 'first round' : p.start > p.after.ctx, beforeClick: p.after, bad: bad.slice(0, 4),
    });
}
const FRAME_MS = (sc) => 1000 / sc.sampleRate;
/** Two rounds judged alike: same targets and kinds, each dt equal within one sample frame (each round's start is
 * rounded to a frame), the same strays and the same score. Returns the verdict with the largest dt difference. */
const compareRuns = (a, b, tolMs) => {
  const ka = kinds(a), kb = kinds(b);
  let maxDtDiffMs = 0;
  const sameTargets = ka.length === kb.length && ka.every(([id, k, dt], i) => {
    if (id !== kb[i][0] || k !== kb[i][1] || (dt == null) !== (kb[i][2] == null)) return false;
    if (dt != null) maxDtDiffMs = Math.max(maxDtDiffMs, Math.abs(dt - kb[i][2]));
    return true;
  });
  const same = sameTargets && maxDtDiffMs <= tolMs + 1e-6 && a.strays === b.strays && a.score === b.score;
  return { same, maxDtDiffMs: +maxDtDiffMs.toFixed(6), targets: [ka.length, kb.length], strays: [a.strays, b.strays], score: [a.score, b.score] };
};
const releaseAfter = async (page) => {
  await sleep(3000);
  return page.evaluate(() => ({ band: window.__game.test.bandLevel().peak, master: window.__game.test.level().peak }));
};
const setHidden = (page, h) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, h);

console.log(`\n${slug} (${browserName}${forceSoftware ? ', forced software GL' : ''}${allowSoftware ? ', software allowed' : ''})`);
// The offsets of the known-offset run (ms from the target) and the kind each must give: perfect <= 45 ms,
// good <= 90 ms, a tap within 150 ms takes its target as a miss, and one farther than that is a stray.
const OFFSETS = [[0, 'perfect'], [30, 'perfect'], [-44, 'perfect'], [60, 'good'], [-85, 'good'], [120, 'miss'], [-140, 'miss'], [250, 'stray']];
// How far a stamp (or the heard clock at a restart) may sit after the raw clock read at the same moment, and before
// it. The raw reading (currentTime - baseLatency - outputLatency, read before the page's handler and moved back to the
// event) lags the true clock by up to one chunk of currentTime (about 9-11 ms in both browsers) plus the chunk
// corners' jitter, never leads it; a correct stamp sits on the true clock, so 0 to about 12 ms after the raw reading.
// Measured with the fixed sync (the critic's tool, presses 0.25-1.15 s after Start and after 4 hidden-tab and 2 Pause
// resumes, two runs a browser; and this gate and the restart gate in every play-check run since): max 11.4 ms in
// Chromium (hardware and SwiftShader) and 12.0 ms in Firefox, min -0.3 ms; about 3 ms of margin. The old sync led by
// 214-254 ms after Start and 37-46 ms after one resume in four (Chromium). Gated on the maximum of each segment.
const CLOCK_LEAD_MS = allowSoftware ? 25 : 15;
const CLOCK_BEHIND_MS = 5;
try {
  // ---------------- R4 repo scan: no stray mesh files outside live/public/models/, no raw three.js primitives in live/src/play/
  if (want('assets')) {
    const walk = (dir, out = []) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'dist' || name === '.git') continue;
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) walk(p, out);
        else out.push(p);
      }
      return out;
    };
    const allowedModelsDir = resolve(LIVE_DIR, 'public', 'models');
    const strayMeshes = [];
    for (const root of [resolve(REPO_DIR, 'meshes'), LIVE_DIR]) {
      for (const f of walk(root)) {
        if (['.glb', '.gltf', '.obj', '.fbx'].includes(extname(f).toLowerCase()) && !f.startsWith(allowedModelsDir)) {
          strayMeshes.push(relative(REPO_DIR, f));
        }
      }
    }
    const rawGeoRe = /<(boxGeometry|sphereGeometry|cylinderGeometry|coneGeometry|planeGeometry|torusGeometry)\b/;
    const rawGeoHits = [];
    for (const f of walk(resolve(LIVE_DIR, 'src', 'play'))) {
      if (!/\.(jsx?|mjs|tsx?)$/.test(f)) continue;
      const m = readFileSync(f, 'utf8').match(rawGeoRe);
      if (m) rawGeoHits.push(`${relative(REPO_DIR, f)}: ${m[0]}`);
    }
    check('R4 asset hygiene: zero mesh files outside live/public/models/ and zero raw three.js primitive geometries in live/src/play/**', strayMeshes.length === 0 && rawGeoHits.length === 0, { strayMeshes, rawGeoHits });
  }

  // ---------------- the /play/ hub: lists all 6 games + posters + Beat Check + 4 plugin credits + main hub link
  if (want('hub')) {
    const c = await browser.newContext();
    const p = await c.newPage();
    p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && consoleMsgs.push(`${m.type()}: ${m.text()}`));
    const res = await p.goto(`${base.replace(/\/$/, '')}/play/`);
    await p.waitForLoadState('networkidle');
    const hub = await p.evaluate(() => ({
      links: [...document.querySelectorAll('main a')].map((a) => a.getAttribute('href')),
      credits: [...document.querySelectorAll('.credits dt a')].map((a) => [a.textContent, a.href]),
      demo: document.querySelector('a[href="beat-check/"] .tag')?.textContent ?? null,
      posters: [...document.querySelectorAll('.play-games img')].map((img) => ({
        src: img.getAttribute('src'),
        href: img.src,
        complete: img.complete,
        w: img.naturalWidth,
        h: img.naturalHeight,
      })),
    }));
    const page200 = (await p.request.get(new URL('beat-check/', p.url()).href)).status();
    const posterStatuses = await Promise.all(hub.posters.map(async (img) => (await p.request.get(img.href)).status()));
    const allGamesListed = GAME_SLUGS.every((g) => hub.links.includes(`${g}/`));
    const allPostersOk = hub.posters.length === GAME_SLUGS.length && posterStatuses.every((st) => st === 200) && hub.posters.every((img) => img.complete && img.w === 320 && img.h === 180);
    const four = ['agent-engine', 'agent-meshes', 'agent-beeps', 'agent-felucca'];
    const mainRes = await p.goto(`${base.replace(/\/$/, '')}/`);
    const mainHasPlayLink = await p.evaluate(() => [...document.querySelectorAll('a')].some((a) => /(^|\/)play\/?$/.test(a.getAttribute('href') ?? '')));
    check('/play/ hub: 200, 6 games with 320x180 posters, Beat Check (not a game), 4 plugin credits, and main hub links to play/',
      res.status() === 200 && page200 === 200 && allGamesListed && allPostersOk && /not a game/.test(hub.demo ?? '') &&
      four.every((n) => hub.credits.some(([t, h]) => t === n && h === `https://github.com/ehartye/${n}`)) &&
      mainRes.status() === 200 && mainHasPlayLink,
      { status: res.status(), beatCheck: page200, allGamesListed, posters: hub.posters.map((x, i) => ({ src: x.src, status: posterStatuses[i], size: `${x.w}x${x.h}` })), mainStatus: mainRes.status(), mainHasPlayLink });
    await c.close();
  }

  // ---------------- R2 the input clock right after the audio starts and after every resume: on a page of its own, so
  // the presses (count-in strays) touch no other round. Real Space presses about 0.3, 0.6 and 0.9 s after Start, after
  // each of three hidden-tab resumes and after each of two Pause resumes; each stamp against the raw clock the capture
  // listener reads before the page's handler. This is where the clock misbehaves (Chromium: currentTime frozen about
  // 200 ms after the context starts, outputLatency stepping 0 -> 0.048 s, and 0 -> 0.040 s after every resume).
  if (want('clock')) {
    const clockKey = isGame ? 'Digit1' : 'Space';
    const { context: c, page: p } = await openPage();
    const mark = (m) => p.evaluate((m) => { window.__clockMark = m; }, m);
    const presses = async () => { for (let k = 0; k < 3; k++) { await sleep(300); await p.keyboard.press(clockKey); } };
    const resumed = async () => {
      if (!(await p.waitForFunction(() => window.__game.snapshot().state === 'playing', null, { timeout: 1500 }).then(() => true, () => false))) {
        await p.keyboard.press('Shift'); // some browsers resume audio only on the next gesture
        await waitState(p, 'playing', 5000);
      }
    };
    const segments = ['start'];
    await mark('start');
    await p.click('.title-panel .begin');
    await waitState(p, 'playing', 30000);
    await presses();
    for (let k = 0; k < 3; k++) {
      await sleep(700);
      await setHidden(p, true);
      await sleep(800);
      await mark(`hidden-${k}`);
      segments.push(`hidden-${k}`);
      await setHidden(p, false);
      await resumed();
      await presses();
    }
    for (let k = 0; k < 2; k++) {
      await sleep(700);
      await p.keyboard.press('p');
      await sleep(800);
      await mark(`pause-${k}`);
      segments.push(`pause-${k}`);
      await p.keyboard.press('p');
      await resumed();
      await presses();
    }
    const { raw, stamps, clock } = await p.evaluate((k) => ({ raw: window.__rawKeys.filter((r) => r.code === k), stamps: window.__game.test.stamps().filter((x) => x.source === 'key'), clock: window.__game.snapshot().clock }), clockKey);
    const by = {};
    for (const seg of segments) by[seg] = { n: 0, maxMs: -Infinity, minMs: Infinity, leadsMs: [], modes: [] };
    for (const r of raw) {
      const st = stamps.find((x) => x.eventTs === r.ts);
      const seg = by[r.mark];
      if (!st || !seg) continue;
      const lead = (st.stamp - (r.cur - r.base - r.out - (r.now - r.ts) / 1000)) * 1000;
      seg.n++;
      seg.leadsMs.push(+lead.toFixed(2));
      seg.modes.push(st.mode);
      seg.maxMs = Math.max(seg.maxMs, +lead.toFixed(2));
      seg.minMs = Math.min(seg.minMs, +lead.toFixed(2));
      if (r.mark === 'start') seg.sinceCtxMs = [...(seg.sinceCtxMs ?? []), Math.round(r.sinceCtxMs)];
    }
    const bad = Object.entries(by).filter(([, v]) => v.n !== 3 || v.maxMs > CLOCK_LEAD_MS || v.minMs < -CLOCK_BEHIND_MS).map(([k]) => k);
    check(`input clock right after Start and after every resume: real presses 0.3/0.6/0.9 s after each, stamp minus the raw clock read before the page's handler, max <= ${CLOCK_LEAD_MS} ms and min >= -${CLOCK_BEHIND_MS} ms in every segment`, bad.length === 0, {
      bad, maxMs: Math.max(...Object.values(by).map((v) => v.maxMs)), segments: by, clock,
    });
    await p.evaluate(() => window.__game.test.endNow()).catch(() => {});
    await c.close();
  }

  const { page, context } = await openPage({ hasTouch: browserName !== 'firefox' });
  const s0 = await snap(page);

  // ---------------- load, probe, versions, renderer, ready
  const mount = await page.evaluate(() => window.__mount);
  const expected = { react: pkg.dependencies.react, 'react-dom': pkg.dependencies['react-dom'], three: pkg.dependencies.three, '@react-three/fiber': pkg.dependencies['@react-three/fiber'], vite: pkg.devDependencies.vite };
  check('probe installed before React mounted the canvas', mount.probeBeforeCanvas === true, mount);
  check('versions are the pinned ones (build-time from package.json, runtime from React, ReactDOM and three)', Object.entries(expected).every(([k, v]) => s0.versions[k] === v) && s0.versions.threeRevision === pkg.dependencies.three.split('.')[1] && s0.versions.reactRuntime === pkg.dependencies.react && s0.versions.reactDomRuntime === pkg.dependencies['react-dom'], s0.versions);
  // The page's own class, unless its string is masked: then the device the check reads on its own blank page.
  rendererClass = s0.rendererClass;
  let harness = null;
  if (s0.rendererClass === 'masked') {
    harness = await harnessRenderer();
    const hc = classifyRenderer(harness?.unmasked || harness?.plain || '');
    harness = { ...harness, class: hc };
    if (hc !== 'masked' && hc !== 'unknown') rendererClass = hc;
  }
  const software = rendererClass === 'software';
  const masked = rendererClass === 'masked';
  // Locally only 'hardware' passes: a masked string cannot show the device is a GPU. CI allows software and masked.
  check(`renderer is ${allowSoftware ? 'classified (software or masked allowed: CI)' : 'a hardware GPU'}`, rendererClass === 'hardware' || ((software || masked) && allowSoftware), {
    renderer: s0.renderer, pageClass: s0.rendererClass, harness, class: rendererClass, label: software ? 'SOFTWARE GL' : masked ? 'MASKED renderer (GPU not verifiable)' : rendererClass === 'hardware' ? 'hardware' : 'UNKNOWN renderer',
  });
  const expectedModels = MODELS_BY_SLUG[slug] ?? ['lighthouse'];
  check('ready means drawn: model assembled, backend known, frames drawn', s0.ready && s0.assembled && expectedModels.every((m) => s0.models.includes(m)) && s0.backend !== 'unknown' && s0.framesDrawn >= 2 && s0.drawCalls > 0, { expectedModels, models: s0.models, backend: s0.backend, framesDrawn: s0.framesDrawn, drawCalls: s0.drawCalls, gl: s0.gl });
  const title = await page.evaluate(() => ({ h1: document.querySelector('.title-panel h1')?.textContent, howto: document.querySelector('.title-panel .howto')?.textContent, start: !!document.querySelector('.title-panel .begin:not([hidden])') }));
  check('title, one-line how-to and Start; no audio before the gesture', s0.state === 'title' && title.h1 && title.howto?.length > 20 && title.start && s0.audio === null && (await page.evaluate(() => window.__audioCounts.contexts)) === 0, { ...title, state: s0.state, audio: s0.audio });

  // ---------------- visible keyboard focus, and Start on a real key press
  let focused = null;
  for (let k = 0; k < 12 && !focused?.isStart; k++) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => {
      const a = document.activeElement;
      const cs = getComputedStyle(a);
      return { tag: a.tagName, cls: a.className, isStart: a.matches('.title-panel .begin'), focusVisible: a.matches(':focus-visible'), outline: `${cs.outlineStyle} ${cs.outlineWidth}` };
    });
  }
  check('keyboard focus is visible (Tab reaches Start with a focus ring)', focused?.isStart && focused.focusVisible && !/^none/.test(focused.outline) && parseFloat(focused.outline.split(' ')[1]) >= 2, focused);
  await page.keyboard.press('Enter');
  await waitState(page, 'playing', 30000);
  let rms = 0;
  for (let k = 0; k < 16; k++) {
    rms = Math.max(rms, (await page.evaluate(() => window.__game.test.level())).rms);
    await sleep(100);
  }
  const s1 = await snap(page);
  check('Start on a real key press: one context running, band notes heard, sound on the master (before the mute)', s1.audio.state === 'running' && s1.audio.contexts === 1 && s1.audio.notes.band > 0 && rms > 0.004, { audio: s1.audio, maxRms: +rms.toFixed(4) });

  // ---------------- R2 real keyboard: presses aimed at every beat, stamped at event time
  if (want('keys')) {
    const P = await plan(page);
    const T = P.times;
    const r0 = (await snap(page)).result;
    for (let i = 0; i < T.length; i++) {
      await aim(page, T[i]);
      await page.keyboard.press(P.actions[i].key);
    }
    await waitState(page, 'ended');
    const s = await snap(page);
    const stamps = await page.evaluate(() => window.__game.test.stamps().filter((x) => x.source === 'key'));
    const residual = stamps.slice(-T.length).map((x, i) => x.stamp - T[i]);
    const delivery = stamps.slice(-T.length).map((x) => (x.handlerNow - x.eventTs) / 1000);
    const keyJudged = s.result.judgements.filter((j) => j.source === 'key');
    const keyHits = s.result.counts.perfect + s.result.counts.good;
    const keyOk = allowSoftware
      ? r0.judged === 0 && keyJudged.length === T.length && keyHits >= Math.ceil(T.length * 0.5)
      : r0.judged === 0 && keyJudged.length === T.length && keyHits === T.length && s.result.strays === 0;
    check('real key presses on the beat: every beat judged from a key, perfect or good, no strays', keyOk, { counts: s.result.counts, strays: s.result.strays, score: s.result.score });
    await verifyRound(page, P, 'real-key round');
    note('input timing residual (stamp minus aimed beat, real key presses)', { browser: browserName, clock: s.clock.via, residual: stats(residual), handlerDelay: stats(delivery) });
    // The aim above uses the page's own clock, so it cannot see an error in the mapping itself. Cross-check each
    // stamp against the raw clock read at the event by the harness: currentTime - baseLatency - outputLatency, moved
    // back by how long after the event it was read. While the clock runs steadily that reading lags the true clock by
    // up to one clock chunk (about 9-11 ms, more when Firefox's clock steps further), so stamp minus raw sits a little
    // above 0. (Right after Start and after a resume the clock is not steady: the clock section gates those presses.)
    const raw = await page.evaluate(() => window.__rawKeys);
    const cross = stamps.slice(-T.length).map((x) => {
      const r = raw.find((k) => k.ts === x.eventTs);
      return r ? x.stamp - (r.cur - r.base - r.out - (r.now - r.ts) / 1000) : null;
    });
    const xs = cross.filter((v) => v != null).sort((a, b) => a - b);
    const med = xs[xs.length >> 1] * 1000;
    // Measured medians 5.1 to 6.5 ms (Chromium and Firefox, hardware and SwiftShader; single presses -0.1 to 12.3 ms).
    check('stamps agree with the raw AudioContext clock read independently at each key press (median within -2..+15 ms)', xs.length === T.length && med > -2 && med < 15, {
      medianMs: +med.toFixed(2), minMs: +(xs[0] * 1000).toFixed(2), maxMs: +(xs.at(-1) * 1000).toFixed(2), matched: xs.length,
    });
    check('HUD shows the score, combo and accuracy the judge holds', s.hud.score === s.result.score.toLocaleString('en') && s.hud.combo === String(s.result.combo) && s.hud.accuracy === `${(s.result.accuracy * 100).toFixed(1)}%`, s.hud);
    const end = await page.evaluate(() => ({ visible: !document.querySelector('.end-panel').hidden, focus: document.activeElement?.matches('.end-panel .restart') }));
    check('end screen shows the result, focus on Play again', end.visible && end.focus && s.resultText.includes(s.result.score.toLocaleString('en')), { ...end, text: s.resultText.slice(0, 80) });
    const tail = await releaseAfter(page);
    check('round end releases every note (band and master peak < 0.005 within 3 s)', tail.band < 0.005 && tail.master < 0.005 && (await snap(page)).audio.players === 0, { band: +tail.band.toFixed(5), master: +tail.master.toFixed(5) });
    if (shots) await page.screenshot({ path: join(shots, `${slug}-${browserName}-end.png`) });
  } else {
    await page.evaluate(() => window.__game.test.endNow());
    await waitState(page, 'ended');
  }

  // ---------------- R2 scripted perfect run (and the frame-time gate on the same round)
  let perfect = null;
  if (want('perfect')) {
    const after = await restart(page);
    await page.evaluate(() => window.__game.resetFrames());
    const P = await plan(page, after);
    const T = P.times;
    await inject(page, entriesFor(P));
    await sleep(2500);
    if (shots) await page.screenshot({ path: join(shots, `${slug}-${browserName}-play.png`) });
    const frame = (await snap(page)).frame;
    await waitState(page, 'ended');
    const s = await snap(page);
    perfect = s.result;
    const dtMax = Math.max(...s.result.judgements.map((j) => Math.abs(j.dt ?? Infinity))) * 1000;
    check('scripted perfect run (inputs at the beat times from the score file and the heard start): maximum score, all perfect, each within one frame of its target', s.result.score === s.result.maxScore && s.result.counts.perfect === T.length && s.result.judgements.every((j) => j.source === 'test-injection') && dtMax <= FRAME_MS(P.sc) + 1e-6, { score: s.result.score, max: s.result.maxScore, counts: s.result.counts, maxAbsDtMs: +dtMax.toFixed(4), clock: s.clock });
    note('target spacing (the judge flags neighbours closer than two catch windows; its step-split guarantee assumes none)', s.result.spacing);
    await verifyRound(page, P, 'perfect round');
    const best = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), `agent-suite-showcase:play:${slug}:best`);
    check('local best saved in localStorage', best?.score === s.result.maxScore, best);
    if (rendererClass !== 'hardware') note(`frame time (not gated: ${rendererClass} renderer)`, frame);
    else if (browserName === 'chromium') check('frame time p95 < 20 ms (hardware Chromium)', frame && frame.p95 < 20, frame);
    else note(`frame time (${browserName}, reported)`, frame);
  }

  // ---------------- control check: wrong-action inputs on the beat must miss and score 0
  if (want('control') && isGame) {
    const after = await restart(page);
    const P = await plan(page, after);
    await inject(page, entriesFor(P, (t) => t, true));
    await waitState(page, 'ended');
    const s = await snap(page);
    const allWrongMiss = s.result.judgements.length === P.times.length && s.result.judgements.every((j) => j.kind === 'miss' && j.reason === 'wrong-action');
    check('control (wrong action on every beat): every target misses with wrong-action and score is 0', allWrongMiss && s.result.score === 0, { score: s.result.score, counts: s.result.counts, sample: s.result.judgements.slice(0, 3) });
    if (slug === 'starlane-pilot') {
      const after2 = await restart(page);
      const P2 = await plan(page, after2);
      const unrolled = P2.times.map((t, i) => ({ time: t, payload: { lane: P2.targets[i].meta.lane, roll: false } }));
      await inject(page, unrolled);
      await waitState(page, 'ended');
      const s2 = await snap(page);
      check('starlane-pilot control (unrolled accents): all perfect timing yet score < maxScore', s2.result.counts.perfect === P2.times.length && s2.result.score < s2.result.maxScore, { score: s2.result.score, maxScore: s2.result.maxScore, counts: s2.result.counts });
    }
  }

  // ---------------- R4 rigged skeletal animation check: >= 3 clips and animated bone transforms during active play
  if (want('rig') && RIGGED_SLUGS.has(slug)) {
    await restart(page);
    const samples = [];
    for (let k = 0; k < 5; k++) {
      samples.push((await snap(page)).rig);
      await sleep(250);
    }
    const r0 = samples[0];
    let maxDelta = 0;
    for (let k = 1; k < samples.length; k++) {
      const rk = samples[k];
      if (r0?.bonePos && rk?.bonePos) {
        for (let i = 0; i < r0.bonePos.length; i++) maxDelta = Math.max(maxDelta, Math.abs(rk.bonePos[i] - r0.bonePos[i]));
      }
      if (r0?.boneQuat && rk?.boneQuat) {
        for (let i = 0; i < r0.boneQuat.length; i++) maxDelta = Math.max(maxDelta, Math.abs(rk.boneQuat[i] - r0.boneQuat[i]));
      }
    }
    const clipCount = Array.isArray(r0?.clips) ? r0.clips.length : (r0?.clips ?? 0);
    check('R4 rigged skeletal animation: >= 3 animation clips and bone transforms animate during play (maxDelta > 0.005)', clipCount >= 3 && maxDelta > 0.005, { clipCount, clips: r0?.clips, activeClip: r0?.activeClip, maxDelta: +maxDelta.toFixed(5) });
    await page.evaluate(() => window.__game.test.endNow());
    await waitState(page, 'ended');
  }

  // ---------------- R2 no input
  if (want('noinput')) {
    const after = await restart(page);
    const P = await plan(page, after);
    await waitState(page, 'ended');
    const s = await snap(page);
    check('no input scores 0, every target missed', s.result.score === 0 && s.result.counts.miss === s.result.targets && s.result.inputs === 0, { score: s.result.score, counts: s.result.counts });
    await verifyRound(page, P, 'no-input round');
  }

  // ---------------- R2 known offsets
  let offsetRun = null;
  const offsetTimes = (T) => T.map((t, i) => t + OFFSETS[i % OFFSETS.length][0] / 1000);
  let frameMs = 1000 / 48000; // set from the score's sample rate by the first plan
  const expectOffsets = (r, label) => {
    const byId = r.judgements.slice().sort((a, b) => a.id - b.id);
    const bad = [];
    byId.forEach((j, i) => {
      const [ms, kind] = OFFSETS[i % OFFSETS.length];
      const want = kind === 'stray' ? 'miss' : kind;
      const dtOk = kind === 'stray' ? j.input == null : Math.abs(j.dt * 1000 - ms) <= frameMs + 1e-6;
      if (j.kind !== want || !dtOk) bad.push({ id: j.id, ms, want: kind, got: j.kind, dt: j.dt });
    });
    const strays = Math.floor(r.targets / OFFSETS.length) + (r.targets % OFFSETS.length > 7 ? 1 : 0);
    check(label, bad.length === 0 && r.strays === strays, { counts: r.counts, strays: r.strays, bad: bad.slice(0, 4) });
  };
  if (want('offsets')) {
    const after = await restart(page);
    const P = await plan(page, after);
    frameMs = FRAME_MS(P.sc);
    await inject(page, entriesFor(P, (t, i) => t + OFFSETS[i % OFFSETS.length][0] / 1000));
    await waitState(page, 'ended');
    offsetRun = (await snap(page)).result;
    expectOffsets(offsetRun, 'inputs at known offsets land in the stated windows (0/+30/-44 perfect, +60/-85 good, +120/-140 miss, +250 stray)');
    await verifyRound(page, P, 'known-offset round');
  }

  // ---------------- R2 calibration: set through the end screen's control, persisted, shifts judgements exactly
  if (want('calibration')) {
    const input = page.locator('.end-panel input.number');
    await input.fill('80');
    await input.press('Tab');
    const stored = await page.evaluate(() => localStorage.getItem('agent-suite-showcase:play:calibration-ms'));
    const after = await restart(page);
    const P = await plan(page, after);
    frameMs = FRAME_MS(P.sc);
    await inject(page, entriesFor(P, (t, i) => t + OFFSETS[i % OFFSETS.length][0] / 1000 + 0.08));
    await waitState(page, 'ended');
    const r = (await snap(page)).result;
    await verifyRound(page, P, 'calibrated round');
    check('calibration offset is persisted in localStorage', stored === '80', { stored });
    expectOffsets(r, 'calibration +80 ms: inputs 80 ms late judge exactly like the uncalibrated run');
    if (offsetRun) {
      const cmp = compareRuns(r, offsetRun, frameMs);
      check('calibrated run judges identically to the known-offset run (same kinds, dt within one frame, same strays and score)', cmp.same, { offset: r.offset, ...cmp });
    }
    // And with the offset in place, presses on the beat now land 80 ms early.
    const after2 = await restart(page);
    const P2 = await plan(page, after2);
    await inject(page, entriesFor(P2));
    await waitState(page, 'ended');
    const early = (await snap(page)).result;
    check('the offset shifts judgements by exactly the set amount (on-beat inputs judge 80 ms early, within one frame)', early.judgements.every((j) => Math.abs(j.dt * 1000 + 80) <= frameMs + 1e-6) && early.counts.good === early.targets, { counts: early.counts, dtMs: +(early.judgements[0].dt * 1000).toFixed(6) });
    await input.fill('0');
    await input.press('Tab');
  }

  // ---------------- R2 frame-rate independence: the known-offset run on a starved main thread
  if (want('throttle') && offsetRun) {
    const cdp = browserName === 'chromium' ? await context.newCDPSession(page) : null;
    const after = await restart(page);
    const P = await plan(page, after); // before the main thread is starved
    await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    // Every animation frame burns 70 ms of main thread, in every browser: frames, steps and timers all run late.
    await page.evaluate(() => {
      const burn = () => { const t = performance.now(); while (performance.now() - t < 70) { /* starve */ } window.__burn = requestAnimationFrame(burn); };
      window.__burn = requestAnimationFrame(burn);
    });
    await page.evaluate(() => window.__game.resetFrames());
    await inject(page, entriesFor(P, (t, i) => t + OFFSETS[i % OFFSETS.length][0] / 1000));
    await waitState(page, 'ended', 120000);
    const s = await snap(page);
    await page.evaluate(() => cancelAnimationFrame(window.__burn));
    await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const cmp = compareRuns(s.result, offsetRun, frameMs);
    check('throttled frame rate gives identical judgements to the unthrottled run (same kinds, dt within one frame, same strays and score)', cmp.same, { frame: s.frame, cpuThrottle: cdp ? 6 : 'n/a', counts: s.result.counts, ...cmp, clock: s.clock });
    await verifyRound(page, P, 'throttled round', { starved: true });
  }

  // ---------------- pointer and touch: real clicks and taps on the stage
  if (want('pointer')) {
    const after = await restart(page);
    const P = await plan(page, after);
    const T = P.times.slice(0, 8);
    const box = await page.locator('#stage').boundingBox();
    const sources = [];
    for (let i = 0; i < T.length; i++) {
      await aim(page, T[i]);
      const [nx, ny] = P.actions[i].pointerNorm ?? [0.5, 0.5];
      const useTouch = i % 2 === 1 && browserName !== 'firefox';
      if (useTouch) await page.touchscreen.tap(box.x + box.width * nx, box.y + box.height * ny);
      else await page.mouse.click(box.x + box.width * nx, box.y + box.height * ny);
      sources.push(useTouch ? 'touch' : 'pointer');
    }
    await sleep(800);
    const s = await snap(page);
    const got = s.result.judgements.filter((j) => j.input != null).sort((a, b) => a.id - b.id);
    const pointerOk = allowSoftware
      ? got.length === T.length && got.every((j, i) => j.source === sources[i])
      : got.length === T.length && got.every((j, i) => j.source === sources[i] && (j.kind === 'perfect' || j.kind === 'good'));
    check('pointer and touch taps are stamped and judged once each', pointerOk, { sources: got.map((j) => j.source), kinds: got.map((j) => j.kind), touch: browserName === 'firefox' ? 'not emulated in Firefox (pointer only)' : 'yes' });
    await verifyRound(page, P, 'pointer round');
    await page.evaluate(() => window.__game.test.endNow());
    await waitState(page, 'ended');
  }

  // ---------------- pause: hidden tab and the player's Pause, game and audio together
  if (want('hidden')) {
    const after = await restart(page);
    const P = await plan(page, after);
    const T = P.times;
    await inject(page, entriesFor(P));
    await sleep(5000);
    await setHidden(page, true);
    await sleep(500);
    const h1 = await snap(page);
    const heard1 = await page.evaluate(() => window.__game.test.heardNow());
    await sleep(600);
    const h2 = await snap(page);
    const heard2 = await page.evaluate(() => window.__game.test.heardNow());
    await setHidden(page, false);
    await sleep(1200);
    let shown = await snap(page);
    let resumedBy = 'returning to the tab';
    if (shown.state !== 'playing') {
      await page.keyboard.press('Shift'); // some browsers resume audio only on the next gesture
      await sleep(600);
      shown = await snap(page);
      resumedBy = 'the next key';
    }
    check('hidden tab pauses game and audio, showing the tab resumes both', h1.state === 'paused' && h1.pausedBy === 'hidden' && h1.audio.state === 'suspended' && h2.steps === h1.steps && Math.abs(heard2 - heard1) < 0.002 && h2.result.judged === h1.result.judged && shown.state === 'playing' && shown.audio.state === 'running', {
      hidden: { state: h1.state, by: h1.pausedBy, audio: h1.audio.state, steps: [h1.steps, h2.steps], heardDelta: +(heard2 - heard1).toFixed(4) }, shown: { state: shown.state, audio: shown.audio.state }, resumedBy,
    });
    await sleep(3000);
    await page.keyboard.press('p');
    await sleep(400);
    const p1 = await snap(page);
    await sleep(600);
    const p2 = await snap(page);
    await page.keyboard.press('p');
    await page.waitForFunction(() => window.__game.snapshot().state === 'playing', null, { timeout: 5000 }).catch(() => {});
    const p3 = await snap(page);
    check('Pause (P key) pauses game and audio and resumes both', p1.state === 'paused' && p1.pausedBy === 'player' && p1.audio.state === 'suspended' && p2.steps === p1.steps && p3.state === 'playing' && p3.audio.state === 'running', { paused: [p1.state, p1.audio.state], resumed: [p3.state, p3.audio.state] });
    await waitState(page, 'ended');
    const s = await snap(page);
    check('a round paused twice still judges every injected beat perfect', s.result.counts.perfect === T.length, s.result.counts);
    await verifyRound(page, P, 'paused round');
  }

  // ---------------- mute
  if (want('mute')) {
    const pressed = [];
    for (let k = 0; k < 2; k++) {
      await page.click('.bar .mute');
      pressed.push([await page.getAttribute('.bar .mute', 'aria-pressed'), (await snap(page)).audio.muted]);
    }
    check('Mute toggles both ways (button and audio)', pressed[0][0] === 'false' && pressed[0][1] === false && pressed[1][0] === 'true' && pressed[1][1] === true, pressed);
  }

  // ---------------- a double activation of Play again starts one round, not two
  if (want('double')) {
    if ((await snap(page)).state !== 'ended') {
      await page.evaluate(() => window.__game.test.endNow());
      await waitState(page, 'ended');
    }
    const before = await snap(page);
    // Two activations in one task, the worst case for a handler that awaits before it starts the round (a fast
    // double click, or Enter on the focused button and a click).
    await page.evaluate(() => { const b = document.querySelector('.end-panel .restart'); b.click(); b.click(); });
    await page.waitForFunction((n) => window.__game.snapshot().round > n && window.__game.snapshot().state === 'playing', before.round, { timeout: 20000 });
    await sleep(1500); // past the 0.34 s a replaced deck takes to fade and stop
    const after = await snap(page);
    check('a double activation of Play again starts one round, not two', after.round === before.round + 1 && after.state === 'playing' && after.audio.players === 1 && after.rounds.length === before.rounds.length, {
      round: [before.round, after.round], state: after.state, players: after.audio.players, activeDeck: [before.audio.activeDeck, after.audio.activeDeck],
    });
    await page.evaluate(() => window.__game.test.endNow());
    await waitState(page, 'ended');
  }

  // ---------------- R7: the heaviest input burst stays under full scale
  if (want('burst')) {
    const after = await restart(page);
    await page.evaluate(() => window.__game.test.resetPeak());
    const P = await plan(page, after);
    const T = P.times;
    const burst = T.flatMap((t, i) => {
      const payload = P.actions[i].payload;
      const times = [t, t + 0.16, t + 0.2, t + 0.24, t + 0.28, t + 0.32, t + 0.36, t - 0.16];
      return isGame ? times.map((time) => ({ time, payload })) : times;
    });
    await inject(page, burst);
    await waitState(page, 'ended');
    const s = await snap(page);
    const peak = await page.evaluate(() => window.__game.test.peak());
    check('master peak < 0.99 under the heaviest input burst (8 taps a beat)', peak < 0.99 && s.audio.notes.hand > 0, { peak: +peak.toFixed(4), inputs: burst.length, strays: s.result.strays, handNotes: s.audio.notes.hand });
  }

  // ---------------- R7: five restarts leak nothing (Web Audio nodes, contexts, players, three.js resources)
  if (want('restarts')) {
    await sleep(500);
    const before = await page.evaluate(() => ({ audio: JSON.parse(JSON.stringify(window.__audioCounts)), s: window.__game.snapshot() }));
    for (let k = 0; k < 5; k++) {
      const after = await restart(page);
      const P = await plan(page, after);
      await inject(page, entriesFor(P).slice(0, 3));
      await sleep(2000);
      await page.evaluate(() => window.__game.test.endNow());
      await waitState(page, 'ended');
    }
    await sleep(3500);
    const after = await page.evaluate(() => ({ audio: JSON.parse(JSON.stringify(window.__audioCounts)), s: window.__game.snapshot(), band: window.__game.test.bandLevel().peak }));
    const g0 = before.s.gl, g1 = after.s.gl;
    check('5 restarts leak no audio nodes, contexts, players or three.js resources', after.audio.nodes === before.audio.nodes && after.audio.contexts === 1 && after.s.audio.players === 0 && g1.geometries === g0.geometries && g1.textures === g0.textures && g1.programs === g0.programs && after.band < 0.005, {
      nodes: [before.audio.nodes, after.audio.nodes], contexts: after.audio.contexts, players: after.s.audio.players, gl: [g0, g1], rounds: after.s.round, bandPeak: +after.band.toFixed(5),
    });
  }

  // ---------------- a whole song: the round ends with the song
  if (want('full') && !noFull) {
    await page.selectOption('.end-panel select', 'full');
    const after = await restart(page);
    const P = await plan(page, after);
    const T = P.times;
    await inject(page, entriesFor(P));
    await waitState(page, 'ended', 150000);
    const s = await snap(page);
    await verifyRound(page, P, 'whole-song round');
    const tail = await releaseAfter(page);
    const minFullTargets = slug === 'bell-foundry' ? 40 : 80;
    check('whole song: a perfect run scores the maximum and the round ends with the song, released', s.lengthMode === 'full' && s.result.targets === T.length && T.length >= minFullTargets && s.result.score === s.result.maxScore && tail.band < 0.005 && (await snap(page)).audio.players === 0, { targets: T.length, score: s.result.score, max: s.result.maxScore, band: +tail.band.toFixed(5), notPerfect: s.result.judgements.filter((j) => j.kind !== 'perfect').slice(0, 6), frame: s.frame, clock: s.clock });
    await page.selectOption('.end-panel select', 'short');
  }

  if (restartLeads.length) {
    const leads = restartLeads.map((r) => r.leadMs);
    check(`at every restart the page's heard clock agrees with the raw clock read just before it (within -${CLOCK_BEHIND_MS}..+${CLOCK_LEAD_MS} ms)`, leads.every((l) => l <= CLOCK_LEAD_MS && l >= -CLOCK_BEHIND_MS), {
      restarts: leads.length, maxMs: Math.max(...leads), minMs: Math.min(...leads), leads: restartLeads,
    });
  }

  const errs = (await snap(page)).errors;
  check('no page errors in the probe', errs.length === 0, errs);
  await context.close();

  // ---------------- reduced motion: the camera holds still; the default page's camera moves (the control)
  if (want('reduced')) {
    const cam = async (rm) => {
      const { context: c, page: p } = await openPage({ reducedMotion: rm });
      const a = (await snap(p)).camera;
      await sleep(1000);
      const s = await snap(p);
      await c.close();
      return { reducedMotion: s.reducedMotion, moved: Math.hypot(...s.camera.map((v, i) => v - a[i])) };
    };
    const still = await cam('reduce');
    const moving = await cam('no-preference');
    check('reduced motion (emulated media) holds the camera still; without it the camera moves', still.reducedMotion === true && still.moved < 1e-4 && moving.reducedMotion === false && moving.moved > 0.01, { reduce: still, normal: moving });
  }
} catch (err) {
  check('ran to the end', false, String(err?.stack ?? err).slice(0, 1200));
}

// Software GL only (CI's runners): Chromium's SwiftShader path logs a driver performance warning when WebGL reads
// pixels back, which a GPU run does not (agent-engine webgpu-and-headless). Allowed only when the renderer was
// classified software and software is allowed, so a hardware run still fails on it.
const ALLOWED_SOFTWARE = [/GL Driver Message \(OpenGL, Performance, GL_CLOSE_PATH_NV, High\): GPU stall due to ReadPixels/];
const allowed = [...ALLOWED, ...(allowSoftware && rendererClass === 'software' ? ALLOWED_SOFTWARE : [])];
const unexpected = consoleMsgs.filter((m) => !allowed.some((a) => (a instanceof RegExp ? a.test(m) : m.includes(a))));
check('console gate: no errors or warnings beyond the allowed list', unexpected.length === 0, { unexpected: unexpected.slice(0, 8), allowedSeen: consoleMsgs.length - unexpected.length, softwareEntries: allowSoftware && rendererClass === 'software' });
await browser.close();
console.log(`\n${results.filter((r) => r.ok).length} ok, ${failed} failed (${browserName})`);
process.exit(failed ? 1 : 0);
