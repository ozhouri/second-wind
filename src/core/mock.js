/**
 * A scripted, synthetic session.
 *
 * This exists so the UI and the state machine can be exercised without a camera
 * and without an API key, in tests and in screenshots. It is always labelled
 * "demo data" in the interface. It is never used to produce a measurement that
 * is presented as real.
 */

import { emptyFrame } from './frame.js';

const noise = (amount) => (Math.random() - 0.5) * 2 * amount;

/**
 * Build a frame for second `t` of a scripted 5 minute session:
 * calm baseline, a slow drift up while "working", a break, then recovery.
 *
 * @param {number} t seconds
 * @returns {import('./frame.js').SignalFrame}
 */
export function mockFrameAt(t) {
  let breathingRate;
  let pulseRate;
  let hrvRmssd;

  if (t < 60) {
    breathingRate = 14 + noise(0.6);
    pulseRate = 68 + noise(2);
    hrvRmssd = 42 + noise(3);
  } else if (t < 150) {
    const progress = (t - 60) / 90;
    breathingRate = 14 + 6 * progress + noise(0.7);
    pulseRate = 68 + 10 * progress + noise(2);
    hrvRmssd = 42 - 12 * progress + noise(3);
  } else if (t < 190) {
    const progress = (t - 150) / 40;
    breathingRate = 20 - 7 * progress + noise(0.5);
    pulseRate = 78 - 8 * progress + noise(2);
    hrvRmssd = 30 + 14 * progress + noise(3);
  } else {
    breathingRate = 13.4 + noise(0.6);
    pulseRate = 69 + noise(2);
    hrvRmssd = 45 + noise(3);
  }

  const phase = (t * breathingRate) / 60 * Math.PI * 2;
  const chest = 0.5 + 0.5 * Math.sin(phase);

  return {
    ...emptyFrame(t * 1000, true),
    breathingRate,
    chest,
    abdomen: chest * 0.9 + noise(0.02),
    pulseRate,
    hrvRmssd,
    confidence: 0.9,
  };
}

/** Every frame of the scripted session, one per second. */
export function mockSession(seconds = 300) {
  const frames = [];
  for (let t = 0; t <= seconds; t += 1) frames.push(mockFrameAt(t));
  return frames;
}
