/**
 * The session state machine.
 *
 * idle -> calibrating -> monitoring -> break -> verify -> monitoring -> ... -> summary
 *
 * The rules that matter:
 * - A break is proposed only when load has stayed high for a while, never on a
 *   single frame, and never twice within the cooldown.
 * - When the break ends, the app measures whether it worked instead of assuming
 *   it did, and says "no change" when there is no change.
 * - If the face leaves the frame, the session pauses itself: no signal, no
 *   conclusions.
 *
 * The module has no timers of its own. Time comes from frame timestamps (or an
 * explicit tick), which is what makes it testable with synthetic sessions.
 */

import { createBaselineCollector } from './baseline.js';
import { createLoadTracker } from './load.js';
import { createPacer } from './pacer.js';

export const STATE = {
  IDLE: 'idle',
  CALIBRATING: 'calibrating',
  MONITORING: 'monitoring',
  BREAK: 'break',
  VERIFY: 'verify',
  SUMMARY: 'summary',
};

export const DEFAULT_CONFIG = {
  calibrationMs: 60_000,
  calibrationGiveUpMs: 120_000,
  minBaselineSamples: 20,
  highThreshold: 0.9,
  lowThreshold: 0.45,
  highHoldMs: 30_000,
  cooldownMs: 10 * 60_000,
  breakMs: 40_000,
  verifyWindowMs: 30_000,
  absenceMs: 15_000,
  maxSessionMs: 90 * 60_000,
  historyLimit: 900,
  preBreakFrames: 120,
};

const mean = (values) => (values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length);

const pick = (frames, key) => frames.map((frame) => frame[key]).filter((value) => value !== null && Number.isFinite(value));

/**
 * Compare the window before a break with the window after it.
 * @returns {{verdict: 'recovered'|'flat'|'worse'|'unknown', breathingBefore: number|null, breathingAfter: number|null, hrvBefore: number|null, hrvAfter: number|null, deltaBreathing: number|null, deltaHrvPct: number|null}}
 */
export function compareBreak(preFrames, postFrames) {
  const breathingBefore = mean(pick(preFrames, 'breathingRate'));
  const breathingAfter = mean(pick(postFrames, 'breathingRate'));
  const hrvBefore = mean(pick(preFrames, 'hrvRmssd'));
  const hrvAfter = mean(pick(postFrames, 'hrvRmssd'));

  const deltaBreathing =
    breathingBefore !== null && breathingAfter !== null ? breathingAfter - breathingBefore : null;
  const deltaHrvPct =
    hrvBefore !== null && hrvAfter !== null && hrvBefore > 0
      ? ((hrvAfter - hrvBefore) / hrvBefore) * 100
      : null;

  let verdict = 'unknown';
  if (deltaBreathing !== null || deltaHrvPct !== null) {
    const breathingDown = deltaBreathing !== null && deltaBreathing <= -1;
    const hrvUp = deltaHrvPct !== null && deltaHrvPct >= 10;
    const breathingUp = deltaBreathing !== null && deltaBreathing >= 1;
    const hrvDown = deltaHrvPct !== null && deltaHrvPct <= -10;

    if (breathingDown || hrvUp) verdict = 'recovered';
    else if (breathingUp && hrvDown) verdict = 'worse';
    else verdict = 'flat';
  }

  return { verdict, breathingBefore, breathingAfter, hrvBefore, hrvAfter, deltaBreathing, deltaHrvPct };
}

export function createSession(config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  let state = STATE.IDLE;
  let startedAt = null;
  let stateSince = null;
  let baseline = null;
  let baselineCollector = null;
  let loadTracker = null;
  let pacer = null;
  let highSince = null;
  let lastBreakEndedAt = null;
  let breakStartedAt = null;
  let verifyStartedAt = null;
  let preBreakFrames = [];
  let verifyFrames = [];
  let preBreakSnapshot = [];
  let breaks = [];
  let history = [];
  let lastFrame = null;
  let lastSeenFaceAt = null;
  let paused = false;
  let pausedSince = null;
  let lastVerdict = null;
  let lastScore = 0;
  let note = 'Camera off';

  const now = () => (lastFrame ? lastFrame.t : 0);

  function setState(next, at) {
    state = next;
    stateSince = at;
  }

  function recordHistory(frame) {
    history.push({
      t: frame.t,
      breathingRate: frame.breathingRate,
      pulseRate: frame.pulseRate,
      hrvRmssd: frame.hrvRmssd,
      score: lastScore,
    });
    if (history.length > cfg.historyLimit) history.shift();
  }

  function beginBreak(at) {
    const recent = preBreakFrames.slice(-cfg.preBreakFrames);
    preBreakSnapshot = recent.slice(-Math.round(cfg.verifyWindowMs / 1000));
    const breathing = pick(recent, 'breathingRate');
    pacer = createPacer({
      startRate: mean(breathing.slice(-10)) ?? baseline?.breathingRate ?? 12,
      holdMs: cfg.breakMs,
    });
    breakStartedAt = at;
    setState(STATE.BREAK, at);
    note = 'Break: follow the circle';
  }

  function finishBreak(at) {
    verifyFrames = [];
    verifyStartedAt = at;
    setState(STATE.VERIFY, at);
    note = 'Comparing the thirty seconds before the break with thirty after';
  }

  function finishVerify(at) {
    const comparison = compareBreak(preBreakSnapshot, verifyFrames);
    lastVerdict = comparison;
    breaks.push({
      startedAt: breakStartedAt,
      endedAt: at,
      before: comparison.breathingBefore,
      after: comparison.breathingAfter,
      verdict: comparison.verdict,
    });
    lastBreakEndedAt = at;
    highSince = null;
    pacer = null;
    setState(STATE.MONITORING, at);
    note =
      comparison.verdict === 'recovered'
        ? 'Breathing settled'
        : comparison.verdict === 'worse'
          ? 'Still elevated after the break'
          : 'No clear change after the break';
  }

  return {
    get state() {
      return state;
    },
    get config() {
      return cfg;
    },

    start(at) {
      startedAt = at;
      baselineCollector = createBaselineCollector({ minSamples: cfg.minBaselineSamples });
      baseline = null;
      loadTracker = null;
      breaks = [];
      history = [];
      lastVerdict = null;
      lastScore = 0;
      highSince = null;
      lastBreakEndedAt = null;
      paused = false;
      pausedSince = null;
      note = 'Sit still, face and chest in view';
      setState(STATE.CALIBRATING, at);
    },

    stop(at) {
      setState(STATE.SUMMARY, at ?? now());
      note = 'Session finished';
    },

    /** @param {import('./frame.js').SignalFrame} frame */
    pushFrame(frame) {
      lastFrame = frame;
      const at = frame.t;

      if (state === STATE.IDLE) return this.snapshot();

      // Presence tracking: no face for a while means we stop drawing conclusions.
      if (frame.facePresent) {
        lastSeenFaceAt = at;
        if (paused) {
          paused = false;
          pausedSince = null;
          note = 'Back in frame';
        }
      } else if (!paused && lastSeenFaceAt !== null && at - lastSeenFaceAt >= cfg.absenceMs) {
        paused = true;
        pausedSince = at;
        highSince = null;
        note = 'Paused: no face in frame';
      }

      if (state === STATE.CALIBRATING) {
        baselineCollector.push(frame);
        const result = baselineCollector.result();
        if (at - startedAt >= cfg.calibrationMs) {
          if (result.ready) {
            baseline = result;
            loadTracker = createLoadTracker({ baseline: result });
            setState(STATE.MONITORING, at);
            note = 'Session running';
          } else if (at - startedAt >= cfg.calibrationGiveUpMs) {
            note =
              result.reason === 'unstable'
                ? 'Baseline too noisy: hold still and keep even light on your face'
                : 'Not enough signal: move closer to the camera';
          }
        }
        recordHistory(frame);
        return this.snapshot();
      }

      if (state === STATE.MONITORING) {
        if (paused) {
          recordHistory(frame);
          return this.snapshot();
        }

        const { score } = loadTracker.push(frame);
        lastScore = score;

        preBreakFrames.push(frame);
        if (preBreakFrames.length > cfg.preBreakFrames) preBreakFrames.shift();

        if (score >= cfg.highThreshold) {
          if (highSince === null) highSince = at;
          const cooledDown = lastBreakEndedAt === null || at - lastBreakEndedAt >= cfg.cooldownMs;
          if (at - highSince >= cfg.highHoldMs && cooledDown) beginBreak(at);
        } else if (score < cfg.lowThreshold) {
          highSince = null;
        }

        recordHistory(frame);
        return this.snapshot();
      }

      if (state === STATE.BREAK) {
        pacer.update(frame, at - breakStartedAt);
        recordHistory(frame);
        if (at - breakStartedAt >= cfg.breakMs) finishBreak(at);
        return this.snapshot();
      }

      if (state === STATE.VERIFY) {
        verifyFrames.push(frame);
        recordHistory(frame);
        if (at - verifyStartedAt >= cfg.verifyWindowMs) finishVerify(at);
        return this.snapshot();
      }

      return this.snapshot();
    },

    /** End a break early, at the user's request. It still gets verified. */
    skipBreak(at) {
      if (state !== STATE.BREAK) return this.snapshot();
      finishBreak(at ?? now());
      return this.snapshot();
    },

    /** Advance timers when no frames arrive (camera stalled, file ended). */
    tick(at) {
      if (lastFrame) lastFrame = { ...lastFrame, t: at };
      if (state === STATE.IDLE) return this.snapshot();
      if (startedAt !== null && at - startedAt >= cfg.maxSessionMs && state !== STATE.SUMMARY) {
        this.stop(at);
        return this.snapshot();
      }
      if (state === STATE.BREAK && breakStartedAt !== null && at - breakStartedAt >= cfg.breakMs) {
        finishBreak(at);
      } else if (state === STATE.VERIFY && verifyStartedAt !== null && at - verifyStartedAt >= cfg.verifyWindowMs) {
        finishVerify(at);
      }
      return this.snapshot();
    },

    snapshot() {
      const at = now();
      return {
        state,
        startedAt,
        elapsedMs: startedAt === null ? 0 : Math.max(0, at - startedAt),
        stateElapsedMs: stateSince === null ? 0 : Math.max(0, at - stateSince),
        baseline,
        score: lastScore,
        highForMs: highSince === null ? 0 : Math.max(0, at - highSince),
        breaks: breaks.map((entry) => ({ ...entry })),
        breakCount: breaks.length,
        pacer: pacer ? pacer.update(lastFrame ?? { chest: null }, at - breakStartedAt) : null,
        paused,
        pausedSince,
        lastVerdict,
        note,
        history: history.slice(-180),
        config: cfg,
      };
    },
  };
}
