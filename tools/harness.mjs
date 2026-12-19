#!/usr/bin/env node
/**
 * Headless harness: the same core the app runs, without the window.
 *
 *   node tools/harness.mjs --mock                 scripted session, no camera, no key
 *   node tools/harness.mjs --file face.mp4        real SmartSpectra SDK on a video file
 *   node tools/harness.mjs --camera               real SDK on the default camera
 *
 * Options: --json (machine-readable output), --seconds N (mock length),
 *          --speed N (mock playback speed), --api-key K or SMARTSPECTRA_API_KEY.
 */

import { createSession } from '../src/core/session.js';
import { mockSession } from '../src/core/mock.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback = null) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const asJson = flag('json');
const mode = flag('mock') ? 'mock' : flag('file') ? 'file' : flag('camera') ? 'camera' : 'mock';
const session = createSession({
  // A demo session is shorter than a working one; the real app uses the defaults.
  calibrationMs: flag('mock') ? 60_000 : 60_000,
  highHoldMs: flag('mock') ? 30_000 : 30_000,
  cooldownMs: flag('mock') ? 120_000 : 600_000,
});

const log = (message) => {
  if (!asJson) process.stderr.write(`${message}\n`);
};

let lastState = null;
let printed = 0;

function onSnapshot(snapshot, tMs) {
  if (snapshot.state !== lastState) {
    log(`[${(tMs / 1000).toFixed(0)}s] state -> ${snapshot.state} (${snapshot.note})`);
    lastState = snapshot.state;
  }
  if (!asJson && Math.round(tMs / 1000) % 15 === 0 && Math.round(tMs / 1000) !== printed) {
    printed = Math.round(tMs / 1000);
    log(
      `[${printed}s] br=${snapshot.baseline?.breathingRate?.toFixed(1) ?? '-'} load=${snapshot.score.toFixed(2)} breaks=${snapshot.breakCount}`,
    );
  }
}

async function runMock() {
  const seconds = Number(value('seconds', 300));
  const speed = Number(value('speed', 0));
  const frames = mockSession(seconds);
  session.start(frames[0].t);
  let last;
  for (const frame of frames) {
    last = session.pushFrame(frame);
    onSnapshot(last, frame.t);
    if (speed > 0) await new Promise((resolve) => setTimeout(resolve, 1000 / speed));
  }
  session.stop(frames[frames.length - 1].t);
  return session.snapshot();
}

async function runSdk(kind) {
  const apiKey = value('api-key', process.env.SMARTSPECTRA_API_KEY);
  if (!apiKey) throw new Error('Set SMARTSPECTRA_API_KEY or pass --api-key');
  const { createSdkSource } = await import('../src/adapters/smartspectra.js');

  const source = createSdkSource({
    apiKey,
    mode: kind,
    videoPath: value('file'),
    onFrame: (frame) => {
      const snapshot = session.pushFrame(frame);
      onSnapshot(snapshot, frame.t);
    },
    onValidation: (status) => log(`validation ${status.code} ${status.hint}`),
    onStatus: (status) => log(`processing ${status}`),
    onError: (error) => log(`error ${error.code} ${error.message}`),
  });

  if (kind === 'camera') {
    const readiness = await source.readiness();
    log(`readiness: ${readiness.verdict} ${readiness.reason}`);
  }

  const startedAt = Date.now();
  session.start(0);
  await source.start();

  // Run until the file ends (the SDK reports idle) or a camera session times out.
  const limitMs = kind === 'file' ? 15 * 60_000 : 60 * 60_000;
  while (Date.now() - startedAt < limitMs) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const elapsed = Date.now() - startedAt;
    session.tick(elapsed);
    if (kind === 'file' && elapsed > 5_000 && !source.running) break;
  }

  await source.stop();
  session.stop(Date.now() - startedAt);
  return session.snapshot();
}

const snapshot = mode === 'mock' ? await runMock() : await runSdk(mode);

const summary = {
  mode,
  state: snapshot.state,
  breaks: snapshot.breaks,
  breakCount: snapshot.breakCount,
  baseline: snapshot.baseline,
  lastVerdict: snapshot.lastVerdict,
  history: snapshot.history.length,
};

if (asJson) {
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
} else {
  console.log('\n--- summary ---');
  console.log(`mode: ${mode}`);
  console.log(`baseline breathing rate: ${snapshot.baseline?.breathingRate?.toFixed(1) ?? 'n/a'}`);
  console.log(`breaks taken: ${snapshot.breakCount}`);
  for (const entry of snapshot.breaks) {
    console.log(
      `  break at ${(entry.startedAt / 1000).toFixed(0)}s: ${entry.before?.toFixed(1)} -> ${entry.after?.toFixed(1)} breaths/min (${entry.verdict})`,
    );
  }
}
