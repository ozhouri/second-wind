import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoadTracker } from '../src/core/load.js';
import { emptyFrame } from '../src/core/frame.js';

const baseline = { breathingRate: 14, pulseRate: 68, hrvRmssd: 42, spread: 1 };
const frame = (values) => ({ ...emptyFrame(0, true), ...values });

test('sitting at baseline scores near zero', () => {
  const tracker = createLoadTracker({ baseline });
  for (let i = 0; i < 30; i += 1) tracker.push(frame({ breathingRate: 14, pulseRate: 68, hrvRmssd: 42 }));
  assert.ok(Math.abs(tracker.score) < 0.05);
});

test('a sustained rise in breathing rate pushes the score up', () => {
  const tracker = createLoadTracker({ baseline });
  for (let i = 0; i < 40; i += 1) tracker.push(frame({ breathingRate: 20, pulseRate: 78, hrvRmssd: 30 }));
  assert.ok(tracker.score > 0.9, `expected load above threshold, got ${tracker.score}`);
});

test('a single bad frame does not move the score much', () => {
  const tracker = createLoadTracker({ baseline });
  for (let i = 0; i < 30; i += 1) tracker.push(frame({ breathingRate: 14, pulseRate: 68, hrvRmssd: 42 }));
  const before = tracker.score;
  tracker.push(frame({ breathingRate: 26, pulseRate: 95, hrvRmssd: 18 }));
  assert.ok(tracker.score - before < 0.05, 'one frame must not move the score');
});

test('falling HRV counts as rising load', () => {
  const tracker = createLoadTracker({ baseline });
  for (let i = 0; i < 40; i += 1) tracker.push(frame({ breathingRate: 14, pulseRate: 68, hrvRmssd: 24 }));
  assert.ok(tracker.score > 0.5);
});

test('a tracker refuses to start without a baseline', () => {
  assert.throws(() => createLoadTracker({ baseline: { breathingRate: null } }));
});

test('the score comes back down when the person settles', () => {
  const tracker = createLoadTracker({ baseline });
  for (let i = 0; i < 40; i += 1) tracker.push(frame({ breathingRate: 20, pulseRate: 78, hrvRmssd: 30 }));
  const high = tracker.score;
  for (let i = 0; i < 60; i += 1) tracker.push(frame({ breathingRate: 14, pulseRate: 68, hrvRmssd: 42 }));
  assert.ok(tracker.score < high - 0.5, `expected the score to fall, ${high} -> ${tracker.score}`);
  assert.ok(Math.abs(tracker.score) < 0.3);
});
