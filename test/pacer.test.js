import assert from 'node:assert/strict';
import test from 'node:test';
import { createPacer } from '../src/core/pacer.js';

const frame = (chest) => ({ chest, breathingRate: null, pulseRate: null, hrvRmssd: null, t: 0, facePresent: true });

test('the pacer starts from the measured rate and eases to the target', () => {
  const pacer = createPacer({ startRate: 18, targetRate: 6, rampMs: 10_000, holdMs: 20_000 });
  const start = pacer.update(frame(0.5), 0);
  assert.ok(Math.abs(start.currentRate - 18) < 0.01);
  const end = pacer.update(frame(0.5), 10_000);
  assert.ok(Math.abs(end.currentRate - 6) < 0.01);
});

test('the circle follows the chest trace once one exists', () => {
  const pacer = createPacer({ startRate: 12 });
  for (let i = 0; i < 40; i += 1) pacer.update(frame(i % 2 === 0 ? 0 : 1), i * 250);
  const high = pacer.update(frame(1), 10_000);
  const low = pacer.update(frame(0), 10_250);
  assert.equal(high.mode, 'trace');
  assert.ok(high.radius > low.radius);
  assert.equal(high.instruction, 'in');
  assert.equal(low.instruction, 'out');
});

test('without a trace it falls back to a timed circle and says so', () => {
  const pacer = createPacer({ startRate: 12 });
  const state = pacer.update(frame(null), 1_000);
  assert.equal(state.mode, 'timed');
  assert.ok(state.radius >= 0 && state.radius <= 1);
});

test('the break ends when the hold time is up', () => {
  const pacer = createPacer({ startRate: 12, holdMs: 5_000 });
  assert.equal(pacer.update(frame(0.5), 4_999).done, false);
  assert.equal(pacer.update(frame(0.5), 5_000).done, true);
});

test('an absurd start rate is clamped instead of trusted', () => {
  const pacer = createPacer({ startRate: 200, targetRate: 40 });
  const state = pacer.update(frame(0.5), 0);
  assert.ok(state.currentRate <= 30);
  assert.ok(state.currentRate >= 4);
});
