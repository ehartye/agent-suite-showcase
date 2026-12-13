// Jetpack Courier: pure headless chart, input-lane matching, and test action helpers (no DOM, React, or three.js).

export const SONG = Object.freeze({ index: 0, name: 'Ring Buoy Hop', file: 'ring-buoy-hop.live.json' });
export const LANES = 4;
export const LANE_KEYS = Object.freeze(['Digit1', 'Digit2', 'Digit3', 'Digit4']);
export const ALT_LANE_KEYS = Object.freeze(['KeyD', 'KeyF', 'KeyJ', 'KeyK']);

const BAR_PATTERNS = Object.freeze([
  [0, 1, 2, 3],
  [3, 2, 1, 0],
  [0, 2, 1, 3],
  [2, 3, 1, 0],
  [1, 0, 2, 3],
  [3, 1, 2, 0],
]);

/**
 * Build deterministic orbital buoy targets from a loaded felucca score.
 * @param {{ meter?: number, lengthBeats?: number }} score
 * @param {'short'|'full'} [lengthMode='short']
 * @returns {{ id: number, beat: number, lane: number, meta: { lane: number } }[]}
 */
export function chartFromScore(score, lengthMode = 'short') {
  const meter = Number.isFinite(score?.meter) && score.meter > 0 ? score.meter : 4;
  const start = meter;
  const end =
    lengthMode === 'full'
      ? Number.isFinite(score?.lengthBeats)
        ? score.lengthBeats
        : start + 8 * meter
      : start + 8 * meter;

  const targets = [];
  for (let b = start; b < end; b++) {
    const idx = b - start;
    const bar = Math.floor(idx / meter);
    const step = idx % meter;
    const pattern = BAR_PATTERNS[bar % BAR_PATTERNS.length];
    const lane = pattern[step % pattern.length];
    targets.push({ id: b, beat: b, lane, meta: { lane } });
  }
  return targets;
}

/**
 * Judge acceptance callback: a timed input hits iff its payload lane matches the target buoy's lane.
 * @param {{ meta?: { lane?: number } }} target
 * @param {{ lane?: number } | null | undefined} payload
 */
export function acceptInput(target, payload) {
  if (payload != null && payload.lane === target?.meta?.lane) {
    return { hit: true, bonus: 0 };
  }
  return { hit: false, reason: 'wrong-action' };
}

/** Canonical correct action for a target (used by tests and probes). */
export function actionForTarget(target) {
  const lane = target?.meta?.lane ?? target?.lane ?? 0;
  return {
    payload: { lane },
    key: LANE_KEYS[lane],
    pointerNorm: [(lane + 0.5) / LANES, 0.5],
  };
}

/** Canonical wrong action for a target (different lane, same timing). */
export function wrongActionForTarget(target) {
  const lane = ((target?.meta?.lane ?? target?.lane ?? 0) + 1) % LANES;
  return {
    payload: { lane },
    key: LANE_KEYS[lane],
  };
}

/** Map a normalized X coordinate [0..1] on the stage to lane 0..3. */
export function laneFromPointerX(normX) {
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(normX) ? normX : 0));
  return Math.floor(clamped * LANES);
}

/** Map a KeyboardEvent.code to lane 0..3, or null if not a direct lane key. */
export function laneFromKey(code) {
  const d = LANE_KEYS.indexOf(code);
  if (d >= 0) return d;
  const a = ALT_LANE_KEYS.indexOf(code);
  if (a >= 0) return a;
  return null;
}
