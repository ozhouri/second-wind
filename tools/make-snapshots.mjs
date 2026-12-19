#!/usr/bin/env node
/**
 * Generates src/renderer/mock-snapshots.js: one second of the scripted demo
 * session per entry, so the interface can be opened and reviewed without a
 * camera, an API key or Electron.
 *
 *   node tools/make-snapshots.mjs
 *
 * The file it writes is demo data and is labelled as such in the interface.
 */

import { writeFileSync } from 'node:fs';
import { createSession } from '../src/core/session.js';
import { mockSession } from '../src/core/mock.js';

const session = createSession({ calibrationMs: 60_000, highHoldMs: 30_000, cooldownMs: 600_000 });
const frames = mockSession(300);
session.start(frames[0].t);

const snapshots = [];
for (const frame of frames) {
  const snapshot = session.pushFrame(frame);
  if (Math.round(frame.t / 1000) % 1 === 0) {
    snapshots.push({
      state: snapshot.state,
      startedAt: snapshot.startedAt,
      elapsedMs: snapshot.elapsedMs,
      stateElapsedMs: snapshot.stateElapsedMs,
      baseline: snapshot.baseline
        ? {
            breathingRate: Number(snapshot.baseline.breathingRate.toFixed(1)),
            pulseRate: snapshot.baseline.pulseRate === null ? null : Math.round(snapshot.baseline.pulseRate),
            hrvRmssd: snapshot.baseline.hrvRmssd === null ? null : Math.round(snapshot.baseline.hrvRmssd),
          }
        : null,
      score: Number(snapshot.score.toFixed(2)),
      highForMs: snapshot.highForMs,
      breaks: snapshot.breaks.map((entry) => ({
        startedAt: entry.startedAt,
        verdict: entry.verdict,
        before: entry.before === null ? null : Number(entry.before.toFixed(1)),
        after: entry.after === null ? null : Number(entry.after.toFixed(1)),
      })),
      breakCount: snapshot.breakCount,
      paused: snapshot.paused,
      note: snapshot.note,
      lastVerdict: snapshot.lastVerdict
        ? {
            verdict: snapshot.lastVerdict.verdict,
            deltaBreathing:
              snapshot.lastVerdict.deltaBreathing === null
                ? null
                : Number(snapshot.lastVerdict.deltaBreathing.toFixed(1)),
            deltaHrvPct:
              snapshot.lastVerdict.deltaHrvPct === null
                ? null
                : Math.round(snapshot.lastVerdict.deltaHrvPct),
          }
        : null,
      history: snapshot.history.slice(-24).map((point) => ({
        t: point.t,
        breathingRate: point.breathingRate === null ? null : Number(point.breathingRate.toFixed(1)),
        pulseRate: point.pulseRate === null ? null : Math.round(point.pulseRate),
        hrvRmssd: point.hrvRmssd === null ? null : Math.round(point.hrvRmssd),
        score: Number(point.score.toFixed(2)),
      })),
      pacer: snapshot.pacer
        ? {
            currentRate: Number(snapshot.pacer.currentRate.toFixed(2)),
            radius: Number(snapshot.pacer.radius.toFixed(3)),
            instruction: snapshot.pacer.instruction,
            mode: snapshot.pacer.mode,
            remainingMs: Math.round(snapshot.pacer.remainingMs),
            done: snapshot.pacer.done,
          }
        : null,
    });
  }
}

// A final, finished session, so the summary state can be reviewed too.
session.stop(frames[frames.length - 1].t + 1000);
const finalSnapshot = session.snapshot();
snapshots.push({
  state: finalSnapshot.state,
  startedAt: finalSnapshot.startedAt,
  elapsedMs: finalSnapshot.elapsedMs,
  stateElapsedMs: 0,
  baseline: finalSnapshot.baseline
    ? {
        breathingRate: Number(finalSnapshot.baseline.breathingRate.toFixed(1)),
        pulseRate: finalSnapshot.baseline.pulseRate === null ? null : Math.round(finalSnapshot.baseline.pulseRate),
        hrvRmssd: finalSnapshot.baseline.hrvRmssd === null ? null : Math.round(finalSnapshot.baseline.hrvRmssd),
      }
    : null,
  score: Number(finalSnapshot.score.toFixed(2)),
  highForMs: 0,
  breaks: finalSnapshot.breaks.map((entry) => ({
    startedAt: entry.startedAt,
    verdict: entry.verdict,
    before: entry.before === null ? null : Number(entry.before.toFixed(1)),
    after: entry.after === null ? null : Number(entry.after.toFixed(1)),
  })),
  breakCount: finalSnapshot.breakCount,
  paused: false,
  note: finalSnapshot.note,
  lastVerdict: finalSnapshot.lastVerdict
    ? {
        verdict: finalSnapshot.lastVerdict.verdict,
        deltaBreathing:
          finalSnapshot.lastVerdict.deltaBreathing === null
            ? null
            : Number(finalSnapshot.lastVerdict.deltaBreathing.toFixed(1)),
        deltaHrvPct:
          finalSnapshot.lastVerdict.deltaHrvPct === null
            ? null
            : Math.round(finalSnapshot.lastVerdict.deltaHrvPct),
      }
    : null,
  history: finalSnapshot.history.slice(-24).map((point) => ({
    t: point.t,
    breathingRate: point.breathingRate === null ? null : Number(point.breathingRate.toFixed(1)),
    pulseRate: point.pulseRate === null ? null : Math.round(point.pulseRate),
    hrvRmssd: point.hrvRmssd === null ? null : Math.round(point.hrvRmssd),
    score: Number(point.score.toFixed(2)),
  })),
  pacer: null,
});

const body = `// Generated by tools/make-snapshots.mjs. Demo data, not a measurement.
window.MOCK_SNAPSHOTS = ${JSON.stringify(snapshots)};
`;
writeFileSync(new URL('../src/renderer/mock-snapshots.js', import.meta.url), body);
console.log(`wrote ${snapshots.length} snapshots, ${(body.length / 1024).toFixed(0)} KB`);
