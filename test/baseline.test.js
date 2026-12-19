import assert from 'node:assert/strict';
import test from 'node:test';
import { createBaselineCollector, median, mad } from '../src/core/baseline.js';
import { emptyFrame } from '../src/core/frame.js';

const frame = (breathingRate, extra = {}) => ({ ...emptyFrame(0, true), breathingRate, ...extra });

test('median and mad ignore the shape of the distribution', () => {
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
  assert.equal(mad([1, 1, 1, 9], 1), 0);
});

test('baseline is not ready before enough samples', () => {
  const collector = createBaselineCollector({ minSamples: 5 });
  for (let i = 0; i < 4; i += 1) collector.push(frame(14));
  assert.equal(collector.result().ready, false);
  assert.equal(collector.result().reason, 'collecting');
});

test('baseline becomes ready with a steady signal', () => {
  const collector = createBaselineCollector({ minSamples: 5 });
  for (let i = 0; i < 8; i += 1) collector.push(frame(14 + (i % 2 ? 0.2 : -0.2)));
  const result = collector.result();
  assert.equal(result.ready, true);
  assert.ok(Math.abs(result.breathingRate - 14) < 0.3);
  assert.equal(result.samples, 8);
});

test('a scattered signal stays unstable rather than pretending to be a baseline', () => {
  const collector = createBaselineCollector({ minSamples: 5, maxSpreadRatio: 0.1 });
  for (const value of [8, 20, 9, 22, 10, 24]) collector.push(frame(value));
  const result = collector.result();
  assert.equal(result.ready, false);
  assert.equal(result.reason, 'unstable');
});

test('missing values never enter the baseline', () => {
  const collector = createBaselineCollector({ minSamples: 2 });
  collector.push(frame(null));
  collector.push(frame(12));
  collector.push(frame(12));
  assert.equal(collector.result().samples, 2);
});
