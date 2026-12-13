// Event time to audio time. Pure: it touches only the objects passed in, so node tests drive it with plain data.
//
// What an input is stamped with: the AudioContext time of the sound leaving the speakers at the moment of the event
// (the "heard" time). A player who taps exactly as they hear a note scheduled at context time T is stamped T, so the
// judge compares like with like. Output latency is therefore inside the mapping, not in the player's calibration.
//
// How: the heard time now is `currentTime - baseLatency - outputLatency` (the Web Audio spec's own definitions),
// paired with `performance.now()`, in every browser. `getOutputTimestamp()` is not used: Chromium's agrees with this
// formula, but Firefox's pairs currentTime - outputLatency with performance.now() - outputLatency, which cancels the
// latency; its stamps came out 39 ms (its outputLatency) later than the formula's.
//
// A reading is not smooth: `currentTime` moves in chunks (Chromium and Firefox both about every 9 ms here, Firefox up
// to 100 ms seen), so while the clock runs steadily a reading lags the true clock by up to one chunk. In steady
// running the sync keeps the upper envelope of (audio time - wall time) over the last second of readings, the
// closest to the true clock. But the clock does not always run steadily, and then an old high reading leads the
// clock. Recorded in Chromium (clock-recordings.json, replayed by clock.test.mjs):
//   - at the context's start `currentTime` stays frozen for about 230 ms while the state is already "running", then
//     `outputLatency` steps 0 -> 0.032 -> 0.040 -> 0.048 s within 35 ms: the old 1 s envelope kept the first reading
//     and stamped presses 215-250 ms late (after the true clock) for a second;
//   - after every resume (hidden tab, Pause) `outputLatency` steps 0 -> 0.032 -> 0.040 s within 15 ms: the envelope
//     kept a 30-40 ms high reading for a second.
// So the sync also:
//   1. forgets every reading when baseLatency + outputLatency changes (the relation itself changed);
//   2. is "unsettled" until the clock has advanced `settleAdvances` times since it last forgot (and while it has not
//      advanced for `stallMs`, a stall): then an event maps through the latest reading alone, which can lag the true
//      clock by a chunk but cannot lead it the way an old reading does;
//   3. detects a drop (a stall that lost time): when the clock advances between two readings at p0 and p1 with value
//      a, the true clock reached a somewhere in (p0, p1], so the true offset is at most a - p0. If the envelope sits
//      more than `dropTolMs` above that bound on `dropCount` advances in a row, it is stale and is replaced by those
//      readings. The bound uses the time between readings, so it never fires on a slow but continuous clock (Firefox's
//      100 ms steps read by 60 Hz or sparser steps): only a clock that lost time trips it. `dropTolMs` covers the
//      jitter of the chunk corners (measured up to about 10 ms in both browsers).
// What is left: during a stall shorter than `stallMs`, and for the `dropCount` advances after a drop, stamps can
// still lead by the time the clock lost; after a latency change, at most the change (8-16 ms in Chromium's ramp) for
// the few ms before it is read. The other way: a clock that keeps running but whose readings stop advancing for
// longer than `stallMs` is taken for a stall, and events until it advances again map through the latest reading, up
// to the step early (the unit test pins 130 and 150 ms steps). Firefox's slow steps are main-thread updates: its
// currentTime holds still inside one task and catches up at the next (measured here with busy tasks of 50-400 ms),
// so two of the page's reads in different tasks always see it advance; play-check reports `stalls` (0 in
// every local run, Chromium and Firefox, hardware and SwiftShader).
// An event's `timeStamp` (same time base as `performance.now()`) plus the offset is its stamp; how late the handler
// runs does not change it (the handler reads the clock once more first, so the latest reading is never older than
// the event).
// Measured: real Space presses 0.25-1.15 s after Start and after 4 hidden-tab and 2 Pause resumes, stamp minus the raw
// clock read before the page's handler (two runs a browser): Chromium -0.3 to 10.0 ms, Firefox 0.0 to 11.3 ms; with
// the old 1 s envelope alone, Chromium 214-217 ms after Start and 37-46 ms after one resume. play-check gates every
// segment's maximum at 15 ms (scripts/play-check.mjs, CLOCK_LEAD_MS); its runs since measured at most 11.4 ms
// (Chromium) and 12.0 ms (Firefox).

/** A heard-time reading from an AudioContext-like object: { perf (ms), audio (s), latency (s), via }. */
export function readHeard(ctx, perfNow) {
  const latency = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
  return { perf: perfNow, audio: ctx.currentTime - latency, latency, via: 'currentTime-latency' };
}

export const CLOCK_DEFAULTS = Object.freeze({ windowMs: 1000, settleAdvances: 3, stallMs: 120, dropTolMs: 10, dropCount: 2 });

/**
 * Keeps the audio/wall clock relation from readings and maps a wall time (ms, performance.now() base) to audio time.
 * @param {Partial<typeof CLOCK_DEFAULTS>} [opts]
 */
export function createClockSync(opts = {}) {
  const { windowMs, settleAdvances, stallMs, dropTolMs, dropCount } = { ...CLOCK_DEFAULTS, ...opts };
  // A sliding-window maximum: offsets kept in decreasing order, so the front is the envelope and every reading is
  // added and dropped once (the page reads the clock many times a frame, and a spin-wait reads it thousands of times).
  const readings = [];
  let head = 0;
  let via = null;
  let latency = null; // baseLatency + outputLatency of the readings held
  let last = null; // the previous reading { perf, audio }
  let latest = null; // the latest reading { perf, off }
  let lastAdvance = null; // wall time (ms) of the latest reading that saw the clock advance
  let advances = 0; // clock advances seen since the sync last forgot
  let low = []; // consecutive advancing readings that sat below the envelope's bound
  const counts = { latencyResets: 0, drops: 0, stalls: 0, resets: 0 };

  const push = (perf, off) => {
    while (head < readings.length && readings[head].perf < perf - windowMs) head++;
    while (readings.length > head && readings[readings.length - 1].off <= off) readings.pop();
    readings.push({ perf, off });
    if (head > 256) { readings.splice(0, head); head = 0; }
  };
  const forget = () => {
    readings.length = 0;
    head = 0;
    advances = 0;
    low = [];
  };
  const envelope = () => (readings.length > head ? readings[head].off : null);
  const stalled = () => latest != null && lastAdvance != null && latest.perf - lastAdvance > stallMs;
  const settled = () => advances >= settleAdvances && !stalled();

  const sync = {
    /** Add a reading: wall time in ms, audio time in seconds, and the latency (s) taken off currentTime. */
    add(perf, audio, how = null, lat = null) {
      if (how) via = how;
      if (lat != null && latency != null && Math.abs(lat - latency) > 1e-4) {
        forget();
        last = null;
        counts.latencyResets++;
      }
      if (lat != null) latency = lat;
      const off = audio - perf / 1000;
      if (last && audio !== last.audio && perf >= last.perf) {
        const fromStall = stalled();
        if (fromStall) counts.stalls++;
        advances = fromStall ? 1 : advances + 1;
        lastAdvance = perf;
        // The clock reached `audio` after the previous reading: the true offset is at most this bound.
        const bound = audio - last.perf / 1000;
        const env = envelope();
        if (env != null && env > bound + dropTolMs / 1000) {
          low.push({ perf, off });
          if (low.length >= dropCount) {
            const keep = low;
            forget();
            for (const r of keep) push(r.perf, r.off);
            advances = keep.length;
            counts.drops++;
          }
        } else low = [];
      } else if (!last) {
        lastAdvance ??= perf;
      }
      push(perf, off);
      last = { perf, audio };
      latest = { perf, off };
    },
    /** Forget every reading (the context was suspended or resumed: the old relation no longer holds). */
    reset() {
      forget();
      last = null;
      latest = null;
      lastAdvance = null;
      latency = null;
      counts.resets++;
    },
    /** Readings that can still become the envelope. */
    get size() { return readings.length - head; },
    get via() { return via; },
    /** 'envelope' (settled), 'latest' (just after a start, resume, latency change or drop), 'stalled', or null. */
    get mode() { return latest == null ? null : stalled() ? 'stalled' : settled() ? 'envelope' : 'latest'; },
    /** Latency resets, drops, stalls (ended: the clock advanced after `stallMs` without) and full resets so far. */
    get counts() { return { ...counts }; },
    /** The audio-clock offset (s) events map through now: audio = wall/1000 + offset. -Infinity with no readings. */
    get offset() {
      if (latest == null) return -Infinity;
      return settled() ? envelope() : latest.off;
    },
    /** The audio time of a wall time in ms (an event's timeStamp, or performance.now()). Null with no readings. */
    toAudio(perf) {
      return latest == null ? null : perf / 1000 + sync.offset;
    },
  };
  return sync;
}
