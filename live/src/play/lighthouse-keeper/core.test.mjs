import test from 'node:test';
import assert from 'node:assert/strict';
import { create, step } from './core.mjs';

test('boats wait indefinitely and a steady light guides them at any tempo', () => {
  const m = create(), notes = [];
  const dwell = input => {
    for (let i = 0; i < 90; i++) step(m, input, 1/60, 1.27, (...note) => notes.push(note));
  };
  dwell({ active: false });
  assert.equal(m.progress.value, 0);
  assert.equal(notes.length, 0);
  for (let i = 0; i < 12; i++) dwell({ active: true, x: m.boats.find(b => !b.safe)?.x ?? 0 });
  assert.ok(m.progress.value >= m.progress.goal);
  assert.ok(notes.length >= m.progress.value * 2);
});
