// Event time to audio time. Pure: it touches only the objects passed in, so node tests drive it with plain data.
//
// What an input is stamped with: the AudioContext time of the sound leaving the speakers at the moment of the event
// (the "heard" time). A player who taps exactly as they hear a note scheduled at context time T is stamped T, so the
// judge compares like with like. Output latency is therefore inside the mapping, not in the player's calibration.
//
// How: `AudioContext.getOutputTimestamp()` pairs a context time with the `performance.now()` time it is heard at.
// Where that is missing or not yet valid (Chromium reports { 0, 0 } for a moment after the context starts), the
// heard time is `currentTime - baseLatency - outputLatency`, paired with `performance.now()`. Both agree to about
// 2 ms in Chromium and exactly in Firefox (measured: 68 vs 66 ms, 39.1 vs 39.1 ms of latency).
// Neither reading is smooth: Chromium's `currentTime` moves in 2.67 ms render quanta, and Firefox's in chunks of
// 10 ms or more (up to 100 ms seen), so a single reading lags the true clock by up to one chunk. The sync keeps the
// upper envelope of (audio time - wall time) over the last second of readings: a reading can only lag the true
// clock, never lead it, so the largest offset seen is the closest. An event's `timeStamp` (same time base as
// `performance.now()`) plus that offset is its stamp; how late the handler runs does not change it.
// Measured residuals (aimed real key presses, stamped minus target) are logged by scripts/play-check.mjs.

const STALE_MS = 500;

/** A heard-time reading from an AudioContext-like object: { perf (ms), audio (s), via }. */
export function readHeard(ctx, perfNow) {
  const o = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null;
  // A pair far from now is stale (it can be left over from before a suspend): use the fallback instead.
  if (o && o.performanceTime > 0 && o.contextTime > 0 && Math.abs(o.performanceTime - perfNow) < STALE_MS) return { perf: o.performanceTime, audio: o.contextTime, via: 'outputTimestamp' };
  return { perf: perfNow, audio: ctx.currentTime - (ctx.baseLatency || 0) - (ctx.outputLatency || 0), via: 'currentTime' };
}

/**
 * Keeps the audio/wall clock relation from readings and maps a wall time (ms, performance.now() base) to audio time.
 * @param {{ windowMs?: number }} [opts]
 */
export function createClockSync({ windowMs = 1000 } = {}) {
  const readings = [];
  let via = null;
  return {
    /** Add a reading: wall time in ms, audio time in seconds. */
    add(perf, audio, how = null) {
      while (readings.length && readings[0].perf < perf - windowMs) readings.shift();
      readings.push({ perf, off: audio - perf / 1000 });
      if (how) via = how;
    },
    /** Forget every reading (the context was suspended or resumed: the old relation no longer holds). */
    reset() { readings.length = 0; },
    get size() { return readings.length; },
    get via() { return via; },
    /** Audio-clock offset (s) of the upper envelope: audio = wall/1000 + offset. */
    get offset() {
      let best = -Infinity;
      for (const r of readings) if (r.off > best) best = r.off;
      return best;
    },
    /** The audio time of a wall time in ms (an event's timeStamp, or performance.now()). Null with no readings. */
    toAudio(perf) {
      return readings.length ? perf / 1000 + this.offset : null;
    },
  };
}
