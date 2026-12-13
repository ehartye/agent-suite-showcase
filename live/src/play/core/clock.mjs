// Event time to audio time. Pure: it touches only the objects passed in, so node tests drive it with plain data.
//
// What an input is stamped with: the AudioContext time of the sound leaving the speakers at the moment of the event
// (the "heard" time). A player who taps exactly as they hear a note scheduled at context time T is stamped T, so the
// judge compares like with like. Output latency is therefore inside the mapping, not in the player's calibration.
//
// How: the heard time now is `currentTime - baseLatency - outputLatency` (the Web Audio spec's own definitions),
// paired with `performance.now()`, in every browser. `getOutputTimestamp()` is not used: Chromium's agrees with this
// formula (the play-check cross-check, stamp minus the raw clock read at the event, measures medians of 5.1 to 6.5 ms in
// both browsers: a raw reading lags the true clock by up to one clock chunk), but Firefox's pairs
// currentTime - outputLatency with performance.now() - outputLatency, which cancels the latency; its stamps came out
// 39 ms (its outputLatency) later than the formula's.
// A reading is not smooth: Chromium's `currentTime` moves in 2.67 ms render quanta (sometimes 10.67 ms), and
// Firefox's in chunks of 10 ms or more (up to 100 ms seen), so a single reading lags the true clock by up to one
// chunk. The sync keeps the upper envelope of (audio time - wall time) over the last second of readings: a reading
// can only lag the true clock, never lead it, so the largest offset seen is the closest. An event's `timeStamp` (same
// time base as `performance.now()`) plus that offset is its stamp; how late the handler runs does not change it.
// Measured (play-check, 32 real Playwright key presses aimed at the beats; logs in the m1 handoff): stamp minus the
// aimed beat, which includes the harness's own aim and dispatch jitter, had a mean of +1 to +1.1 ms and sd 0.2 to
// 0.5 ms in Chromium, and a mean of +1.5 to +5.7 ms and sd 0.5 to 6.2 ms in Firefox (95% within 22 ms in the worst run).

/** A heard-time reading from an AudioContext-like object: { perf (ms), audio (s), via }. */
export function readHeard(ctx, perfNow) {
  return { perf: perfNow, audio: ctx.currentTime - (ctx.baseLatency || 0) - (ctx.outputLatency || 0), via: 'currentTime-latency' };
}

/**
 * Keeps the audio/wall clock relation from readings and maps a wall time (ms, performance.now() base) to audio time.
 * @param {{ windowMs?: number }} [opts]
 */
export function createClockSync({ windowMs = 1000 } = {}) {
  // A sliding-window maximum: offsets kept in decreasing order, so the front is the envelope and every reading is
  // added and dropped once (the page reads the clock many times a frame, and a spin-wait reads it thousands of times).
  const readings = [];
  let head = 0;
  let via = null;
  return {
    /** Add a reading: wall time in ms, audio time in seconds. */
    add(perf, audio, how = null) {
      const off = audio - perf / 1000;
      while (head < readings.length && readings[head].perf < perf - windowMs) head++;
      while (readings.length > head && readings[readings.length - 1].off <= off) readings.pop();
      readings.push({ perf, off });
      if (head > 256) { readings.splice(0, head); head = 0; }
      if (how) via = how;
    },
    /** Forget every reading (the context was suspended or resumed: the old relation no longer holds). */
    reset() { readings.length = 0; head = 0; },
    /** Readings that can still become the envelope. */
    get size() { return readings.length - head; },
    get via() { return via; },
    /** Audio-clock offset (s) of the upper envelope: audio = wall/1000 + offset. */
    get offset() {
      return readings.length > head ? readings[head].off : -Infinity;
    },
    /** The audio time of a wall time in ms (an event's timeStamp, or performance.now()). Null with no readings. */
    toAudio(perf) {
      return readings.length > head ? perf / 1000 + readings[head].off : null;
    },
  };
}
