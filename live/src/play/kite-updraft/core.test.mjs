import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createJudge } from '../core/rhythm.mjs';
import {
  SONG,
  LANES,
  LANE_KEYS,
  chartFromScore,
  acceptInput,
  actionForTarget,
  wrongActionForTarget,
  createFlightState,
  applyJudgement,
} from './core.mjs';

const MOCK_SCORE = { meter: 4, lengthBeats: 208, bpm: 116 };

describe('kite-updraft core', () => {
  it('exports SONG metadata for Paper Updraft', () => {
    assert.equal(SONG.file, 'paper-updraft.live.json');
    assert.equal(SONG.name, 'Paper Updraft');
    assert.equal(SONG.index, 0);
  });

  it('chartFromScore is deterministic and respects short vs full lengthMode', () => {
    const shortA = chartFromScore(MOCK_SCORE, 'short');
    const shortB = chartFromScore(MOCK_SCORE, 'short');
    assert.deepEqual(shortA, shortB);
    assert.equal(shortA.length, 32); // 8 bars * 4 beats
    assert.equal(shortA[0].id, 4);
    assert.equal(shortA[0].beat, 4);
    assert.equal(shortA[0].downbeat, true);
    assert.equal(shortA[0].meta.downbeat, true);

    const full = chartFromScore(MOCK_SCORE, 'full');
    assert.equal(full.length, 204); // 208 - 4 count-in beats
    assert.equal(full.at(-1).beat, 207);

    const lanesUsed = new Set(shortA.map((t) => t.lane));
    assert.equal(lanesUsed.size, LANES);
    for (const t of shortA) {
      assert.ok(t.lane >= 0 && t.lane < LANES);
      assert.equal(t.meta.lane, t.lane);
    }
  });

  it('acceptInput matches only the target lane', () => {
    const target = { id: 4, beat: 4, lane: 2, meta: { lane: 2, downbeat: true } };
    assert.deepEqual(acceptInput(target, { lane: 2 }), { hit: true, bonus: 0 });
    assert.deepEqual(acceptInput(target, { lane: 1 }), { hit: false, reason: 'wrong-action' });
    assert.deepEqual(acceptInput(target, null), { hit: false, reason: 'wrong-action' });
  });

  it('actionForTarget and wrongActionForTarget return consistent lane descriptors', () => {
    for (let lane = 0; lane < LANES; lane++) {
      const target = { id: 4 + lane, beat: 4 + lane, lane, meta: { lane, downbeat: lane === 0 } };
      const right = actionForTarget(target);
      const wrong = wrongActionForTarget(target);
      assert.equal(right.payload.lane, lane);
      assert.equal(right.key, LANE_KEYS[lane]);
      assert.deepEqual(right.pointerNorm, [(lane + 0.5) / LANES, 0.5]);
      assert.equal(wrong.payload.lane, (lane + 1) % LANES);
      assert.equal(wrong.key, LANE_KEYS[(lane + 1) % LANES]);
      assert.equal(acceptInput(target, right.payload).hit, true);
      assert.equal(acceptInput(target, wrong.payload).hit, false);
    }
  });

  it('integrates with createJudge for right-lane hits and wrong-lane misses', () => {
    const chart = chartFromScore(MOCK_SCORE, 'short').slice(0, 4);
    const beatSec = 60 / MOCK_SCORE.bpm;
    const targets = chart.map((c) => ({ id: c.id, time: c.beat * beatSec, meta: c.meta }));
    const judge = createJudge({ targets, accept: acceptInput });
    const flight = createFlightState();

    // Target 0: perfect right lane
    judge.press(targets[0].time, 'key', actionForTarget(targets[0]).payload);
    // Target 1: on time but wrong lane -> miss with reason 'wrong-action'
    judge.press(targets[1].time, 'key', wrongActionForTarget(targets[1]).payload);
    // Target 2: good right lane (+60ms)
    judge.press(targets[2].time + 0.06, 'key', actionForTarget(targets[2]).payload);
    // Target 3: unpressed -> silent miss after settle

    const made1 = judge.step(targets[2].time + 0.1, targets[2].time + 0.1);
    for (const j of made1) applyJudgement(flight, j);

    const settleT = judge.settlesAt + 0.2;
    judge.step(settleT, settleT);
    const made2 = judge.step(settleT + 0.2, settleT + 0.2);
    for (const j of made2) applyJudgement(flight, j);

    const res = judge.result();
    assert.equal(res.counts.perfect, 1);
    assert.equal(res.counts.good, 1);
    assert.equal(res.counts.miss, 2);
    assert.equal(res.judgements[1].reason, 'wrong-action');
    assert.equal(flight.boosts, 2);
    assert.equal(flight.altitude, 10 + 4 - 2 + 2 - 2);
  });
});
