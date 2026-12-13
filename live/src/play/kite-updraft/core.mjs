// Kite Updraft pure headless core: deterministic chart generation, lane input acceptance,
// flight state (altitude, boosts, activeLane), and test action helpers. No DOM, React, or three.js.

export const SONG = Object.freeze({
  index: 0,
  name: 'Paper Updraft',
  file: 'paper-updraft.live.json',
});

export const LANES = 4;
export const LANE_SPACING = 3.4;
export const LANE_X = Object.freeze([-5.1, -1.7, 1.7, 5.1]);
export const LANE_KEYS = Object.freeze(['Digit1', 'Digit2', 'Digit3', 'Digit4']);
export const ALT_LANE_KEYS = Object.freeze(['KeyD', 'KeyF', 'KeyJ', 'KeyK']);

// Deterministic 16-beat wind corridor phrase (4 bars of 4/4) that sweeps smoothly across all 4 lanes.
const PHRASE_LANES = [
  0, 1, 2, 1,
  3, 2, 1, 2,
  1, 0, 1, 3,
  2, 3, 2, 0,
];

/**
 * Derive a deterministic chart of updraft targets from a live score.
 * @param {{ meter: number, lengthBeats: number }} score
 * @param {'short'|'full'} [lengthMode='short']
 */
export function chartFromScore(score, lengthMode = 'short') {
  const meter = score.meter || 4;
  const start = meter;
  const end = lengthMode === 'full' ? score.lengthBeats : Math.min(score.lengthBeats, meter + 8 * meter);
  const targets = [];
  for (let b = start; b < end; b++) {
    const idx = b - start;
    const barShift = Math.floor(idx / PHRASE_LANES.length) % LANES;
    const lane = (PHRASE_LANES[idx % PHRASE_LANES.length] + barShift) % LANES;
    const downbeat = b % meter === 0;
    targets.push({
      id: b,
      beat: b,
      lane,
      downbeat,
      meta: { lane, downbeat },
    });
  }
  return targets;
}

/**
 * Accept callback for createJudge: a gust is caught iff the kite is steered into its lane.
 * @param {{ meta?: { lane?: number } }} target
 * @param {{ lane?: number } | null} payload
 */
export function acceptInput(target, payload) {
  if (payload != null && payload.lane === target?.meta?.lane) {
    return { hit: true, bonus: 0 };
  }
  return { hit: false, reason: 'wrong-action' };
}

/** Canonical correct input descriptor for a target (used by tests and probes). */
export function actionForTarget(target) {
  const lane = target?.meta?.lane ?? target?.lane ?? 0;
  return {
    payload: { lane },
    key: LANE_KEYS[lane],
    pointerNorm: [(lane + 0.5) / LANES, 0.5],
  };
}

/** Canonical wrong-lane input descriptor for a target. */
export function wrongActionForTarget(target) {
  const lane = target?.meta?.lane ?? target?.lane ?? 0;
  const wrong = (lane + 1) % LANES;
  return {
    payload: { lane: wrong },
    key: LANE_KEYS[wrong],
  };
}

/** Create fresh per-round flight stats. */
export function createFlightState(initialLane = 1) {
  return {
    altitude: 10,
    boosts: 0,
    activeLane: initialLane,
  };
}

/** Update flight stats from a resolved judgement or stray. */
export function applyJudgement(flight, j) {
  if (!j) return flight;
  if (j.kind === 'perfect') {
    flight.boosts += 1;
    flight.altitude += 4;
  } else if (j.kind === 'good') {
    flight.boosts += 1;
    flight.altitude += 2;
  } else if (j.kind === 'miss' || j.kind === 'stray') {
    flight.altitude = Math.max(0, flight.altitude - 2);
  }
  return flight;
}
