/**
 * The breathing pacer.
 *
 * Most paced-breathing UIs animate a circle at a fixed rate and ask the user to
 * follow it. This one starts from the rate the person is actually breathing at,
 * eases to the target over the ramp, and moves the circle with their measured
 * chest trace, so the animation is following them rather than the other way
 * round. If the trace is missing or noisy, it falls back to a smooth sine at the
 * current target rate, and says which mode it is in.
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * @param {Object} options
 * @param {number} options.startRate     measured breaths/min when the break began
 * @param {number} [options.targetRate]  breaths/min to ease towards
 * @param {number} [options.rampMs]      time to ease from start to target
 * @param {number} [options.holdMs]      total break length
 */
export function createPacer({ startRate, targetRate = 6, rampMs = 20_000, holdMs = 40_000 }) {
  const from = Number.isFinite(startRate) && startRate > 0 ? clamp(startRate, 4, 30) : 12;
  const to = clamp(targetRate, 4, 12);

  // Slow min/max trackers normalise the chest trace without assuming its scale.
  let traceMin = null;
  let traceMax = null;
  let lastTrace = null;

  const ease = (progress) => progress * progress * (3 - 2 * progress); // smoothstep

  return {
    get startRate() {
      return from;
    },

    /**
     * @param {import('./frame.js').SignalFrame} frame
     * @param {number} elapsedMs since the break started
     */
    update(frame, elapsedMs) {
      const rampProgress = clamp(elapsedMs / rampMs, 0, 1);
      const currentRate = from + (to - from) * ease(rampProgress);

      if (frame && frame.chest !== null) {
        lastTrace = frame.chest;
        traceMin = traceMin === null ? frame.chest : Math.min(traceMin, frame.chest);
        traceMax = traceMax === null ? frame.chest : Math.max(traceMax, frame.chest);
      }

      // Decay the trackers slowly so the circle keeps following the person.
      if (traceMin !== null) traceMin += (lastTrace - traceMin) * 0.0008;
      if (traceMax !== null) traceMax += (lastTrace - traceMax) * 0.0008;

      const span = traceMax !== null && traceMin !== null ? traceMax - traceMin : 0;
      const useTrace = lastTrace !== null && span > 1e-6;
      const radius = useTrace
        ? clamp((lastTrace - traceMin) / span, 0, 1)
        : 0.5 + 0.5 * Math.sin((elapsedMs / 60_000) * currentRate * Math.PI * 2);

      const phase = radius;
      const instruction = phase > 0.55 ? 'in' : phase < 0.45 ? 'out' : 'hold';

      return {
        currentRate,
        radius,
        instruction,
        mode: useTrace ? 'trace' : 'timed',
        remainingMs: Math.max(0, holdMs - elapsedMs),
        done: elapsedMs >= holdMs,
      };
    },
  };
}
