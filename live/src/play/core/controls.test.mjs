import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controls } from './controls.mjs';

test('a quick Space or arrow tap survives until the next fixed step', () => {
  const c = controls();
  for (const key of ['Space', 'ArrowRight']) {
    c.key(key, true);
    c.key(key, false);
  }
  c.advance(1/60);
  assert.equal(c.input.pressed, true);
  assert.equal(c.input.released, true);
  assert.ok(c.input.dx > 0);
  c.consume();
  c.advance(1/60);
  assert.equal(c.input.pressed, false);
  assert.equal(c.input.released, false);
  assert.equal(c.input.dx, 0);
});

test('releasing one device keeps the other playing, pause clears both', () => {
  const c = controls();
  c.pointer(true);
  c.key('Space', true);
  c.pointer(false);
  assert.equal(c.input.down, true);
  assert.equal(c.input.released, false);
  c.clear();
  assert.equal(c.input.pressed, false);
  assert.equal(c.input.down, false);
});

test('captured drags clamp to the viewport and arrows continue from that point', () => {
  const c = controls();
  c.move(1.2,-.3);
  c.advance(1/60);
  assert.deepEqual([c.input.x,c.input.y],[1,0]);
  c.key('ArrowDown', true);
  c.advance(1/60);
  assert.ok(c.input.dy > 0);
  assert.equal(c.input.dx, 0);
});
