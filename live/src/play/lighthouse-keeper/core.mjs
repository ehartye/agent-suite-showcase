// Lighthouse Keeper: pure headless chart & input rules (no DOM, React, or three.js).
// Runs identically in the browser and under `node --test`.

export const SONG = Object.freeze({
  index: 0,
  name: 'Storm Beacon',
  file: 'storm-beacon.live.json',
});

export const LANES = 4;
export const LANE_KEYS = Object.freeze(['Digit1', 'Digit2', 'Digit3', 'Digit4']);

/**
 * Derive a deterministic 4-lane (0..3, West to East) chart from a felucca live-score.
 * One target per beat from `score.meter` (after the 1-bar count-in) up to either
 * `score.lengthBeats` ('full') or `score.meter + 8 * score.meter` ('short').
 */
export function chartFromScore(score, lengthMode = 'short') {
  const meter = Number.isFinite(score?.meter) && score.meter > 0 ? score.meter : 4;
  const start = meter;
  const maxBeat = Number.isFinite(score?.lengthBeats) ? score.lengthBeats : start + 8 * meter;
  const end = lengthMode === 'full' ? maxBeat : Math.min(maxBeat, start + 8 * meter);

  const sampleRate = Number.isFinite(score?.sampleRate) && score.sampleRate > 0 ? score.sampleRate : 48000;
  const bpm = Number.isFinite(score?.bpm) && score.bpm > 0 ? score.bpm : 108;
  const framesPerBeat = (sampleRate * 60) / bpm;

  // Bucket note-on events by nearest beat, tracking highest-priority part's note (melody > swell > bass > drums).
  const byBeat = new Map();
  const events = Array.isArray(score?.events) ? score.events : [];
  for (const ev of events) {
    if (!Array.isArray(ev) || ev[1] !== 'on') continue;
    const frame = ev[0];
    const part = ev[2] ?? 0;
    const note = ev[3] ?? 60;
    const beat = Math.round(frame / framesPerBeat);
    if (beat < start || beat >= end) continue;
    const prev = byBeat.get(beat);
    if (!prev || part > prev.part || (part === prev.part && note > prev.note)) {
      byBeat.set(beat, { part, note });
    }
  }

  const targets = [];
  for (let b = start; b < end; b++) {
    const picked = byBeat.get(b);
    const seed = picked ? picked.note + picked.part * 3 + Math.floor(b / meter) : b;
    const lane = ((seed % LANES) + LANES) % LANES;
    targets.push({ id: b, beat: b, lane, meta: { lane } });
  }
  return targets;
}

/** Judge acceptance callback: hit only when the input payload's lane matches the target's sector. */
export function acceptInput(target, payload) {
  if (payload?.lane === target?.meta?.lane) {
    return { hit: true, bonus: 0 };
  }
  return { hit: false, reason: 'wrong-action' };
}

/** Canonical correct action for a target (used by tests and control mapping). */
export function actionForTarget(target) {
  const lane = target.meta.lane;
  return {
    payload: { lane },
    key: LANE_KEYS[lane],
    pointerNorm: [(lane + 0.5) / LANES, 0.55],
  };
}

/** Canonical wrong-lane action for a target (guaranteed to be a different sector). */
export function wrongActionForTarget(target) {
  const lane = (target.meta.lane + 1) % LANES;
  return {
    payload: { lane },
    key: LANE_KEYS[lane],
  };
}
