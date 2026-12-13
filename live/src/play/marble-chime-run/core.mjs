// Marble Chime Run: pure headless chart & rule logic (no DOM, React, or three.js).
export const SONG = Object.freeze({ index: 0, name: 'Pegboard Chimes', file: 'pegboard-chimes.live.json' });
export const COUNT_IN = 4;
export const SHORT_BEATS = 32; // 8 bars of 4/4 after count-in
export const COLUMNS = 4;

const SLANT_NEG_KEYS = Object.freeze(['Digit1', 'Digit2', 'Digit3', 'Digit4']);
const SLANT_POS_KEYS = Object.freeze(['KeyD', 'KeyF', 'KeyJ', 'KeyK']);

/**
 * Derive a deterministic 4-column pegboard chart from a felucca live-score.
 * Each beat after the count-in produces one marble target with `{ id, beat, col, slant, bar, meta }`.
 */
export function chartFromScore(score, lengthMode = 'short') {
  const meter = score?.meter || 4;
  const totalBeats = score?.lengthBeats || COUNT_IN + SHORT_BEATS;
  const last = lengthMode === 'full' ? totalBeats : Math.min(totalBeats, COUNT_IN + SHORT_BEATS);
  const sampleRate = score?.sampleRate || 48000;
  const bpm = score?.bpm || 112;
  const framesPerBeat = (sampleRate * 60) / bpm;

  // Bucket note-on events by nearest beat, preferring melodic parts (part >= 2).
  const byBeatMelodic = new Map();
  const byBeatAny = new Map();
  if (Array.isArray(score?.events)) {
    for (const ev of score.events) {
      if (!Array.isArray(ev) || ev[1] !== 'on') continue;
      const frame = ev[0];
      const part = ev[2];
      const note = ev[3];
      if (!Number.isFinite(frame) || !Number.isFinite(note)) continue;
      const b = Math.round(frame / framesPerBeat);
      if (b < COUNT_IN || b >= last) continue;
      if (!byBeatAny.has(b)) byBeatAny.set(b, note);
      if (part >= 2 && !byBeatMelodic.has(b)) byBeatMelodic.set(b, note);
    }
  }

  const targets = [];
  for (let b = COUNT_IN; b < last; b++) {
    const seed = byBeatMelodic.get(b) ?? byBeatAny.get(b) ?? (b * 7 + 3);
    const col = ((seed % COLUMNS) + COLUMNS) % COLUMNS;
    const slant = (Math.floor(seed / COLUMNS) + b) % 2 === 0 ? -1 : 1;
    const bar = Math.floor((b - COUNT_IN) / meter);
    targets.push({
      id: b,
      beat: b,
      col,
      slant,
      bar,
      meta: { col, slant, bar },
    });
  }
  return targets;
}

/**
 * Accept callback for createJudge: a chime strike hits iff column and slant both match.
 */
export function acceptInput(target, payload) {
  const meta = target?.meta ?? target;
  if (payload && payload.col === meta?.col && payload.slant === meta?.slant) {
    return { hit: true, bonus: 0 };
  }
  return { hit: false, reason: 'wrong-action' };
}

/**
 * Canonical correct action (payload, key, and normalized stage pointer) for a target.
 */
export function actionForTarget(target) {
  const meta = target?.meta ?? target;
  const col = meta.col;
  const slant = meta.slant;
  return {
    payload: { col, slant },
    key: slant < 0 ? SLANT_NEG_KEYS[col] : SLANT_POS_KEYS[col],
    pointerNorm: [(col + 0.5) / COLUMNS, slant < 0 ? 0.3 : 0.7],
  };
}

/**
 * Canonical wrong action: same column, opposite chime tilt (proves turning the block matters).
 */
export function wrongActionForTarget(target) {
  const meta = target?.meta ?? target;
  const col = meta.col;
  const slant = meta.slant;
  return {
    payload: { col, slant: -slant },
    key: slant < 0 ? SLANT_POS_KEYS[col] : SLANT_NEG_KEYS[col],
  };
}

/**
 * Count how many pegboard bars have every beat solved as perfect or good.
 */
export function countUnlockedBars(targets, judgements) {
  if (!targets?.length || !judgements?.length) return 0;
  const barCounts = new Map();
  for (const t of targets) {
    const bar = t.meta?.bar ?? t.bar ?? 0;
    barCounts.set(bar, (barCounts.get(bar) ?? 0) + 1);
  }
  const barHits = new Map();
  for (const j of judgements) {
    if (j.kind !== 'perfect' && j.kind !== 'good') continue;
    const bar = j.meta?.bar;
    if (bar == null) continue;
    barHits.set(bar, (barHits.get(bar) ?? 0) + 1);
  }
  let unlocked = 0;
  for (const [bar, total] of barCounts) {
    if ((barHits.get(bar) ?? 0) >= total) unlocked++;
  }
  return unlocked;
}
