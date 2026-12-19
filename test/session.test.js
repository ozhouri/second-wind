import assert from 'node:assert/strict';
import test from 'node:test';
import { compareBreak, createSession, STATE } from '../src/core/session.js';
import { emptyFrame } from '../src/core/frame.js';

const frame = (tSec, values = {}, facePresent = true) => ({
  ...emptyFrame(tSec * 1000, facePresent),
  ...values,
});

/** Feed a steady baseline for `seconds`, then whatever the test needs. */
function calibrate(session, seconds = 61, values = { breathingRate: 14, pulseRate: 68, hrvRmssd: 42 }) {
  for (let t = 0; t < seconds; t += 1) session.pushFrame(frame(t, values));
}

test('a session calibrates before it monitors', () => {
  const session = createSession({ calibrationMs: 10_000, minBaselineSamples: 5 });
  session.start(0);
  assert.equal(session.state, STATE.CALIBRATING);
  calibrate(session, 9);
  assert.equal(session.state, STATE.CALIBRATING);
  session.pushFrame(frame(10, { breathingRate: 14 }));
  assert.equal(session.state, STATE.MONITORING);
  assert.ok(session.snapshot().baseline.ready);
});

test('a sustained rise triggers exactly one break, after the hold period', () => {
  const session = createSession({ calibrationMs: 10_000, minBaselineSamples: 5, highHoldMs: 5_000, cooldownMs: 60_000 });
  session.start(0);
  calibrate(session, 10);

  // Load rises and stays high.
  for (let t = 10; t < 20; t += 1) {
    session.pushFrame(frame(t, { breathingRate: 21, pulseRate: 80, hrvRmssd: 28 }));
  }
  const snapshot = session.snapshot();
  assert.equal(snapshot.state, STATE.BREAK, 'expected a break once load held high');
  assert.equal(snapshot.breakCount, 0, 'a break counts only when it has finished');
});

test('a short spike does not trigger a break', () => {
  const session = createSession({ calibrationMs: 10_000, minBaselineSamples: 5, highHoldMs: 5_000 });
  session.start(0);
  calibrate(session, 10);
  session.pushFrame(frame(10, { breathingRate: 26, pulseRate: 95, hrvRmssd: 18 }));
  session.pushFrame(frame(11, { breathingRate: 14, pulseRate: 68, hrvRmssd: 42 }));
  assert.equal(session.state, STATE.MONITORING);
});

test('the cooldown stops a second break straight after the first', () => {
  const session = createSession({
    calibrationMs: 10_000,
    minBaselineSamples: 5,
    highHoldMs: 5_000,
    breakMs: 3_000,
    verifyWindowMs: 2_000,
    cooldownMs: 600_000,
  });
  session.start(0);
  calibrate(session, 10);
  let t = 10;
  for (; t < 30; t += 1) session.pushFrame(frame(t, { breathingRate: 21, pulseRate: 80, hrvRmssd: 28 }));
  assert.equal(session.snapshot().breakCount, 1);
  for (; t < 80; t += 1) session.pushFrame(frame(t, { breathingRate: 21, pulseRate: 80, hrvRmssd: 28 }));
  assert.equal(session.snapshot().breakCount, 1, 'no second break inside the cooldown');
});

test('losing the face pauses the session and clears the pending break', () => {
  const session = createSession({ calibrationMs: 10_000, minBaselineSamples: 5, absenceMs: 5_000, highHoldMs: 5_000 });
  session.start(0);
  calibrate(session, 10);
  for (let t = 10; t < 14; t += 1) session.pushFrame(frame(t, { breathingRate: 21, pulseRate: 80, hrvRmssd: 28 }));
  for (let t = 14; t < 25; t += 1) session.pushFrame(frame(t, {}, false));
  const snapshot = session.snapshot();
  assert.equal(snapshot.paused, true);
  assert.equal(snapshot.highForMs, 0);
  assert.match(snapshot.note, /Paused/);
  session.pushFrame(frame(26, { breathingRate: 14, pulseRate: 68, hrvRmssd: 42 }, true));
  assert.equal(session.snapshot().paused, false);
});

test('compareBreak reports recovered, flat and worse honestly', () => {
  const pre = [frame(0, { breathingRate: 20, hrvRmssd: 30 })];
  const recovered = compareBreak(pre, [frame(1, { breathingRate: 14, hrvRmssd: 42 })]);
  assert.equal(recovered.verdict, 'recovered');

  const flat = compareBreak(pre, [frame(1, { breathingRate: 19.8, hrvRmssd: 30.5 })]);
  assert.equal(flat.verdict, 'flat');

  const worse = compareBreak(pre, [frame(1, { breathingRate: 22, hrvRmssd: 26 })]);
  assert.equal(worse.verdict, 'worse');
});

test('compareBreak says unknown rather than guessing when data is missing', () => {
  assert.equal(compareBreak([], []).verdict, 'unknown');
});

test('a session stops itself at the maximum length', () => {
  const session = createSession({ calibrationMs: 10_000, minBaselineSamples: 5, maxSessionMs: 20_000 });
  session.start(0);
  calibrate(session, 10);
  session.tick(25_000);
  assert.equal(session.state, STATE.SUMMARY);
});

test('a break can be ended early and is still verified', () => {
  const session = createSession({
    calibrationMs: 10_000,
    minBaselineSamples: 5,
    highHoldMs: 3_000,
    breakMs: 60_000,
    verifyWindowMs: 2_000,
  });
  session.start(0);
  calibrate(session, 10);
  let t = 10;
  for (; t < 20; t += 1) session.pushFrame(frame(t, { breathingRate: 21, pulseRate: 80, hrvRmssd: 28 }));
  assert.equal(session.state, STATE.BREAK);
  session.skipBreak(t * 1000);
  assert.equal(session.state, STATE.VERIFY);
  for (; t < 25; t += 1) session.pushFrame(frame(t, { breathingRate: 14, pulseRate: 70, hrvRmssd: 44 }));
  assert.equal(session.state, STATE.MONITORING);
  assert.equal(session.snapshot().breaks.length, 1);
});

test('no break is proposed during calibration, however high the signal', () => {
  const session = createSession({ calibrationMs: 30_000, minBaselineSamples: 5, highHoldMs: 1_000 });
  session.start(0);
  for (let t = 0; t < 25; t += 1) session.pushFrame(frame(t, { breathingRate: 24, pulseRate: 90, hrvRmssd: 20 }));
  assert.equal(session.state, STATE.CALIBRATING);
});

test('a break can be recovered on HRV alone, with no breathing reading', () => {
  const pre = [frame(0, { breathingRate: null, hrvRmssd: 28 })];
  const post = [frame(1, { breathingRate: null, hrvRmssd: 38 })];
  const result = compareBreak(pre, post);
  assert.equal(result.verdict, 'recovered');
  assert.equal(result.deltaBreathing, null);
  assert.ok(result.deltaHrvPct > 30);
});
