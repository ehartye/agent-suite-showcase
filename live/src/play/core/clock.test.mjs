import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClockSync, readHeard } from './clock.mjs';
import { classifyRenderer, consoleGate, frameStats, isReady } from './loop.mjs';

test('readHeard prefers getOutputTimestamp and falls back while it reads zero', () => {
  const ctx = { currentTime: 5, baseLatency: 0.01, outputLatency: 0.05, getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }) };
  assert.deepEqual(readHeard(ctx, 1234), { perf: 1234, audio: 5 - 0.06, via: 'currentTime' });
  ctx.getOutputTimestamp = () => ({ contextTime: 4.93, performanceTime: 1230 });
  assert.deepEqual(readHeard(ctx, 1234), { perf: 1230, audio: 4.93, via: 'outputTimestamp' });
  // A pair from long before now (left over from before a suspend) is not trusted.
  ctx.getOutputTimestamp = () => ({ contextTime: 4.93, performanceTime: 200 });
  assert.equal(readHeard(ctx, 1234).via, 'currentTime');
  delete ctx.getOutputTimestamp;
  delete ctx.outputLatency;
  assert.equal(readHeard(ctx, 1).audio, 5 - 0.01);
});

test('the sync keeps the upper envelope of a clock that advances in chunks', () => {
  // True relation: audio = wall/1000 - 100. The context clock only moves every 10 ms (Firefox-like), so readings lag.
  const sync = createClockSync({ windowMs: 1000 });
  for (let wall = 100000; wall < 101000; wall += 1.3) {
    const chunk = Math.floor(wall / 10) * 10;
    sync.add(wall, chunk / 1000 - 100);
  }
  const truth = 100999 / 1000 - 100;
  assert.ok(Math.abs(sync.toAudio(100999) - truth) < 0.0015, `${sync.toAudio(100999) - truth}`);
  // A single latest reading would be up to a chunk late; the envelope is not.
  const latestOnly = Math.floor(100999 / 10) * 10 / 1000 - 100;
  assert.ok(Math.abs(latestOnly - truth) > 0.008);
});

test('old readings leave the window and reset forgets everything', () => {
  const sync = createClockSync({ windowMs: 1000 });
  sync.add(0, 5); // offset 5
  sync.add(2000, 2 + 1); // offset 1, the first reading is now out of the window
  assert.equal(sync.size, 1);
  assert.equal(sync.offset, 1);
  sync.reset();
  assert.equal(sync.toAudio(3000), null);
});

test('the sliding maximum matches a brute-force maximum over the window', () => {
  const sync = createClockSync({ windowMs: 50 });
  const all = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let w = 0; w < 5000; w += rnd() * 3) {
    const audio = w / 1000 + 2 - rnd() * 0.01;
    sync.add(w, audio);
    all.push({ w, off: audio - w / 1000 });
    const brute = Math.max(...all.filter((r) => r.w >= w - 50).map((r) => r.off));
    assert.equal(sync.offset, brute);
  }
});

test('event stamps do not depend on when the handler runs', () => {
  const sync = createClockSync();
  for (let w = 0; w <= 1000; w += 16) sync.add(w, w / 1000 + 3);
  // An event that happened at 500 ms maps to 3.5 s whether the handler runs 1 ms or 300 ms later.
  assert.equal(sync.toAudio(500), 3.5);
  sync.add(1300, 4.3);
  assert.equal(sync.toAudio(500), 3.5);
});

test('renderer classification, ready and console gate', () => {
  assert.equal(classifyRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'software');
  assert.equal(classifyRenderer('llvmpipe (LLVM 15.0.7, 256 bits)'), 'software');
  assert.equal(classifyRenderer('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'software');
  assert.equal(classifyRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Ti Laptop GPU (0x00002F58) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'hardware');
  assert.equal(classifyRenderer(''), 'unknown');
  assert.equal(isReady({ assembled: true, backend: 'webgl2', framesDrawn: 1 }), false);
  assert.equal(isReady({ assembled: false, backend: 'webgl2', framesDrawn: 5 }), false);
  assert.equal(isReady({ assembled: true, backend: 'unknown', framesDrawn: 5 }), false);
  assert.equal(isReady({ assembled: true, backend: 'webgl2', framesDrawn: 2 }), true);
  assert.deepEqual(consoleGate(['THREE.Clock: This module has been deprecated', 'boom'], ['THREE.Clock: This module has been deprecated']), ['boom']);
  assert.deepEqual(frameStats([16, 17, 15, 40]), { n: 4, p50: 17, p95: 40, max: 40 });
});
