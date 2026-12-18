import { test } from 'node:test';
import assert from 'node:assert/strict';
import { create, step, star } from './core.mjs';

test('a quick thrust launches, releasing settles and both altitude limits are safe', () => {
  const m = create();
  function update(input) { step(m, input, 1/60, 0, () => {}); }
  update({});
  assert.equal(m.flight, 0);
  update({ pressed: true });
  assert.ok(m.y < .5);
  for (let i = 0; i < 150; i++) update({ down: true });
  assert.equal(m.y, .22);
  for (let i = 0; i < 200; i++) update({});
  assert.equal(m.y, .81);
});

test('one-button following collects each star once, groups by threes and bounds memory', () => {
  const m = create();
  let chords = 0;
  for (let i = 0; i < 2400; i++) {
    const down = star(Math.floor(m.flight), m.flight).y < m.y;
    step(m, { pressed: i === 0, down }, 1/60, i/30, (n,v,d) => { if (d === .95) chords++; });
  }
  assert.ok(m.progress.value >= 4);
  assert.equal(chords, 3 * m.progress.value);
  assert.ok(m.collected.length <= 6);
  assert.equal(new Set(m.collected).size, m.collected.length);
});
