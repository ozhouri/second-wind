/**
 * Load score: how far the body has drifted from its own baseline right now.
 *
 * Each component is measured in units of "how far outside normal", not in
 * absolute numbers, so the same score means the same thing for a person who
 * breathes at 12 a minute and one who breathes at 20. The score is smoothed,
 * because a single frame is noise and a break should never be triggered by one.
 *
 * Nothing here is a medical measure. It is a relative drift indicator for
 * general wellness, and the app says so.
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * @param {Object} options
 * @param {{breathingRate: number|null, pulseRate: number|null, hrvRmssd: number|null, spread: number|null}} options.baseline
 * @param {number} [options.smoothing] EMA alpha, 0..1
 */
export function createLoadTracker({ baseline, smoothing = 0.15 } = {}) {
  if (!baseline || baseline.breathingRate === null) {
    throw new Error('createLoadTracker needs a ready baseline');
  }

  const breathingSpread = Math.max(baseline.spread ?? 0, 1); // breaths/min
  const pulseSpread = Math.max((baseline.pulseRate ?? 0) * 0.06, 3); // beats/min
  const hrvFloor = Math.max((baseline.hrvRmssd ?? 0) * 0.15, 3); // ms

  let score = 0;
  let samples = 0;
  // A median of the last five instants: one bad frame (a cough, a head turn)
  // cannot move the score, because the median ignores it.
  const recentInstants = [];
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  };

  return {
    get score() {
      return score;
    },

    get samples() {
      return samples;
    },

    /**
     * @param {import('./frame.js').SignalFrame} frame
     * @returns {{score: number, components: {breathing: number|null, pulse: number|null, hrv: number|null}}}
     */
    push(frame) {
      const components = { breathing: null, pulse: null, hrv: null };

      if (frame.breathingRate !== null) {
        components.breathing = clamp((frame.breathingRate - baseline.breathingRate) / breathingSpread, -2, 3);
      }
      if (frame.pulseRate !== null && baseline.pulseRate !== null) {
        components.pulse = clamp((frame.pulseRate - baseline.pulseRate) / pulseSpread, -2, 3);
      }
      if (frame.hrvRmssd !== null && baseline.hrvRmssd !== null) {
        // A falling HRV is a rising load, so this one is inverted.
        components.hrv = clamp((baseline.hrvRmssd - frame.hrvRmssd) / hrvFloor, -2, 3);
      }

      const available = Object.values(components).filter((value) => value !== null);
      if (available.length > 0) {
        const instant = available.reduce((sum, value) => sum + value, 0) / available.length;
        recentInstants.push(instant);
        if (recentInstants.length > 5) recentInstants.shift();
        const steadied = recentInstants.length < 3 ? instant : median(recentInstants);
        // First real sample seeds the EMA, so the score does not creep up from zero.
        score = samples === 0 ? steadied : score + smoothing * (steadied - score);
        samples += 1;
      }

      return { score, components };
    },
  };
}

export { clamp };
