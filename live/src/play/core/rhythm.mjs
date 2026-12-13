// The rhythm judge: pure, framework-free (no DOM, React or three.js), so it runs under `node --test`.
//
// Contract (R2):
// - Every time here is a time on the AudioContext clock, in seconds: targets are the score's own note or beat
//   times (`Band.timeOf(beat)` = the frame felucca schedules the note on, divided by the sample rate); inputs are
//   stamped onto the same clock at event time (see clock.mjs), never at frame or step time.
// - `press(t)` latches a stamped input. `step(now)` is called from the fixed step: it judges every latched input by
//   its stamp, in stamp order, then finalises the notes no input can reach any more. A judgement therefore does not
//   depend on when (or how often) a step runs: only on the stamps and the targets.
// - An input takes the nearest pending target inside its catch window. Judging an input never resolves any other
//   target: a target the player skipped is called missed only by the settle pass (below), so an input stamped
//   earlier that reaches a later step (a busy main thread, an out-of-order delivery) can still take its target.
// - Score, combo and max combo are folded over the resolved targets and strays in time order (a hit or a caught
//   miss at its calibrated input time, a silent miss at its target time, a stray at its input time), never in the
//   order the steps resolved them. The fold covers what is settled: everything before the catch window of the
//   earliest pending target, so the HUD's score and combo wait for a skipped target's settle pass (about 0.5 s).
// - So the whole result does not depend on how inputs were split across steps when they arrive in stamp order, or
//   when each input has only one target inside its catch window (targets at least two catch windows, 300 ms, apart).
//   It can when an earlier-stamped input arrives a step after a later one and both are inside the catch window of
//   the same two targets: the first judged takes the nearer target and the other gets what is left (targets 10.0 and
//   10.1 s, press 10.05 judged a step before press 10.045: good and good, against perfect and good in one step).
//   Real events arrive in stamp order. The judge flags a target list this guarantee does not cover: `spacing` (on
//   the judge and in every result) counts the neighbouring targets closer together than two catch windows (eighths
//   at 108 bpm are 278 ms apart, for example), so a game that judges them knows the limit applies.
// - Calibration: `offset` (seconds) is how late the player's taps arrive. An input stamped `t` is judged as if it
//   were at `t - offset`, so an input at `t` with offset `o` judges exactly like an input at `t - o` with offset 0.
//   A positive offset forgives late taps (for example a Bluetooth headset or a slow display), a negative one early.
//
// Windows (absolute distance between the calibrated input and the target):
//   perfect <= 45 ms, good <= 90 ms, and an input within 150 ms of a pending target (the catch window) still takes
//   it, as a miss. An input farther than that from every pending target is a stray: it takes nothing, breaks the
//   combo and does not change accuracy.
// Why these numbers: real Playwright key presses aimed at the beats of a round (scripts/play-check.mjs logs the
// residual, stamp minus beat, of every press) landed with a mean of +1 ms, sd at most 0.5 ms and the worst about
// 3 ms from the beat in Chromium, and with a mean of +1.5 to +5.7 ms, sd 0.5 to 6.2 ms and the worst 24 ms in Firefox,
// whose AudioContext clock advances in chunks of 10 ms or more. A 45 ms perfect window is about twice Firefox's worst,
// so an on-beat scripted run is all perfect in both browsers, and it sits near the 40-50 ms perfect bands rhythm
// games commonly use. Good doubles it. The 150 ms catch window is under half the gap between beats at 200 bpm
// (300 ms), so one target's catch window never reaches past the midpoint to the next beat.
export const WINDOWS = Object.freeze({ perfect: 0.045, good: 0.09, catch: 0.15 });

// After a target's catch window closes, wait this long before calling it missed: an input stamped inside the window
// may still be on its way (a busy main thread delivers events late, and a step runs only on the next frame).
export const SETTLE = 0.3;
// And a target past that horizon is only called missed on a step at least this much wall time (s) after the step
// that first saw it there. After a stall (a long frame, a busy main thread, a clock reading that jumps ahead), the
// first step can see the horizon far past several targets before the events and timers queued during the stall have
// run; waiting one more step, 0.1 s later, lets every input already stamped arrive first. Judgements do not change.
export const SETTLE_WALL = 0.1;

export const POINTS = Object.freeze({ perfect: 300, good: 100, miss: 0 });
// Accuracy credit per judgement (a stray takes no target, so it has none).
export const CREDIT = Object.freeze({ perfect: 1, good: 0.5, miss: 0 });
// Combo multiplier: x1, then one more for every 8 hits in a row before this one, up to x4.
export const COMBO_STEP = 8;
export const MAX_MULTIPLIER = 4;

export const multiplier = (comboBefore) => Math.min(MAX_MULTIPLIER, 1 + Math.floor(comboBefore / COMBO_STEP));

/** The kind of a calibrated input that is `dt` seconds from its target (absolute value inside the catch window). */
export function classify(dt, windows = WINDOWS) {
  const a = Math.abs(dt);
  if (a <= windows.perfect + 1e-9) return 'perfect';
  if (a <= windows.good + 1e-9) return 'good';
  return 'miss';
}

/** The highest score a round of `n` targets can give: every target perfect. */
export function maxScore(n) {
  let s = 0;
  for (let i = 0; i < n; i++) s += POINTS.perfect * multiplier(i);
  return s;
}

/**
 * @param {{ targets: { id?: string|number, time: number, bonusPoints?: number, meta?: any }[], windows?: typeof WINDOWS, offset?: number, settle?: number, settleWall?: number, accept?: (note: object, payload: any) => boolean | { hit?: boolean, bonus?: number, reason?: string } }} opts
 */
export function createJudge({ targets, windows = WINDOWS, offset = 0, settle = SETTLE, settleWall = SETTLE_WALL, accept = null }) {
  const notes = targets
    .map((t, i) => ({
      id: t.id ?? i,
      time: t.time,
      bonusPoints: Number.isFinite(t.bonusPoints) ? t.bonusPoints : 0,
      meta: t.meta ?? null,
      result: null,
      expiring: null,
    }))
    .sort((a, b) => a.time - b.time);
  // Neighbouring targets closer than two catch windows: one input can sit inside both windows (see the header).
  const tight = [];
  let minGap = null;
  for (let i = 1; i < notes.length; i++) {
    const gap = notes[i].time - notes[i - 1].time;
    if (minGap == null || gap < minGap) minGap = gap;
    if (gap < 2 * windows.catch - 1e-9) tight.push({ a: notes[i - 1].id, b: notes[i].id, gap });
  }
  const spacing = Object.freeze({ minGap, limit: 2 * windows.catch, tight: tight.length, pairs: Object.freeze(tight.slice(0, 8)) });
  const latch = [];
  const judgements = [];
  const strays = [];
  const counts = { perfect: 0, good: 0, miss: 0 };
  let credit = 0, inputs = 0;
  let first = 0; // every note before this index is resolved

  const resolve = (note, kind, input, bonus = 0, reason = null) => {
    note.result = kind;
    counts[kind]++;
    credit += CREDIT[kind];
    const j = {
      id: note.id,
      time: note.time,
      kind,
      input: input?.t ?? null,
      at: input ? input.at : null,
      dt: input ? input.at - note.time : null,
      source: input?.source ?? null,
      meta: note.meta ?? null,
      payload: input?.payload ?? null,
      bonus,
      reason,
    };
    judgements.push(j);
    while (first < notes.length && notes[first].result) first++;
    return j;
  };

  /** Score, combo and max combo: the settled judgements and strays folded in time order (see the header). */
  const fold = () => {
    const until = first < notes.length ? notes[first].time - windows.catch : Infinity;
    const events = [];
    for (const j of judgements) events.push({ key: j.at ?? j.time, tie: j.time, kind: j.kind, bonus: j.bonus ?? 0 });
    for (const s of strays) events.push({ key: s.at, tie: Infinity, kind: 'stray', bonus: 0 });
    events.sort((a, b) => a.key - b.key || a.tie - b.tie);
    let score = 0, combo = 0, maxCombo = 0;
    for (const e of events) {
      if (e.key >= until) break;
      if (e.kind === 'miss' || e.kind === 'stray') combo = 0;
      else {
        score += POINTS[e.kind] * multiplier(combo) + (e.bonus || 0);
        combo++;
        maxCombo = Math.max(maxCombo, combo);
      }
    }
    return { score, combo, maxCombo };
  };

  const judgeOne = (input) => {
    const at = input.at;
    // The nearest pending target inside the catch window (an earlier one wins a tie).
    let best = null;
    for (let i = first; i < notes.length && notes[i].time - windows.catch <= at + 1e-9; i++) {
      const n = notes[i];
      if (n.result || Math.abs(at - n.time) > windows.catch + 1e-9) continue;
      if (!best || Math.abs(at - n.time) < Math.abs(at - best.time) - 1e-12) best = n;
    }
    if (best) {
      const timingKind = classify(at - best.time, windows);
      if (timingKind !== 'miss' && typeof accept === 'function') {
        const v = accept(best, input.payload);
        if (v === false || (v && typeof v === 'object' && v.hit === false)) {
          return resolve(best, 'miss', input, 0, (v && v.reason) || 'wrong-action');
        }
        const bonus = v && typeof v === 'object' && Number.isFinite(v.bonus) ? v.bonus : 0;
        return resolve(best, timingKind, input, bonus, null);
      }
      return resolve(best, timingKind, input, 0, null);
    }
    const s = { t: input.t, at, source: input.source ?? null };
    strays.push(s);
    return { kind: 'stray', ...s };
  };

  return {
    windows,
    /** { minGap (s, null with fewer than 2 targets), limit (2 x catch), tight (pairs closer than limit), pairs (first 8) } */
    spacing,
    get offset() { return offset; },
    /** Calibration in seconds (positive: the player's taps arrive late). Applies to inputs judged from now on. */
    setOffset(o) { offset = o; },
    /** Latch one input stamped on the audio clock. Nothing is judged until the next step. */
    press(t, source = 'key', payload = null) {
      inputs++;
      latch.push({ t, source, payload });
    },
    /** How many inputs wait in the latch. */
    get latched() { return latch.length; },
    /**
     * Judge the latched inputs (in stamp order) and finalise the targets no input can reach any more.
     * @param {number} now the audio-clock time of this step (same clock as the stamps)
     * @param {number} [wall] a monotonic wall clock in seconds (performance.now() / 1000); defaults to `now`
     * @returns {object[]} the judgements and strays this step made, in order
     */
    step(now, wall = now) {
      const made = [];
      const batch = latch.splice(0).sort((a, b) => a.t - b.t);
      for (const input of batch) made.push(judgeOne({ ...input, at: input.t - offset }));
      const horizon = now - offset - windows.catch - settle;
      for (let i = first; i < notes.length && notes[i].time < horizon; i++) {
        const n = notes[i];
        if (n.result) continue;
        n.expiring ??= wall;
        if (wall - n.expiring >= settleWall - 1e-9) made.push(resolve(n, 'miss', null));
      }
      return made;
    },
    /** Every target resolved. */
    get done() { return first >= notes.length; },
    /** The audio time after which `step` starts to resolve the last target (the round ends once `done`). */
    get settlesAt() { return notes.length ? notes[notes.length - 1].time + offset + windows.catch + settle : 0; },
    /** Plain-data result: safe to copy into a probe or save. */
    result() {
      const judged = counts.perfect + counts.good + counts.miss;
      const { score, combo, maxCombo } = fold();
      return {
        targets: notes.length,
        judged,
        inputs,
        counts: { ...counts },
        strays: strays.length,
        score,
        maxScore: maxScore(notes.length) + notes.reduce((s, n) => s + (n.bonusPoints || 0), 0),
        combo,
        maxCombo,
        accuracy: judged ? credit / judged : 0,
        offset,
        spacing: { minGap: spacing.minGap, limit: spacing.limit, tight: spacing.tight },
        judgements: judgements.map((j) => ({ ...j })),
      };
    },
  };
}
