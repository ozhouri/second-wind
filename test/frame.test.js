import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyFrame, hasSignal, normaliseMetrics } from '../src/core/frame.js';

test('normaliseMetrics reads the documented SDK payload shape', () => {
  const frame = normaliseMetrics(
    {
      breathing: {
        rate: [{ value: 13.7, confidence: 0.82 }],
        upperTrace: [{ value: 0.31 }],
        lowerTrace: [{ value: 0.29 }],
      },
      cardio: {
        pulseRate: [{ value: 71 }],
        hrv: [{ rmssd: 38.4, sdnn: 51.2, stable: true }],
      },
      face: { landmarks: [{ value: 468 }], blinking: [{ detected: false }] },
    },
    1_700_000_000_000,
  );

  assert.equal(frame.t, 1_700_000_000);
  assert.equal(frame.breathingRate, 13.7);
  assert.equal(frame.chest, 0.31);
  assert.equal(frame.abdomen, 0.29);
  assert.equal(frame.pulseRate, 71);
  assert.equal(frame.hrvRmssd, 38.4);
  assert.equal(frame.confidence, 0.82);
  assert.equal(frame.facePresent, true);
});

test('normaliseMetrics tolerates missing bundles', () => {
  const frame = normaliseMetrics({ breathing: { rate: [{ value: 12 }] } }, 5_000);
  assert.equal(frame.breathingRate, 12);
  assert.equal(frame.pulseRate, null);
  assert.equal(frame.hrvRmssd, null);
  assert.equal(frame.facePresent, false);
});

test('normaliseMetrics survives an undecodable payload', () => {
  const frame = normaliseMetrics(Buffer.from('nope'), 1_000);
  assert.equal(frame.breathingRate, null);
  assert.equal(hasSignal(frame), false);
});

test('emptyFrame carries no signal', () => {
  assert.equal(hasSignal(emptyFrame(0)), false);
});
