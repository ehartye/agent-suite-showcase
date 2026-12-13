import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createJudge, maxScore } from '../core/rhythm.mjs';
import {
  SONG,
  COUNT_IN,
  SHORT_BEATS,
  chartFromScore,
  callEventsFromScore,
  acceptInput,
  actionForTarget,
  wrongActionForTarget,
  bellFromKey,
  bellFromPointerNorm,
} from './core.mjs';

const score = JSON.parse(
  readFileSync(new URL('../../../public/scores/foundry-carillon.live.json', import.meta.url), 'utf8'),
);

test('SONG metadata matches foundry-carillon', () => {
  assert.equal(SONG.file, 'foundry-carillon.live.json');
  assert.equal(SONG.name, 'Foundry Carillon');
});

test('chartFromScore and callEventsFromScore are deterministic and paired in short mode', () => {
  const a = chartFromScore(score, 'short');
  const b = chartFromScore(score, 'short');
  const calls = callEventsFromScore(score, 'short');

  assert.deepEqual(a, b);
  assert.equal(a.length, calls.length);
  assert.ok(a.length >= 12 && a.length <= 16, `expected 12..16 targets in short mode, got ${a.length}`);

  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].bell, calls[i].bell);
    assert.equal(a[i].phraseLen, calls[i].phraseLen);
    assert.equal(a[i].callBeat, calls[i].beat);
    assert.equal(a[i].beat - a[i].callBeat, score.meter);
    assert.ok(a[i].beat < COUNT_IN + SHORT_BEATS);
    assert.ok(a[i].bell >= 0 && a[i].bell <= 3);
  }
});

test('full mode covers the whole song and grows phrase lengths 2 -> 3 -> 4 across sections', () => {
  const targets = chartFromScore(score, 'full');
  const calls = callEventsFromScore(score, 'full');
  assert.equal(targets.length, calls.length);
  assert.ok(targets.length > 60, `expected >60 targets in full mode, got ${targets.length}`);

  const lens = new Set(targets.map((t) => t.phraseLen));
  assert.deepEqual([...lens].sort((x, y) => x - y), [2, 3, 4]);
  assert.equal(targets[0].phraseLen, 2);
  assert.equal(targets.at(-1).phraseLen, 4);
  assert.ok(targets.at(-1).beat < score.lengthBeats);
});

test('acceptInput, actionForTarget, wrongActionForTarget, and key/pointer mapping', () => {
  const targets = chartFromScore(score, 'short');
  for (const t of targets) {
    const good = actionForTarget(t);
    const bad = wrongActionForTarget(t);
    assert.deepEqual(acceptInput(t, good.payload), { hit: true, bonus: 0 });
    assert.deepEqual(acceptInput(t, bad.payload), { hit: false, reason: 'wrong-action' });
    assert.equal(bellFromKey(good.key), t.meta.bell);
    assert.equal(bellFromPointerNorm(good.pointerNorm[0]), t.meta.bell);
  }
  assert.equal(bellFromKey('KeyD'), 0);
  assert.equal(bellFromKey('KeyF'), 1);
  assert.equal(bellFromKey('KeyJ'), 2);
  assert.equal(bellFromKey('KeyK'), 3);
  assert.equal(bellFromKey('Space'), null);
});

test('rhythm judge integration: perfect run vs wrong-bell run', () => {
  const secPerBeat = 60 / score.bpm;
  const chart = chartFromScore(score, 'short');
  const targets = chart.map((t) => ({ id: t.id, time: t.beat * secPerBeat, meta: t.meta }));

  // Perfect run
  const goodJudge = createJudge({ targets, accept: acceptInput });
  assert.equal(goodJudge.spacing.tight, 0);
  for (const t of targets) {
    const act = actionForTarget(t);
    goodJudge.press(t.time, 'test', act.payload);
  }
  goodJudge.step(targets.at(-1).time + 1, 100);
  goodJudge.step(targets.at(-1).time + 2, 101);
  const goodRes = goodJudge.result();
  assert.equal(goodRes.counts.perfect, targets.length);
  assert.equal(goodRes.score, maxScore(targets.length));
  assert.equal(goodRes.accuracy, 1);

  // Wrong-bell run
  const badJudge = createJudge({ targets, accept: acceptInput });
  for (const t of targets) {
    const act = wrongActionForTarget(t);
    badJudge.press(t.time, 'test', act.payload);
  }
  badJudge.step(targets.at(-1).time + 1, 100);
  badJudge.step(targets.at(-1).time + 2, 101);
  const badRes = badJudge.result();
  assert.equal(badRes.counts.miss, targets.length);
  assert.equal(badRes.score, 0);
  assert.ok(badRes.judgements.every((j) => j.reason === 'wrong-action'));
});
