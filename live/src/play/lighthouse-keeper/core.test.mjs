import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJudge, maxScore } from '../core/rhythm.mjs';
import { LANES, SONG, acceptInput, actionForTarget, chartFromScore, wrongActionForTarget } from './core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCORE_PATH = resolve(HERE, '../../../public/scores', SONG.file);
const score = JSON.parse(readFileSync(SCORE_PATH, 'utf8'));

function timedTargets(chart, bpm = score.bpm) {
  const secPerBeat = 60 / bpm;
  return chart.map((t) => ({ ...t, time: t.beat * secPerBeat }));
}

describe('Lighthouse Keeper core', () => {
  it('chartFromScore is deterministic on storm-beacon.live.json (short & full)', () => {
    const shortA = chartFromScore(score, 'short');
    const shortB = chartFromScore(score, 'short');
    assert.deepEqual(shortA, shortB);
    assert.equal(shortA.length, 8 * score.meter);
    assert.equal(shortA[0].beat, score.meter);
    assert.equal(shortA.at(-1).beat, score.meter + 8 * score.meter - 1);

    const full = chartFromScore(score, 'full');
    assert.equal(full.length, score.lengthBeats - score.meter);
    const lanes = new Set(full.map((t) => t.lane));
    assert.equal(lanes.size, LANES);
    for (const t of full) {
      assert.ok(Number.isInteger(t.lane) && t.lane >= 0 && t.lane < LANES);
      assert.equal(t.meta.lane, t.lane);
      assert.equal(t.id, t.beat);
    }
  });

  it('perfect run with actionForTarget achieves maxScore', () => {
    const targets = timedTargets(chartFromScore(score, 'short'));
    const judge = createJudge({ targets, accept: acceptInput });
    for (const t of targets) {
      const act = actionForTarget(t);
      judge.press(t.time, 'key', act.payload);
      judge.step(t.time + 0.01, t.time + 0.01);
    }
    judge.step(judge.settlesAt + 1, judge.settlesAt + 1);
    const res = judge.result();
    assert.equal(res.counts.perfect, targets.length);
    assert.equal(res.counts.good, 0);
    assert.equal(res.counts.miss, 0);
    assert.equal(res.score, maxScore(targets.length));
    assert.equal(res.score, res.maxScore);
    assert.equal(res.accuracy, 1);
  });

  it('wrong-lane inputs are judged as wrong-action misses with score 0', () => {
    const targets = timedTargets(chartFromScore(score, 'short'));
    const judge = createJudge({ targets, accept: acceptInput });
    for (const t of targets) {
      const wrong = wrongActionForTarget(t);
      judge.press(t.time, 'key', wrong.payload);
      judge.step(t.time + 0.01, t.time + 0.01);
    }
    judge.step(judge.settlesAt + 1, judge.settlesAt + 1);
    const res = judge.result();
    assert.equal(res.counts.perfect, 0);
    assert.equal(res.counts.good, 0);
    assert.equal(res.counts.miss, targets.length);
    assert.equal(res.score, 0);
    assert.ok(res.judgements.every((j) => j.reason === 'wrong-action'));
  });

  it('calibration offset invariance', () => {
    const targets = timedTargets(chartFromScore(score, 'short'));
    const offset = 0.075;
    const j0 = createJudge({ targets, offset: 0, accept: acceptInput });
    const j1 = createJudge({ targets, offset, accept: acceptInput });
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const dt = i % 3 === 0 ? 0 : i % 3 === 1 ? 0.06 : -0.03;
      const act = actionForTarget(t);
      j0.press(t.time + dt, 'key', act.payload);
      j1.press(t.time + dt + offset, 'key', act.payload);
    }
    const end = Math.max(j0.settlesAt, j1.settlesAt) + 1;
    j0.step(end, end);
    j1.step(end, end);
    const r0 = j0.result();
    const r1 = j1.result();
    assert.equal(r1.score, r0.score);
    assert.deepEqual(r1.counts, r0.counts);
    assert.equal(r1.maxCombo, r0.maxCombo);
    assert.equal(r1.accuracy, r0.accuracy);
  });

  it('step-split invariance', () => {
    const targets = timedTargets(chartFromScore(score, 'short'));
    const jBatch = createJudge({ targets, accept: acceptInput });
    const jStepped = createJudge({ targets, accept: acceptInput });
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const act = i % 7 === 0 ? wrongActionForTarget(t) : actionForTarget(t);
      const dt = i % 4 === 0 ? 0.065 : 0.01;
      jBatch.press(t.time + dt, 'key', act.payload);
      jStepped.press(t.time + dt, 'key', act.payload);
      jStepped.step(t.time + dt + 0.005, t.time + dt + 0.005);
    }
    const end = jBatch.settlesAt + 1;
    jBatch.step(end, end);
    jStepped.step(end, end);
    const rb = jBatch.result();
    const rs = jStepped.result();
    assert.equal(rs.score, rb.score);
    assert.deepEqual(rs.counts, rb.counts);
    assert.equal(rs.maxCombo, rb.maxCombo);
    assert.equal(rs.accuracy, rb.accuracy);
  });
});
