// Bell Foundry headless core: pure, deterministic, framework-free (runs under `node --test`).
// Rhythm memory call-and-response: the automaton strikes a call phrase on 4 bells (0..3) during each call bar,
// and the player answers the exact bell sequence back on the response bar immediately following.

export const SONG = Object.freeze({
  index: 0,
  name: 'Foundry Carillon',
  file: 'foundry-carillon.live.json',
});

export const COUNT_IN = 4; // one 4-beat bar before the first call
export const SHORT_BEATS = 32; // 8 bars after count-in = 4 call-and-response pairs
export const BELL_COUNT = 4;
export const BELL_KEYS = Object.freeze(['Digit1', 'Digit2', 'Digit3', 'Digit4']);
export const ALT_BELL_KEYS = Object.freeze(['KeyD', 'KeyF', 'KeyJ', 'KeyK']);

const PHRASE_OFFSETS = Object.freeze({
  2: [0, 2],
  3: [0, 1, 2],
  4: [0, 1, 2, 3],
});

/** Map a keyboard event code to bell index 0..3, or null if not a bell key. */
export function bellFromKey(code) {
  const i = BELL_KEYS.indexOf(code);
  if (i >= 0) return i;
  const j = ALT_BELL_KEYS.indexOf(code);
  return j >= 0 ? j : null;
}

/** Map a normalised horizontal stage coordinate [0, 1] to bell index 0..3. */
export function bellFromPointerNorm(nx) {
  if (!Number.isFinite(nx)) return 0;
  return Math.max(0, Math.min(BELL_COUNT - 1, Math.floor(nx * BELL_COUNT)));
}

/** Determine phrase length (2, 3, or 4 bells) for a call bar. */
function phraseLengthForBar(callBarBeat, pairIndex, lengthMode, sections) {
  if (lengthMode === 'short') {
    // 4 pairs in 8 bars: 2 -> 3 -> 3 -> 4 (12 response targets total)
    if (pairIndex === 0) return 2;
    if (pairIndex <= 2) return 3;
    return 4;
  }
  // Full song: lengthen phrases across sections (early -> 2, middle -> 3, later -> 4)
  if (Array.isArray(sections) && sections.length >= 3) {
    const s1 = sections[1]?.beat ?? 16;
    const s2 = sections[2]?.beat ?? 64;
    if (callBarBeat < s1) return 2;
    if (callBarBeat < s2) return 3;
    return 4;
  }
  if (callBarBeat < 16) return 2;
  if (callBarBeat < 64) return 3;
  return 4;
}

/** Deterministic musical bell index (0..3) for a phrase step. */
function pickBell(pairIndex, stepIndex, phraseLen, harmony) {
  const chordRoot = Array.isArray(harmony) && harmony.length
    ? (harmony[pairIndex % harmony.length]?.root ?? 0)
    : pairIndex;
  // Deterministic contour with no boring all-same phrases
  const seed = (pairIndex * 7 + stepIndex * 3 + chordRoot) & 0xff;
  return (seed + (stepIndex % 2 === 1 ? 1 : 0)) % BELL_COUNT;
}

/** Build paired call and response phrases from a live score. */
function buildPairs(score, lengthMode = 'short') {
  const meter = score?.meter ?? 4;
  const totalBeats = score?.lengthBeats ?? 192;
  const endBeat = lengthMode === 'full' ? totalBeats : Math.min(totalBeats, COUNT_IN + SHORT_BEATS);
  const pairSpan = meter * 2; // 1 call bar + 1 response bar
  const calls = [];
  const targets = [];

  let pairIndex = 0;
  for (let callBarBeat = COUNT_IN; callBarBeat + pairSpan <= endBeat; callBarBeat += pairSpan) {
    const respBarBeat = callBarBeat + meter;
    const phraseLen = phraseLengthForBar(callBarBeat, pairIndex, lengthMode, score?.sections);
    const offsets = PHRASE_OFFSETS[phraseLen] ?? PHRASE_OFFSETS[4];

    for (let stepIndex = 0; stepIndex < offsets.length; stepIndex++) {
      const off = offsets[stepIndex];
      const callBeat = callBarBeat + off;
      const respBeat = respBarBeat + off;
      const bell = pickBell(pairIndex, stepIndex, phraseLen, score?.harmony);

      calls.push({
        id: callBeat,
        beat: callBeat,
        bell,
        phraseLen,
        phraseIndex: pairIndex,
        stepIndex,
        responseBeat: respBeat,
      });

      targets.push({
        id: respBeat,
        beat: respBeat,
        bell,
        phraseLen,
        phraseIndex: pairIndex,
        stepIndex,
        callBeat,
        meta: { bell, phraseLen, phraseIndex: pairIndex, stepIndex, callBeat },
      });
    }
    pairIndex++;
  }

  return { calls, targets };
}

/** Deterministic player response targets for the score and length mode ('short' | 'full'). */
export function chartFromScore(score, lengthMode = 'short') {
  return buildPairs(score, lengthMode).targets;
}

/** Deterministic automaton call strikes for the score and length mode ('short' | 'full'). */
export function callEventsFromScore(score, lengthMode = 'short') {
  return buildPairs(score, lengthMode).calls;
}

/** Judge accept callback: hits iff the struck bell matches the target bell. */
export function acceptInput(target, payload) {
  const expected = target?.meta?.bell ?? target?.bell;
  if (payload && payload.bell === expected) {
    return { hit: true, bonus: 0 };
  }
  return { hit: false, reason: 'wrong-action' };
}

/** Correct input descriptor for a target (used by tests and browser checks). */
export function actionForTarget(target) {
  const bell = target?.meta?.bell ?? target?.bell ?? 0;
  return {
    payload: { bell },
    key: BELL_KEYS[bell],
    pointerNorm: [(bell + 0.5) / BELL_COUNT, 0.5],
  };
}

/** Deliberately wrong input descriptor for a target (adjacent bell). */
export function wrongActionForTarget(target) {
  const bell = ((target?.meta?.bell ?? target?.bell ?? 0) + 1) % BELL_COUNT;
  return {
    payload: { bell },
    key: BELL_KEYS[bell],
  };
}
