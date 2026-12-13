import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createJudge } from '../core/rhythm.mjs';
import { SONG, ROLL_BONUS, chartFromScore, acceptInput, actionForTarget, wrongActionForTarget } from './core.mjs';

const MOCK_SCORE = { meter: 4, lengthBeats: 240, bpm: 124 };

describe('Starlane Pilot core', () => {
  it('exports SONG metadata and ROLL_BONUS', () => {
    assert.equal(SONG.file, 'starlane-run.live.json');
    assert.equal(SONG.name, 'Starlane Run');
    assert.equal(ROLL_BONUS, 150);
  });

  it('chartFromScore is deterministic and respects short vs full lengthMode', () => {
    const shortA = chartFromScore(MOCK_SCORE, 'short');
    const shortB = chartFromScore(MOCK_SCORE, 'short');
    assert.deepEqual(shortA, shortB);
    assert.equal(shortA.length, 32);
    assert.equal(shortA[0].beat, 4);
    assert.equal(shortA[0].accent, true);
    assert.equal(shortA[0].bonusPoints, ROLL_BONUS);
    assert.equal(shortA[1].accent, false);
    assert.equal(shortA[1].bonusPoints, 0);

    const full = chartFromScore(MOCK_SCORE, 'full');
    assert.equal(full.length, 236);
    assert.equal(full.at(-1).beat, 239);
    for (const t of full) {
      assert.ok(t.lane >= 0 && t.lane <= 3);
      assert.equal(t.meta.lane, t.lane);
      assert.equal(t.meta.accent, t.accent);
    }
  });

  it('acceptInput validates lane and awards ROLL_BONUS only on accented rolls', () => {
    const [accented, plain] = chartFromScore(MOCK_SCORE, 'short');
    assert.deepEqual(acceptInput(accented, { lane: (accented.lane + 1) % 4, roll: true }), { hit: false, reason: 'wrong-action' });
    assert.deepEqual(acceptInput(accented, { lane: accented.lane, roll: false }), { hit: true, bonus: 0 });
    assert.deepEqual(acceptInput(accented, { lane: accented.lane, roll: true }), { hit: true, bonus: ROLL_BONUS });
    assert.deepEqual(acceptInput(plain, { lane: plain.lane, roll: true }), { hit: true, bonus: 0 });
    assert.deepEqual(acceptInput(plain, { lane: plain.lane, roll: false }), { hit: true, bonus: 0 });
  });

  it('unrolled accented passes score < maxScore while rolled accented passes score === maxScore', () => {
    const chart = chartFromScore(MOCK_SCORE, 'short');
    const beatSec = 60 / MOCK_SCORE.bpm;
    const targets = chart.map((t) => ({ ...t, time: t.beat * beatSec }));
    const accentedCount = targets.filter((t) => t.accent).length;
    assert.ok(accentedCount > 0);

    // Run 1: pass every ring in the right lane on beat, but never barrel-roll
    const unrolled = createJudge({ targets, accept: acceptInput });
    for (const t of targets) {
      unrolled.press(t.time, 'key', { lane: t.lane, roll: false });
      unrolled.step(t.time, t.time);
    }
    unrolled.step(targets.at(-1).time + 2, targets.at(-1).time + 2);
    const rUnrolled = unrolled.result();
    assert.equal(rUnrolled.counts.perfect, targets.length);
    assert.equal(rUnrolled.accuracy, 1);
    assert.ok(rUnrolled.score < rUnrolled.maxScore, 'unrolled accented pass must score < maxScore');
    assert.equal(rUnrolled.score, rUnrolled.maxScore - accentedCount * ROLL_BONUS);

    // Run 2: use actionForTarget (rolls on accented rings) -> reaches maxScore
    const rolled = createJudge({ targets, accept: acceptInput });
    for (const t of targets) {
      rolled.press(t.time, 'key', actionForTarget(t).payload);
      rolled.step(t.time, t.time);
    }
    rolled.step(targets.at(-1).time + 2, targets.at(-1).time + 2);
    const rRolled = rolled.result();
    assert.equal(rRolled.counts.perfect, targets.length);
    assert.equal(rRolled.score, rRolled.maxScore, 'rolled accented pass must score === maxScore');

    // Run 3: wrongActionForTarget misses every ring
    const wrong = createJudge({ targets, accept: acceptInput });
    for (const t of targets) {
      wrong.press(t.time, 'key', wrongActionForTarget(t).payload);
      wrong.step(t.time, t.time);
    }
    wrong.step(targets.at(-1).time + 2, targets.at(-1).time + 2);
    const rWrong = wrong.result();
    assert.equal(rWrong.counts.miss, targets.length);
    assert.equal(rWrong.score, 0);
  });
});
