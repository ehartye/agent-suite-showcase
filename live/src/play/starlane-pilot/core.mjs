// Starlane Pilot: pure headless chart and judgement rules (no DOM, React or three.js).

export const SONG = Object.freeze({ index: 0, name: 'Starlane Run', file: 'starlane-run.live.json' });
export const ROLL_BONUS = 150;
export const LANES = 4;

const LANE_KEYS = Object.freeze(['Digit1', 'Digit2', 'Digit3', 'Digit4']);
const ROLL_KEYS = Object.freeze(['KeyQ', 'KeyW', 'KeyE', 'KeyR']);

const PATTERNS = Object.freeze([
  [0, 1, 2, 3],
  [3, 2, 1, 0],
  [1, 2, 3, 2],
  [2, 1, 0, 1],
]);

/**
 * Build deterministic gate-ring targets from a felucca score.
 * Beat `b` from `score.meter` (after 1-bar count-in) up to `lengthMode === 'full' ? score.lengthBeats : score.meter + 8 * score.meter`.
 * Accented beats fall on every bar's downbeat (`b % score.meter === 0`) and award `ROLL_BONUS` when barrel-rolled.
 */
export function chartFromScore(score, lengthMode = 'short') {
  const meter = score.meter || 4;
  const start = meter;
  const end = lengthMode === 'full' ? score.lengthBeats : Math.min(score.lengthBeats, start + 8 * meter);
  const targets = [];
  for (let b = start; b < end; b++) {
    const bar = Math.floor(b / meter);
    const step = b % meter;
    const lane = PATTERNS[bar % PATTERNS.length][step % LANES];
    const accent = b % meter === 0;
    targets.push({
      id: b,
      beat: b,
      lane,
      accent,
      bonusPoints: accent ? ROLL_BONUS : 0,
      meta: { lane, accent },
    });
  }
  return targets;
}

/**
 * Accept callback for `createJudge`.
 * Passing through the right lane hits; rolling on an accented ring earns `+ROLL_BONUS` extra points.
 */
export function acceptInput(target, payload) {
  if (payload?.lane !== target.meta.lane) return { hit: false, reason: 'wrong-action' };
  return { hit: true, bonus: target.meta.accent && payload?.roll ? ROLL_BONUS : 0 };
}

/** The optimal action for a target (flies its lane, barrel-rolls if accented). */
export function actionForTarget(target) {
  const { lane, accent } = target.meta;
  return {
    payload: { lane, roll: accent },
    key: accent ? ROLL_KEYS[lane] : LANE_KEYS[lane],
    pointerNorm: [(lane + 0.5) / LANES, accent ? 0.25 : 0.7],
  };
}

/** A guaranteed wrong-lane action for a target. */
export function wrongActionForTarget(target) {
  const lane = (target.meta.lane + 1) % LANES;
  return {
    payload: { lane, roll: false },
    key: LANE_KEYS[lane],
  };
}
