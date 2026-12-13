// node --test src/play/core/  (the pure judge, clock sync and loop: no browser, no dependencies)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createJudge, classify, maxScore, multiplier, WINDOWS, SETTLE, POINTS } from './rhythm.mjs';
import { createFixedLoop, createSession } from './loop.mjs';

// 32 beats at 120 bpm starting at 10 s (beat i at 10 + 0.5 i).
const beats = (n = 32, start = 10, spb = 0.5) => Array.from({ length: n }, (_, i) => ({ id: i, time: start + i * spb }));
const END = 10 + 32 * 0.5 + 2;

/** Press each time, stepping once after each press, then step past the end. */
function run(targets, presses, { offset = 0 } = {}) {
  const j = createJudge({ targets, offset });
  for (const t of presses) { j.press(t); j.step(t + 0.001); }
  j.step(END + 10);
  j.step(END + 10, END + 11); // a second step, later in wall time, calls the silent targets missed
  return j.result();
}

test('a perfect run scores the maximum, every judgement perfect', () => {
  const t = beats();
  const r = run(t, t.map((x) => x.time));
  assert.equal(r.counts.perfect, 32);
  assert.equal(r.counts.good + r.counts.miss + r.strays, 0);
  assert.equal(r.score, maxScore(32));
  assert.equal(r.score, r.maxScore);
  assert.equal(r.accuracy, 1);
  assert.equal(r.maxCombo, 32);
});

test('no input scores 0: every target missed once the round settles', () => {
  const j = createJudge({ targets: beats() });
  j.step(10 + 31 * 0.5); // the last beat is now: nothing may be called missed before its window and the settle pass
  assert.equal(j.result().judged, 0); // the first step past the horizon only marks them
  j.step(10 + 31 * 0.5 + 0.1);
  // Only the beats more than catch + settle (450 ms) in the past are called missed: all but the last one.
  assert.equal(j.result().counts.miss, 31);
  j.step(END + 10);
  j.step(END + 10.2);
  const r = j.result();
  assert.equal(r.score, 0);
  assert.equal(r.counts.miss, 32);
  assert.equal(r.accuracy, 0);
  assert.equal(r.combo, 0);
  assert.ok(j.done);
});

test('known offsets land in the expected windows, including the exact edges', () => {
  const cases = [
    [0, 'perfect'], [0.02, 'perfect'], [-0.045, 'perfect'], [0.045, 'perfect'],
    [0.0451, 'good'], [-0.06, 'good'], [0.09, 'good'], [-0.09, 'good'],
    [0.0901, 'miss'], [-0.12, 'miss'], [0.15, 'miss'], [-0.15, 'miss'],
  ];
  for (const [dt, want] of cases) {
    const r = run(beats(1), [10 + dt]);
    assert.equal(r.judgements[0].kind, want, `dt ${dt}`);
    assert.ok(Math.abs(r.judgements[0].dt - dt) < 1e-9);
    assert.equal(r.strays, 0, `dt ${dt}`);
    assert.equal(classify(dt), want);
  }
  // Just outside the catch window: the input is a stray and the target is missed with no input.
  for (const dt of [0.1501, -0.1501]) {
    const r = run(beats(1), [10 + dt]);
    assert.equal(r.strays, 1, `dt ${dt}`);
    assert.equal(r.judgements[0].kind, 'miss');
    assert.equal(r.judgements[0].input, null);
  }
});

test('calibration: an input at t with offset o judges exactly like t - o with offset 0', () => {
  const t = beats();
  const o = 0.07;
  const presses = t.map((x, i) => x.time + o + ((i % 7) - 3) * 0.031); // a spread across every window
  const shifted = run(t, presses, { offset: o });
  const plain = run(t, presses.map((p) => p - o));
  assert.deepEqual(shifted.judgements.map((j) => [j.id, j.kind, +j.dt.toFixed(9)]), plain.judgements.map((j) => [j.id, j.kind, +j.dt.toFixed(9)]));
  assert.equal(shifted.score, plain.score);
  // And it matters: the same presses with no offset judge differently.
  assert.notDeepEqual(run(t, presses).judgements.map((j) => j.kind), plain.judgements.map((j) => j.kind));
  // A consistently 70 ms late player is all perfect once calibrated.
  assert.equal(run(t, t.map((x) => x.time + o), { offset: o }).counts.perfect, 32);
  assert.equal(run(t, t.map((x) => x.time + o)).counts.perfect, 0);
});

test('calibration also delays when a silent target is called missed', () => {
  const j = createJudge({ targets: beats(1), offset: 0.1 });
  j.step(10 + WINDOWS.catch + SETTLE + 0.05); // past the horizon with no offset, not with +100 ms
  assert.equal(j.result().judged, 0);
  j.press(10.1 + 0.01); // a late player's tap still lands
  j.step(10.2);
  assert.equal(j.result().judgements[0].kind, 'perfect');
});

test('one input cannot be judged against two targets', () => {
  // Two targets 100 ms apart, one press between them: it takes the nearer one only.
  const t = [{ id: 'a', time: 10 }, { id: 'b', time: 10.1 }];
  const r = run(t, [10.04]);
  assert.equal(r.judgements.filter((j) => j.input !== null).length, 1);
  assert.deepEqual(r.judgements.map((j) => [j.id, j.kind]).sort(), [['a', 'perfect'], ['b', 'miss']]);
  // Two presses on one target: the second is a stray (or takes the next target), never the same target again.
  const r2 = run(beats(2), [10, 10.01]);
  assert.equal(r2.judgements.filter((j) => j.id === 0).length, 1);
  assert.equal(r2.strays + r2.judgements.filter((j) => j.input !== null && j.id === 1).length, 1);
});

test('an input between targets is a stray, breaks the combo and takes nothing', () => {
  const t = beats(4);
  const r = run(t, [10, 10.5, 10.75, 11, 11.5]); // 10.75 is midway: 250 ms from both neighbours
  assert.equal(r.strays, 1);
  assert.equal(r.counts.perfect, 4);
  assert.equal(r.maxCombo, 2); // broken by the stray
  assert.equal(r.accuracy, 1); // strays do not count against accuracy
  assert.equal(r.score, 300 * 4); // two runs of 2 hits, all at x1
});

test('the nearest pending target wins, an earlier skipped one is missed', () => {
  const t = [{ id: 0, time: 10 }, { id: 1, time: 10.12 }];
  const r = run(t, [10.11]);
  assert.deepEqual(r.judgements.map((j) => [j.id, j.kind]), [[1, 'perfect'], [0, 'miss']]);
});

test('a later input still takes an earlier pending target inside its catch window; judging never misses another', () => {
  // 10.11 takes the nearer target (10.12). A later input at 10.13 is 130 ms from the skipped 10.0, inside its catch
  // window, so it takes it as a caught miss. An input at 10.2 (past 10.0's window) takes nothing and resolves
  // nothing: 10.0 stays pending until the settle pass calls it missed.
  const t = [{ id: 0, time: 10 }, { id: 1, time: 10.12 }];
  assert.deepEqual(run(t, [10.11, 10.13]).judgements.map((j) => [j.id, j.kind, j.input]), [[1, 'perfect', 10.11], [0, 'miss', 10.13]]);
  const j = createJudge({ targets: t });
  j.press(10.11);
  j.press(10.2);
  j.step(10.21);
  assert.deepEqual(j.result().judgements.map((x) => x.id), [1]);
  assert.equal(j.result().strays, 1);
  j.step(END + 10);
  j.step(END + 10, END + 11);
  assert.deepEqual(j.result().judgements.map((x) => [x.id, x.kind, x.input]), [[1, 'perfect', 10.11], [0, 'miss', null]]);
});

test('combo and accuracy math', () => {
  assert.equal(multiplier(0), 1);
  assert.equal(multiplier(7), 1);
  assert.equal(multiplier(8), 2);
  assert.equal(multiplier(23), 3);
  assert.equal(multiplier(24), 4);
  assert.equal(multiplier(1000), 4);
  assert.equal(maxScore(8), 8 * 300);
  assert.equal(maxScore(9), 8 * 300 + 600);
  assert.equal(maxScore(32), 300 * (8 * 1 + 8 * 2 + 8 * 3 + 8 * 4));
  // 10 perfect, 1 good, 1 miss, 2 perfect.
  const t = beats(14);
  const presses = t.map((x) => x.time);
  presses[10] += 0.07; // good
  presses.splice(11, 1); // miss target 11
  const r = run(t, presses);
  assert.deepEqual(r.counts, { perfect: 12, good: 1, miss: 1 });
  // hits 0..9 perfect: 8x300 + 2x600; hit 10 good at x2 (combo 10): 200; miss resets; 12, 13 perfect at x1.
  assert.equal(r.score, 8 * 300 + 2 * 600 + 2 * POINTS.good + 2 * 300);
  assert.equal(r.maxCombo, 11);
  assert.equal(r.combo, 2);
  assert.equal(r.accuracy, (12 + 0.5) / 14);
});

test('latched inputs are judged by stamp, not by when the step runs', () => {
  const t = beats();
  const presses = t.map((x, i) => x.time + ((i * 37) % 13 - 6) * 0.012);
  const results = [];
  // The same stamps consumed by steps at 30 Hz, 60 Hz, 144 Hz and an irregular, stalling schedule.
  for (const schedule of [1 / 30, 1 / 60, 1 / 144, 'irregular']) {
    const j = createJudge({ targets: t });
    let now = 9.5, k = 0, i = 0;
    while (now < END + 5) {
      const dt = schedule === 'irregular' ? [0.004, 0.2, 0.016, 0.05, 0.31][k++ % 5] : schedule;
      now += dt;
      while (i < presses.length && presses[i] <= now) j.press(presses[i++]); // delivered when the event fires
      j.step(now);
    }
    results.push(j.result().judgements.map((x) => [x.id, x.kind, +x.dt.toFixed(9)]));
  }
  for (const r of results.slice(1)) assert.deepEqual(r, results[0]);
});

test('a late-delivered input inside its window is not beaten by the miss pass', () => {
  // The step runs at 10.2 before the input stamped 10.03 arrives (a busy main thread delivers it at 10.25).
  const j = createJudge({ targets: beats(1) });
  j.step(10.2);
  j.step(10.25 - 0.001);
  j.press(10.03);
  j.step(10.25);
  assert.equal(j.result().judgements[0].kind, 'perfect');
});

test('after a stall, inputs queued during it are judged before any target is called missed', () => {
  // The audio clock moves 1.2 s between two steps (a stalled main thread, or a clock reading that jumps ahead).
  // The first step after the stall sees three beats past the horizon but calls none missed; the inputs stamped on
  // them arrive (events and timers queued during the stall) and the next step, 16 ms later, judges them perfect.
  const j = createJudge({ targets: beats(4) });
  j.press(10);
  j.step(10.01, 100);
  j.step(11.21 + 0.45, 100.016); // the stall: beats 1 and 2 (10.5, 11.0) are past the horizon
  assert.equal(j.result().judged, 1);
  j.press(10.5);
  j.press(11.0);
  j.step(11.7, 100.032);
  assert.deepEqual(j.result().judgements.map((x) => x.kind), ['perfect', 'perfect', 'perfect']);
  // Without an input a marked target is called missed once 0.1 s of wall time has passed.
  j.step(12.5, 100.2);
  j.step(12.5, 100.31);
  assert.deepEqual(j.result().counts, { perfect: 3, good: 0, miss: 1 });
});

test('inputs latched out of order are judged in stamp order', () => {
  const j = createJudge({ targets: beats(2) });
  j.press(10.5);
  j.press(10);
  j.step(10.6);
  assert.deepEqual(j.result().judgements.map((x) => [x.id, x.kind]), [[0, 'perfect'], [1, 'perfect']]);
});

/** Comparable form of a result: everything but the order judgements were made in. */
const settled = (r) => ({ ...r, judgements: r.judgements.map((x) => [x.id, x.kind, x.dt == null ? null : +x.dt.toFixed(9), x.source]).sort((a, b) => a[0] - b[0]) });

test('an earlier-stamped input arriving in a later step is not lost (inputs across steps)', () => {
  // The later-stamped press is judged first; the earlier one arrives one step later. Both are perfect, and the
  // whole result (score, combo, max combo, accuracy) equals the one the same presses give in a single batch.
  const split = createJudge({ targets: beats(2) });
  split.press(10.5);
  split.step(10.51);
  split.press(10.0);
  split.step(10.52);
  split.step(END + 10);
  split.step(END + 10, END + 11);
  const batch = createJudge({ targets: beats(2) });
  batch.press(10.5);
  batch.press(10.0);
  batch.step(10.52);
  batch.step(END + 10);
  batch.step(END + 10, END + 11);
  assert.deepEqual(split.result().judgements.map((x) => [x.id, x.kind]).sort(), [[0, 'perfect'], [1, 'perfect']]);
  assert.equal(split.result().strays, 0);
  assert.deepEqual(settled(split.result()), settled(batch.result()));
});

test('score and combo do not depend on how inputs are split across steps (one target per catch window)', () => {
  // Inputs around every beat (each inside one target's catch window only) plus strays midway between beats,
  // delivered in many random step partitions and arrival orders: the settled result is always the same.
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const t = beats();
  const presses = [];
  t.forEach((x, i) => { if (i % 5 !== 3) presses.push(x.time + (rand() - 0.5) * 0.26); });
  presses.push(10.25 + 0.5 * 6, 10.25 + 0.5 * 17); // two strays
  const once = (order, cuts) => {
    const j = createJudge({ targets: t });
    let k = 0;
    for (const n of cuts) {
      for (const p of order.slice(k, k + n)) j.press(p);
      k += n;
      j.step(10 + 0.01 * k);
    }
    j.step(END + 10);
    j.step(END + 10, END + 11);
    return settled(j.result());
  };
  const reference = once([...presses].sort((a, b) => a - b), [presses.length]);
  assert.ok(reference.counts.miss > 0 && reference.strays === 2 && reference.counts.perfect > 0);
  for (let trial = 0; trial < 200; trial++) {
    const order = [...presses].sort(() => rand() - 0.5);
    const cuts = [];
    for (let left = order.length; left > 0;) { const n = 1 + Math.floor(rand() * Math.min(left, 6)); cuts.push(n); left -= n; }
    assert.deepEqual(once(order, cuts), reference, `trial ${trial}`);
  }
});

test('the judge flags targets closer together than two catch windows (where the step-split guarantee stops)', () => {
  // Quarter notes at 120 bpm (500 ms) and at 200 bpm (300 ms, exactly two catch windows): none flagged.
  for (const spb of [0.5, 60 / 200]) {
    const j = createJudge({ targets: beats(16, 10, spb) });
    assert.equal(j.spacing.tight, 0, `spb ${spb}`);
    assert.equal(j.result().spacing.tight, 0);
    assert.ok(Math.abs(j.spacing.minGap - spb) < 1e-9);
    assert.equal(j.spacing.limit, 2 * WINDOWS.catch);
  }
  // Eighths at 108 bpm are 278 ms apart: every neighbouring pair is flagged, in the judge and in its result.
  const eighths = createJudge({ targets: beats(16, 10, 30 / 108) });
  assert.equal(eighths.spacing.tight, 15);
  assert.deepEqual(eighths.result().spacing, { minGap: eighths.spacing.minGap, limit: 0.3, tight: 15 });
  assert.deepEqual(eighths.spacing.pairs[0].a, 0);
  assert.deepEqual(eighths.spacing.pairs[0].b, 1);
  // One close pair among wide ones, given out of order: only that pair.
  const one = createJudge({ targets: [{ id: 'c', time: 12 }, { id: 'a', time: 10 }, { id: 'b', time: 10.2 }] });
  assert.equal(one.spacing.tight, 1);
  assert.deepEqual([one.spacing.pairs[0].a, one.spacing.pairs[0].b], ['a', 'b']);
  assert.ok(Math.abs(one.spacing.minGap - 0.2) < 1e-9);
  // No targets, one target: nothing to flag.
  assert.deepEqual(createJudge({ targets: [] }).result().spacing, { minGap: null, limit: 0.3, tight: 0 });
  assert.equal(createJudge({ targets: [{ time: 1 }] }).spacing.tight, 0);
});

test('the fixed loop: a 144 Hz display over a 60 Hz step runs no step on most frames; a stall is capped', () => {
  const loop = createFixedLoop({ step: 1 / 60 });
  let none = 0;
  for (let i = 0; i < 144; i++) if (loop.advance(1 / 144, () => {}) === 0) none++;
  assert.ok(none >= 80, `${none}`);
  assert.equal(loop.advance(10, () => {}), 5);
});

test('the session judges a press made on a frame that runs no step at the next step', () => {
  const j = createJudge({ targets: beats(1) });
  let clock = 9.9;
  const s = createSession({ step: 1 / 60, onStep: () => j.step(clock) });
  s.frameUpdate(1 / 60); // one step
  j.press(10.001);
  clock = 10.005;
  const ran = s.loop.advance(0, () => {}); // a frame with no step: nothing judged yet
  assert.equal(ran, 0);
  assert.equal(j.result().judged, 0);
  s.frameUpdate(1 / 60);
  assert.equal(j.result().judgements[0].kind, 'perfect');
  s.paused = true;
  j.press(10.5);
  s.frameUpdate(1);
  assert.equal(j.latched, 1); // paused: no step, the latch waits
});

test('backward compatibility: omitted accept, bonusPoints and meta keep defaults', () => {
  const r = run(beats(3), [10, 10.5]);
  assert.equal(r.maxScore, maxScore(3));
  assert.equal(r.score, 600);
  for (const j of r.judgements) {
    assert.equal(j.meta, null);
    assert.equal(j.payload, null);
    assert.equal(j.bonus, 0);
    assert.equal(j.reason, null);
  }
});

test('accept turns wrong-lane, wrong-bell and wrong-slant hits into misses that break combo', () => {
  const targets = [
    { id: 0, time: 10.0, meta: { lane: 0 } },
    { id: 1, time: 10.5, meta: { bell: 'C4' } },
    { id: 2, time: 11.0, meta: { slant: 'left' } },
    { id: 3, time: 11.5, meta: { lane: 2 } },
  ];
  const j = createJudge({
    targets,
    accept: (note, payload) => {
      if (note.meta.lane != null) return payload?.lane === note.meta.lane;
      if (note.meta.bell != null) return payload?.bell === note.meta.bell ? true : { hit: false, reason: 'wrong-bell' };
      if (note.meta.slant != null) return payload?.slant === note.meta.slant ? true : { hit: false };
      return true;
    },
  });
  j.press(10.0, 'key', { lane: 0 });         // perfect
  j.press(10.5, 'key', { bell: 'G4' });      // wrong bell -> miss ('wrong-bell')
  j.press(11.0, 'key', { slant: 'right' });  // wrong slant -> miss ('wrong-action')
  j.press(11.5, 'key', { lane: 2 });         // perfect
  j.step(12.5);
  j.step(13.0, 13.5);
  const r = j.result();
  assert.deepEqual(r.counts, { perfect: 2, good: 0, miss: 2 });
  assert.equal(r.strays, 0);
  assert.equal(r.maxCombo, 1);
  assert.equal(r.combo, 1);
  assert.equal(r.score, 600);
  assert.deepEqual(r.judgements[0].meta, { lane: 0 });
  assert.deepEqual(r.judgements[0].payload, { lane: 0 });
  assert.equal(r.judgements[0].reason, null);
  assert.equal(r.judgements[1].kind, 'miss');
  assert.equal(r.judgements[1].reason, 'wrong-bell');
  assert.equal(r.judgements[2].kind, 'miss');
  assert.equal(r.judgements[2].reason, 'wrong-action');
  assert.equal(r.judgements[3].kind, 'perfect');
});

test('bonusPoints and accept bonus fold into score and maxScore', () => {
  const targets = [
    { id: 0, time: 10.0, bonusPoints: 150, meta: { accented: true } },
    { id: 1, time: 10.5, bonusPoints: 0, meta: { accented: false } },
    { id: 2, time: 11.0, bonusPoints: 200, meta: { accented: true } },
  ];
  const j = createJudge({
    targets,
    accept: (note, payload) => {
      if (note.meta.accented && payload?.roll) return { hit: true, bonus: note.bonusPoints };
      return true;
    },
  });
  j.press(10.0, 'key', { roll: true });   // perfect 300 + 150 bonus
  j.press(10.5, 'key', { roll: false });  // perfect 300
  j.press(11.06, 'key', { roll: true });  // good 100 + 200 bonus
  j.step(12.0);
  j.step(12.5, 13.0);
  const r = j.result();
  assert.equal(r.maxScore, maxScore(3) + 350);
  assert.equal(r.score, 300 + 150 + 300 + 100 + 200);
  assert.deepEqual(r.judgements.map((x) => x.bonus), [150, 0, 200]);
});

test('calibration offset shift invariance with accept and bonusPoints', () => {
  const targets = beats(8).map((b, i) => ({ ...b, bonusPoints: i % 2 === 0 ? 100 : 0, meta: { lane: i % 3 } }));
  const accept = (note, payload) => {
    if (payload?.lane !== note.meta.lane) return false;
    return { hit: true, bonus: payload?.boost ? note.bonusPoints : 0 };
  };
  const o = 0.065;
  const inputs = targets.map((t, i) => ({
    t: t.time + o + ((i % 5) - 2) * 0.025,
    payload: { lane: i === 3 ? (t.meta.lane + 1) % 3 : t.meta.lane, boost: i % 2 === 0 },
  }));
  const runWith = (offset, list) => {
    const j = createJudge({ targets, offset, accept });
    for (const p of list) { j.press(p.t, 'key', p.payload); j.step(p.t + 0.001); }
    j.step(END + 10);
    j.step(END + 10, END + 11);
    return j.result();
  };
  const shifted = runWith(o, inputs);
  const plain = runWith(0, inputs.map((p) => ({ ...p, t: p.t - o })));
  assert.equal(shifted.score, plain.score);
  assert.equal(shifted.maxScore, plain.maxScore);
  assert.equal(shifted.maxCombo, plain.maxCombo);
  assert.deepEqual(
    shifted.judgements.map((x) => [x.id, x.kind, +x.dt.toFixed(9), x.bonus, x.reason]),
    plain.judgements.map((x) => [x.id, x.kind, +x.dt.toFixed(9), x.bonus, x.reason]),
  );
});

test('step-split invariance with accept and bonus', () => {
  let seed = 19;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const targets = beats(16).map((b, i) => ({ ...b, bonusPoints: i % 3 === 0 ? 120 : 0, meta: { lane: i % 4 } }));
  const accept = (note, payload) => {
    if (payload?.lane !== note.meta.lane) return { hit: false, reason: 'wrong-lane' };
    return { hit: true, bonus: payload?.roll ? note.bonusPoints : 0 };
  };
  const presses = [];
  targets.forEach((x, i) => {
    if (i % 6 !== 4) {
      presses.push({
        t: x.time + (rand() - 0.5) * 0.16,
        payload: { lane: i % 5 === 1 ? (x.meta.lane + 1) % 4 : x.meta.lane, roll: i % 3 === 0 },
      });
    }
  });
  const norm = (r) => ({
    ...r,
    judgements: r.judgements
      .map((x) => [x.id, x.kind, x.dt == null ? null : +x.dt.toFixed(9), x.bonus, x.reason])
      .sort((a, b) => a[0] - b[0]),
  });
  const once = (order, cuts) => {
    const j = createJudge({ targets, accept });
    let k = 0;
    for (const n of cuts) {
      for (const p of order.slice(k, k + n)) j.press(p.t, 'key', p.payload);
      k += n;
      j.step(10 + 0.01 * k);
    }
    j.step(END + 10);
    j.step(END + 10, END + 11);
    return norm(j.result());
  };
  const reference = once([...presses].sort((a, b) => a.t - b.t), [presses.length]);
  assert.ok(reference.counts.miss > 0 && reference.counts.perfect > 0);
  for (let trial = 0; trial < 100; trial++) {
    const order = [...presses].sort(() => rand() - 0.5);
    const cuts = [];
    for (let left = order.length; left > 0;) { const n = 1 + Math.floor(rand() * Math.min(left, 5)); cuts.push(n); left -= n; }
    assert.deepEqual(once(order, cuts), reference, `trial ${trial}`);
  }
});
