import { test } from 'node:test';
import assert from 'node:assert/strict';
import { create, step } from './core.mjs';

test('pilot can cross in both dimensions, each ring lights once, melody repeats in visitor order', () => {
  const m = create(), replay = [], order = [4, 5, 0, 1, 2, 3];
  let beat = 0;
  for (const i of order) {
    const [x,y] = m.rings[i];
    for (let n = 0; n < 100 && m.order.at(-1) !== i; n++) {
      step(m, { x, y, active: true }, 1/60, beat += 1/30, () => {});
    }
  }
  assert.deepEqual(m.order, order);
  assert.equal(m.progress.value, 1);
  const old = m.rings;
  for (let i = 0; i < 106; i++) step(m, {}, 1/60, beat += 1/30, n => replay.push(n));
  assert.deepEqual(replay, order);
  assert.notEqual(m.rings, old);
  assert.deepEqual(m.order, []);
});

test('no interaction causes no notes or progress', () => {
  const m = create();
  step(m, {}, 1/60, 15, assert.fail);
  assert.deepEqual(m, create());
});
