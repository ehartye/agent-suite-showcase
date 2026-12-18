import test from 'node:test';
import assert from 'node:assert/strict';
import { create, step } from './core.mjs';

test('the tether sings on a quick touch and weaves a melody when held', () => {
  const m = create(), pitches = [];
  const advance = (input,i) => step(m, input, 1/60, i/30, pitch => pitches.push(pitch));
  advance({active:false},0);
  assert.deepEqual(pitches, []);
  advance({active:true, x:.2, y:.5, pressed:true},1);
  assert.equal(pitches.length, 1);
  for (let i=2; i<380; i++) advance({active:true,x:.5,y:.5,down:true},i);
  assert.ok(new Set(pitches).size > 3);
  assert.ok(m.progress.value >= m.progress.goal);
  assert.equal(m.echoes.length, 6);
});

test('free flight raises the pitch as the visitor traces upwards', () => {
  const m = create(), pitches = [];
  for (let i=0; i<150; i++) {
    step(m,{active:true, x:.5, y:i<75?1:0},1/60,i/30,pitch=>pitches.push(pitch));
  }
  assert.ok(Math.max(...pitches) >= 5);
  assert.ok(m.y < .25);
});
