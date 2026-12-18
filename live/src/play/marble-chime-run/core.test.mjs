import { test } from 'node:test';
import assert from 'node:assert/strict';
import { create, step, destination, position, barX, barY, height } from './core.mjs';

test('each switch can be reached in portrait and landscape', () => {
  for (const aspect of [.46, 1.6]) for (let i = 0; i < 16; i++) {
    const m = create(), tilt = m.tilt[i];
    const x = .5 + barX(i) / height(aspect) / aspect;
    const y = .5 - (barY(i) - 2.86) / height(aspect);
    step(m, { x, y, aspect, pressed: true }, 1/60, 0, () => {});
    assert.equal(m.tilt[i], -tilt);
  }
});

test('pearls follow the struck chime even when the switch moves again', () => {
  const m = create(), notes = [];
  const advance = (beat, pressed) => step(m, { x: .25, y: .34, aspect: 1, pressed }, 1/60, beat, n => notes.push(n));
  advance(0, true);
  advance(.5, true);
  advance(1);
  advance(1.1, true);
  assert.equal(m.balls[0].to, 5);
  assert.deepEqual(position(m.balls[0], 2), [-.5, barY(5) + .2, .38]);
  advance(2);
  assert.equal(notes.length, 5);
  assert.equal(m.progress.value, 2);
  for (let t = 2.1; t < 100; t += .1) {
    advance(t);
    assert.ok(m.balls.length <= 4);
  }
});

test('side rails keep pearls on the board, every switch has a path', () => {
  let sources = [0,1,2,3];
  for (let r = 1; r < 4; r++) {
    const next = new Set(sources.flatMap(i => [destination(i, -1), destination(i, 1)]));
    assert.equal(next.size, 4);
    assert.ok([...next].every(i => Math.floor(i/4) === r));
    sources = [...next];
  }
});

test('patient row edits can light the entire garden without aiming at a beat', () => {
  const m = create();
  let now = 0;
  const advance = (i, pressed) => {
    const x = .5 + barX(i) / height(1);
    const y = .5 - (barY(i) - 2.86) / height(1);
    step(m, { x, y, aspect: 1, pressed }, 1/60, now, () => {});
    now += 1/30;
  };
  // Leave each routing in place for two entire cycles of the four hoppers.
  for (const direction of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const tilt = (i % 2 ? -1 : 1) * direction;
      if (m.tilt[i] !== tilt) advance(i, true);
    }
    for (let n = 0; n < 400; n++) advance(0, false);
  }
  assert.equal(m.progress.value, 16);
  assert.ok(m.hit.every(beat => beat !== null));
});
