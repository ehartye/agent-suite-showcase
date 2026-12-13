import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createClockSync, readHeard, CLOCK_DEFAULTS } from './clock.mjs';
import { classifyRenderer, consoleGate, frameStats, isReady } from './loop.mjs';

test('readHeard is currentTime minus the base and output latencies, paired with the wall time', () => {
  const ctx = { currentTime: 5, baseLatency: 0.01, outputLatency: 0.05, getOutputTimestamp: () => ({ contextTime: 4.97, performanceTime: 1230 }) };
  assert.deepEqual(readHeard(ctx, 1234), { perf: 1234, audio: 5 - (0.01 + 0.05), latency: 0.01 + 0.05, via: 'currentTime-latency' });
  delete ctx.outputLatency; // a browser without it
  assert.equal(readHeard(ctx, 1).audio, 5 - 0.01);
  assert.equal(readHeard(ctx, 1).latency, 0.01);
});

test('the sync keeps the upper envelope of a clock that advances in chunks', () => {
  // True relation: audio = wall/1000 - 100. The context clock only moves every 10 ms (Firefox-like), so readings lag.
  const sync = createClockSync({ windowMs: 1000 });
  for (let wall = 100000; wall < 101000; wall += 1.3) {
    const chunk = Math.floor(wall / 10) * 10;
    sync.add(wall, chunk / 1000 - 100);
  }
  const truth = 100999 / 1000 - 100;
  assert.ok(Math.abs(sync.toAudio(100999) - truth) < 0.0015, `${sync.toAudio(100999) - truth}`);
  // A single latest reading would be up to a chunk late; the envelope is not.
  const latestOnly = Math.floor(100999 / 10) * 10 / 1000 - 100;
  assert.ok(Math.abs(latestOnly - truth) > 0.008);
});

test('old readings leave the window and reset forgets everything', () => {
  const sync = createClockSync({ windowMs: 1000 });
  sync.add(0, 5); // offset 5
  sync.add(2000, 2 + 1); // offset 1, the first reading is now out of the window
  assert.equal(sync.size, 1);
  assert.equal(sync.offset, 1);
  sync.reset();
  assert.equal(sync.toAudio(3000), null);
});

test('the sliding maximum matches a brute-force maximum over the window', () => {
  const sync = createClockSync({ windowMs: 50, settleAdvances: 0 }); // the envelope from the first reading
  const all = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let w = 0; w < 5000; w += rnd() * 3) {
    const audio = w / 1000 + 2 - rnd() * 0.01;
    sync.add(w, audio);
    all.push({ w, off: audio - w / 1000 });
    const brute = Math.max(...all.filter((r) => r.w >= w - 50).map((r) => r.off));
    assert.equal(sync.offset, brute);
  }
});

test('event stamps do not depend on when the handler runs', () => {
  const sync = createClockSync();
  for (let w = 0; w <= 1000; w += 16) sync.add(w, w / 1000 + 3);
  // An event that happened at 500 ms maps to 3.5 s whether the handler runs 1 ms or 300 ms later.
  assert.equal(sync.toAudio(500), 3.5);
  sync.add(1300, 4.3);
  assert.equal(sync.toAudio(500), 3.5);
});

test('renderer classification, ready and console gate', () => {
  assert.equal(classifyRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'software');
  assert.equal(classifyRenderer('llvmpipe (LLVM 15.0.7, 256 bits)'), 'software');
  assert.equal(classifyRenderer('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'software');
  assert.equal(classifyRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Ti Laptop GPU (0x00002F58) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'hardware');
  assert.equal(classifyRenderer(''), 'unknown');
  // Masked or sanitised strings name no real device, so they cannot be called hardware: Chromium's plain RENDERER,
  // Firefox's plain RENDERER (and its sanitised bucket, the default for every page), Safari's masked string.
  for (const masked of ['WebKit WebGL', 'webkit webgl', 'WebKit', 'Mozilla', 'Apple GPU', 'Generic Renderer',
    'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar',
    'ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0 ps_5_0), or similar']) {
    assert.equal(classifyRenderer(masked), 'masked', masked);
  }
  // A software rasteriser stays software even when sanitised; a real device string with "similar" in it is not masked.
  assert.equal(classifyRenderer('llvmpipe, or similar'), 'software');
  assert.equal(classifyRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Ti Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11-32.0.16.1091)'), 'hardware');
  assert.equal(classifyRenderer('Similar Corp GPU 3000'), 'hardware');
  assert.equal(isReady({ assembled: true, backend: 'webgl2', framesDrawn: 1 }), false);
  assert.equal(isReady({ assembled: false, backend: 'webgl2', framesDrawn: 5 }), false);
  assert.equal(isReady({ assembled: true, backend: 'unknown', framesDrawn: 5 }), false);
  assert.equal(isReady({ assembled: true, backend: 'webgl2', framesDrawn: 2 }), true);
  assert.deepEqual(consoleGate(['THREE.Clock: This module has been deprecated', 'boom'], ['THREE.Clock: This module has been deprecated']), ['boom']);
  assert.deepEqual(frameStats([16, 17, 15, 40]), { n: 4, p50: 17, p95: 40, max: 40 });
});

// ---------------------------------------------------------------- the clock does not lead after a start, resume or stall
// The bound on how far a stamp may sit after the raw clock read at the event: the quantity play-check gates in the
// browser at 15 ms (CLOCK_LEAD_MS there, where every run measured at most 12.0 ms). The replay's tail is wider than
// the browser's: the recorder (scripts/clock-record.mjs) sees each change of currentTime on a timer that fires every
// 1-4 ms, so a recorded change is up to ~4 ms late, and Firefox's timestamps are whole ms; a replayed raw reading
// therefore lags more than a real one. Replaying these recordings, steady running (300-1200 ms) gave p99 13.5-15.1 ms
// and max 14.0-17.3 ms with the old sync and the new one alike, so a 15 ms bound would fail a correct stamp here and
// the unit bound is 20 ms. The leads it exists to catch were 30-48 ms (resume) and 200-254 ms (start).
const LEAD_BOUND = 0.02;
const REC = JSON.parse(readFileSync(new URL('./clock-recordings.json', import.meta.url), 'utf8'));

/** The recorded clock at wall time p: the last recorded change at or before p (null before the first). */
const clockAt = (rows, p) => {
  let r = null;
  for (const row of rows) { if (row[0] <= p) r = row; else break; }
  return r && { currentTime: r[1], baseLatency: r[2], outputLatency: r[3], state: r[4] };
};

/**
 * Replays a recorded window the way the page reads it: the fixed step reads the clock every `readMs`, and every
 * `eventMs` an event happens whose handler runs `handlerMs` later. The raw reading is taken just before the page's
 * handler (play-check's capture listener) and moved back to the event; the page reads once more, then stamps the
 * event through the sync. Returns every event's stamp minus that raw reading, in seconds, with the wall time.
 */
function replay(rows, { readMs = 1000 / 60, eventMs = 5, handlerMs = 1.5, sync = createClockSync() } = {}) {
  const start = rows.find((r) => r[4] === 'running')[0];
  const end = rows.at(-1)[0];
  const read = (p) => {
    const c = clockAt(rows, p);
    if (c?.state !== 'running') return null;
    const r = readHeard(c, p);
    sync.add(r.perf, r.audio, r.via, r.latency);
    return r;
  };
  const leads = [];
  let nextRead = start, nextEvent = start;
  while (Math.min(nextRead, nextEvent) <= end) {
    if (nextRead <= nextEvent) { read(nextRead); nextRead += readMs; continue; }
    const e = nextEvent, h = e + handlerMs;
    nextEvent += eventMs;
    const c = clockAt(rows, h - 0.05);
    if (c?.state !== 'running') continue;
    const raw = readHeard(c, h - 0.05).audio - (h - 0.05 - e) / 1000;
    if (!read(h)) continue;
    leads.push({ at: e - start, lead: sync.toAudio(e) - raw });
  }
  return { leads, sync };
}

const worst = (leads) => leads.reduce((m, l) => (l.lead > m.lead ? l : m), { lead: -Infinity });

for (const [browser, label] of [['chromium', 'start'], ['chromium', 'resume-hidden-0'], ['firefox', 'start'], ['firefox', 'resume-hidden-0']]) {
  test(`recorded ${browser} ${label}: stamps never lead the raw clock read at the event by more than 20 ms`, () => {
    const rows = REC[browser].find((w) => w.label === label).rows;
    for (const readMs of [1000 / 60, 4, 0.5, 70]) {
      const { leads } = replay(rows, { readMs });
      assert.ok(leads.length > 100, `${leads.length} events`);
      const w = worst(leads);
      assert.ok(w.lead <= LEAD_BOUND, `reads every ${readMs} ms: lead ${(w.lead * 1000).toFixed(2)} ms at ${w.at.toFixed(1)} ms`);
      // and never far behind it either (a stamp behind the raw clock would be a stamp too early)
      const behind = Math.min(...leads.map((l) => l.lead));
      assert.ok(behind >= -0.002, `reads every ${readMs} ms: ${(behind * 1000).toFixed(2)} ms behind the raw clock`);
    }
  });
}

test('recorded Chromium start: the clock is frozen ~200 ms while running, then outputLatency steps 0 -> 0.048 s', () => {
  // What the replay above is up against (so the recording keeps exercising it).
  const rows = REC.chromium.find((w) => w.label === 'start').rows.filter((r) => r[4] === 'running');
  const frozenFor = rows.find((r) => r[1] > rows[0][1])[0] - rows[0][0];
  assert.ok(frozenFor > 150, `frozen ${frozenFor} ms`);
  const lats = [...new Set(rows.map((r) => r[3]))];
  assert.ok(lats[0] === 0 && lats.at(-1) >= 0.04 && lats.length >= 3, JSON.stringify(lats));
  const off = (r) => r[1] - r[2] - r[3] - r[0] / 1000;
  assert.ok(off(rows[0]) - off(rows.at(-1)) > 0.15, `offset fell ${((off(rows[0]) - off(rows.at(-1))) * 1000).toFixed(1)} ms`);
  const { sync } = replay(REC.chromium.find((w) => w.label === 'start').rows);
  assert.equal(sync.mode, 'envelope');
  assert.ok(sync.counts.latencyResets >= 3, JSON.stringify(sync.counts));
});

/**
 * A synthetic stepped clock with a known truth: heard(t) = t/1000 - 5. currentTime moves at corner times only, to
 * the true value at the nominal corner, reported up to `jitterMs` late; the chunk is `chunkMs`, and every
 * `bigEvery`-th chunk is `bigMs` long (Firefox's 100 ms steps). `stall` freezes the clock from `at` for `ms` and the
 * clock then continues `ms` behind (a device glitch that lost time).
 */
function steppedClock({ chunkMs = 10, bigEvery = 7, bigMs = 100, jitterMs = 2, untilMs = 6000, seed = 3, stall = null } = {}) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const corners = []; // [reported at (ms), heard value (s)]
  let lost = 0;
  for (let t = 1000, k = 0; t < untilMs; k++) {
    if (stall && t >= stall.at && lost === 0) { t += stall.ms; lost = stall.ms; continue; }
    corners.push([t + rnd() * jitterMs, (t - lost) / 1000 - 5 + 1]);
    t += bigEvery && k % bigEvery === bigEvery - 1 ? bigMs : chunkMs;
  }
  corners.sort((a, b) => a[0] - b[0]);
  const heardAt = (p) => { let v = null; for (const c of corners) { if (c[0] <= p) v = c[1]; else break; } return v; };
  const truth = (p) => (stall && p >= stall.at ? (p < stall.at + stall.ms ? stall.at / 1000 : (p - stall.ms) / 1000) : p / 1000) - 5 + 1;
  return { heardAt, truth, first: corners[0][0], last: corners.at(-1)[0] };
}

test('Firefox-style stepped clock (10 ms chunks and 100 ms steps): no drop fires, stamps never lead the true clock', () => {
  for (const [name, readMs] of [['60 Hz steps (phase-locked to the 100 ms step)', 1000 / 60], ['an inject timer', 4], ['a starved page', 130], ['a 70 ms burn', 70]]) {
    const clock = steppedClock();
    const sync = createClockSync();
    let maxLead = -Infinity, maxLag = 0;
    for (let p = clock.first; p < clock.last; p += readMs) {
      sync.add(p, clock.heardAt(p), null, 0.022);
      const e = p - 1; // an event 1 ms before this read
      const lead = sync.toAudio(e) - clock.truth(e);
      maxLead = Math.max(maxLead, lead);
      if (p > clock.first + 1000 && readMs < 20) maxLag = Math.max(maxLag, -lead);
    }
    assert.equal(sync.counts.drops, 0, `${name}: drops ${sync.counts.drops}`);
    assert.ok(maxLead <= 0.0005, `${name}: led the true clock by ${(maxLead * 1000).toFixed(2)} ms`);
    // With dense reads the envelope finds the corners: within the corner jitter (2 ms) and the read phase (3.3 ms) of the truth.
    assert.ok(maxLag <= 0.005, `${name}: lagged ${(maxLag * 1000).toFixed(2)} ms`);
  }
});

test('a stall that loses time: the lead is gone within a few clock advances after the clock moves again', () => {
  for (const ms of [40, 300]) {
    const clock = steppedClock({ bigEvery: 0, stall: { at: 3000, ms } });
    const sync = createClockSync();
    let during = -Infinity, after = -Infinity;
    for (let p = clock.first; p < clock.last; p += 1000 / 60) {
      sync.add(p, clock.heardAt(p), null, 0.04);
      const lead = sync.toAudio(p - 1) - clock.truth(p - 1);
      if (p - 1 >= 3000 && p - 1 < 3000 + ms) during = Math.max(during, lead);
      // after: from the second step after the clock moves again (two advances, dropCount)
      if (p - 1 >= 3000 + ms + 2 * (1000 / 60)) after = Math.max(after, lead);
    }
    assert.ok(sync.counts.drops >= 1, `stall ${ms} ms: drops ${sync.counts.drops}`);
    assert.ok(after <= LEAD_BOUND, `stall ${ms} ms: led by ${(after * 1000).toFixed(2)} ms after it`);
    // During the stall a stamp extrapolates until the stall is recognised (stallMs), never more than that.
    assert.ok(during <= (CLOCK_DEFAULTS.stallMs + 20) / 1000, `stall ${ms} ms: led by ${(during * 1000).toFixed(2)} ms during it`);
  }
});

test('a running clock whose readings stop advancing for longer than stallMs is taken for a stall (the stated limit)', () => {
  // 10 ms chunks with one 130 or 150 ms step, read every 4 ms. Up to stallMs (120 ms) after the last advance the
  // envelope extrapolates (on time); after that, until the clock moves again, events map through the latest reading
  // and come out up to the step early; then three advances later the envelope is back.
  for (const big of [130, 150]) {
    const clock = steppedClock({ bigEvery: 0, jitterMs: 0 });
    const heard = (p) => (p >= 3000 && p < 3000 + big ? clock.heardAt(3000) : clock.heardAt(p));
    const sync = createClockSync();
    let worstInside = 0, worstOutside = 0;
    for (let p = clock.first; p < clock.last; p += 4) {
      sync.add(p, heard(p), null, 0.04);
      const err = sync.toAudio(p) - clock.truth(p); // negative: early
      if (p >= 3000 + CLOCK_DEFAULTS.stallMs + 4 && p < 3000 + big) worstInside = Math.min(worstInside, err);
      else if (p > 1100) worstOutside = Math.min(worstOutside, err);
      assert.ok(err <= 0.0005, `step ${big} ms: led by ${(err * 1000).toFixed(2)} ms at ${p}`);
    }
    assert.equal(sync.counts.stalls, 1, `step ${big} ms`);
    assert.equal(sync.counts.drops, 0, `step ${big} ms`);
    assert.ok(worstInside < -0.1 && worstInside >= -(big + 10) / 1000, `step ${big} ms: ${(worstInside * 1000).toFixed(1)} ms early inside`);
    assert.ok(worstOutside >= -0.011, `step ${big} ms: ${(worstOutside * 1000).toFixed(1)} ms early outside the stall window`);
  }
});

test('no outputLatency (undefined, or 0 for good): the sync still settles and never returns null after a reading', () => {
  for (const ctx of [{ baseLatency: 0.01 }, { baseLatency: 0.01, outputLatency: 0 }, {}]) {
    const sync = createClockSync();
    for (let p = 1000; p < 2000; p += 1000 / 60) {
      ctx.currentTime = Math.floor((p - 1000) / 10) * 0.01; // 10 ms chunks
      const r = readHeard(ctx, p);
      sync.add(r.perf, r.audio, r.via, r.latency);
      assert.notEqual(sync.toAudio(p), null);
    }
    assert.equal(sync.mode, 'envelope', JSON.stringify(ctx));
    assert.equal(sync.counts.latencyResets, 0);
  }
});

test('a latency change forgets the readings held: an old reading cannot lead by the change', () => {
  const sync = createClockSync();
  for (let p = 0; p < 500; p += 10) sync.add(p, p / 1000 + 2, null, 0.01); // offset 2 s, latency 10 ms
  assert.equal(sync.mode, 'envelope');
  // outputLatency appears: the heard clock is now 40 ms behind.
  sync.add(510, 0.51 + 2 - 0.04, null, 0.05);
  assert.equal(sync.counts.latencyResets, 1);
  assert.equal(sync.mode, 'latest');
  assert.ok(Math.abs(sync.toAudio(510) - (0.51 + 2 - 0.04)) < 1e-9);
});
