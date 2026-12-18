import { test } from 'node:test';
import assert from 'node:assert/strict';
import { create, step, height, beadX } from './core.mjs';

test('a quick press rings immediately, repeats at the same slot in eight beats and clears', () => {
  for (const aspect of [1.6, .46]) {
    const m = create(), notes = [];
    const play = n => notes.push(n);
    const pos = { x: .5 - 1.35 / (height(aspect) * aspect), y: .3, aspect };
    step(m, { ...pos, pressed: true }, 1/60, 1.6, play);
    for (let t = 2; t <= 9; t++) step(m, pos, 1/60, t, play);
    assert.deepEqual(notes, [0, 0]);
    assert.equal(m.progress.value, 1);
    step(m, { aspect, pressed: true, x: .5 + beadX(1) / (height(aspect) * aspect), y: .5 + 1.5 / height(aspect) }, 1/60, 9.1, play);
    step(m, pos, 1/60, 17, play);
    assert.equal(m.progress.value, 0);
    assert.deepEqual(notes, [0, 0]);
  }
});

test('a sweep rings each newly touched bell once and can overwrite a slot', () => {
  const m = create(), notes = [];
  for (const x of [.3, .31, .42, .56, .7]) step(m, { down: true, x, y: .5, aspect: 1.5 }, 1/60, 0, n => notes.push(n));
  assert.deepEqual(notes, [0, 1, 2, 3]);
  assert.equal(m.loop[0], 3);
});
