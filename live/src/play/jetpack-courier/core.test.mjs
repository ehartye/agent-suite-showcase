import test from 'node:test';
import assert from 'node:assert/strict';
import { createJudge } from '../core/rhythm.mjs';
import {
  SONG,
  LANES,
  chartFromScore,
  acceptInput,
  actionForTarget,
  wrongActionForTarget,
  laneFromPointerX,
  laneFromKey,
} from './core.mjs';

const MOCK_SCORE = { meter: 4, lengthBeats: 224, bpm: 120 };

test('SONG metadata points to Ring Buoy Hop', () => {
  assert.equal(SONG.index, 0);
  assert.equal(SONG.name, 'Ring Buoy Hop');
  assert.equal(SONG.file, 'ring-buoy-hop.live.json');
});

test('chartFromScore is deterministic and respects short vs full lengthMode', () => {
  const shortA = chartFromScore(MOCK_SCORE, 'short');
  const shortB = chartFromScore(MOCK_SCORE, 'short');
  assert.deepEqual(shortA, shortB);
  assert.equal(shortA.length, 32);
  assert.equal(shortA[0].id, 4);
  assert.equal(shortA[0].beat, 4);
  assert.equal(shortA.at(-1).beat, 35);

  const full = chartFromScore(MOCK_SCORE, 'full');
  assert.equal(full.length, 220);
  assert.equal(full[0].beat, 4);
  assert.equal(full.at(-1).beat, 223);

  for (const t of full) {
    assert.ok(Number.isInteger(t.lane) && t.lane >= 0 && t.lane < LANES);
    assert.equal(t.meta.lane, t.lane);
  }
});

test('acceptInput validates matching lane and rejects wrong or missing lane', () => {
  const target = { id: 4, beat: 4, lane: 2, meta: { lane: 2 } };
  assert.deepEqual(acceptInput(target, { lane: 2 }), { hit: true, bonus: 0 });
  assert.deepEqual(acceptInput(target, { lane: 1 }), { hit: false, reason: 'wrong-action' });
  assert.deepEqual(acceptInput(target, null), { hit: false, reason: 'wrong-action' });
  assert.deepEqual(acceptInput(target, {}), { hit: false, reason: 'wrong-action' });
});

test('actionForTarget and wrongActionForTarget produce consistent payloads and keys', () => {
  for (let lane = 0; lane < LANES; lane++) {
    const target = { id: 10 + lane, beat: 10 + lane, lane, meta: { lane } };
    const good = actionForTarget(target);
    assert.deepEqual(good.payload, { lane });
    assert.equal(good.key, `Digit${lane + 1}`);
    assert.equal(good.pointerNorm[0], (lane + 0.5) / 4);
    assert.equal(good.pointerNorm[1], 0.5);
    assert.equal(acceptInput(target, good.payload).hit, true);

    const bad = wrongActionForTarget(target);
    assert.equal(bad.payload.lane, (lane + 1) % 4);
    assert.equal(bad.key, `Digit${((lane + 1) % 4) + 1}`);
    assert.equal(acceptInput(target, bad.payload).hit, false);
  }
});

test('laneFromPointerX and laneFromKey map inputs to lanes 0..3', () => {
  assert.equal(laneFromPointerX(0.0), 0);
  assert.equal(laneFromPointerX(0.24), 0);
  assert.equal(laneFromPointerX(0.25), 1);
  assert.equal(laneFromPointerX(0.5), 2);
  assert.equal(laneFromPointerX(0.99), 3);
  assert.equal(laneFromPointerX(1.0), 3);

  assert.equal(laneFromKey('Digit1'), 0);
  assert.equal(laneFromKey('Digit4'), 3);
  assert.equal(laneFromKey('KeyD'), 0);
  assert.equal(laneFromKey('KeyF'), 1);
  assert.equal(laneFromKey('KeyJ'), 2);
  assert.equal(laneFromKey('KeyK'), 3);
  assert.equal(laneFromKey('Space'), null);
});

test('createJudge integration: correct lanes score 100% perfect, wrong lanes miss with wrong-action', () => {
  const chart = chartFromScore(MOCK_SCORE, 'short').slice(0, 8);
  const targets = chart.map((t) => ({ ...t, time: t.beat * 0.5 }));

  const judgeOk = createJudge({ targets, accept: acceptInput });
  for (const t of targets) {
    judgeOk.press(t.time, 'test', actionForTarget(t).payload);
  }
  judgeOk.step(targets.at(-1).time + 1, targets.at(-1).time + 1);
  const resOk = judgeOk.result();
  assert.equal(resOk.counts.perfect, 8);
  assert.equal(resOk.counts.miss, 0);
  assert.equal(resOk.accuracy, 1);

  const judgeBad = createJudge({ targets, accept: acceptInput });
  for (const t of targets) {
    judgeBad.press(t.time, 'test', wrongActionForTarget(t).payload);
  }
  judgeBad.step(targets.at(-1).time + 1, targets.at(-1).time + 1);
  const resBad = judgeBad.result();
  assert.equal(resBad.counts.perfect, 0);
  assert.equal(resBad.counts.miss, 8);
  assert.ok(resBad.judgements.every((j) => j.reason === 'wrong-action'));
});
