import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJudge } from '../core/rhythm.mjs';
import {
  SONG,
  COUNT_IN,
  SHORT_BEATS,
  chartFromScore,
  acceptInput,
  actionForTarget,
  wrongActionForTarget,
  countUnlockedBars,
} from './core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCORE_PATH = resolve(HERE, '../../../public/scores', SONG.file);
const score = JSON.parse(readFileSync(SCORE_PATH, 'utf8'));

describe('marble-chime-run core', () => {
  it('derives deterministic short (32 beats) and full charts from pegboard-chimes.live.json', () => {
    const shortA = chartFromScore(score, 'short');
    const shortB = chartFromScore(score, 'short');
    assert.deepEqual(shortA, shortB);
    assert.equal(shortA.length, SHORT_BEATS);
    assert.equal(shortA[0].beat, COUNT_IN);
    assert.equal(shortA[shortA.length - 1].beat, COUNT_IN + SHORT_BEATS - 1);

    const full = chartFromScore(score, 'full');
    assert.equal(full.length, score.lengthBeats - COUNT_IN);
    for (const t of full) {
      assert.ok(t.col >= 0 && t.col <= 3);
      assert.ok(t.slant === -1 || t.slant === 1);
      assert.deepEqual(t.meta, { col: t.col, slant: t.slant, bar: t.bar });
    }
  });

  it('accepts matching col+slant and rejects wrong slant or wrong col', () => {
    const [t] = chartFromScore(score, 'short');
    const right = actionForTarget(t);
    const wrong = wrongActionForTarget(t);

    assert.deepEqual(acceptInput(t, right.payload), { hit: true, bonus: 0 });
    assert.deepEqual(acceptInput(t, wrong.payload), { hit: false, reason: 'wrong-action' });
    assert.deepEqual(acceptInput(t, { col: (t.col + 1) % 4, slant: t.slant }), { hit: false, reason: 'wrong-action' });
    assert.equal(wrong.payload.col, t.col);
    assert.equal(wrong.payload.slant, -t.slant);
    assert.notEqual(right.key, wrong.key);
  });

  it('integrates with createJudge: right actions unlock all 8 bars, wrong slants miss all', () => {
    const chart = chartFromScore(score, 'short');
    const spb = 60 / score.bpm;
    const targets = chart.map((t) => ({ id: t.id, time: t.beat * spb, meta: t.meta }));

    const judgeOk = createJudge({ targets, accept: acceptInput });
    for (const t of chart) {
      const { payload } = actionForTarget(t);
      judgeOk.press(t.beat * spb, 'key', payload);
    }
    judgeOk.step(1000, 1000);
    const resOk = judgeOk.result();
    assert.equal(resOk.counts.perfect, SHORT_BEATS);
    assert.equal(resOk.counts.miss, 0);
    assert.equal(countUnlockedBars(targets, resOk.judgements), 8);

    const judgeWrong = createJudge({ targets, accept: acceptInput });
    for (const t of chart) {
      const { payload } = wrongActionForTarget(t);
      judgeWrong.press(t.beat * spb, 'key', payload);
    }
    judgeWrong.step(1000, 1000);
    const resWrong = judgeWrong.result();
    assert.equal(resWrong.counts.perfect, 0);
    assert.equal(resWrong.counts.miss, SHORT_BEATS);
    assert.equal(countUnlockedBars(targets, resWrong.judgements), 0);
  });
});
