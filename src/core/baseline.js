/**
 * Personal baseline: the first minute of a session, summarised.
 *
 * We use the median and the median absolute deviation rather than mean and
 * standard deviation, because a single bad sample (a cough, a head turn) moves
 * a mean a long way and a MAD almost not at all. A baseline without enough
 * samples, or one too scattered to be meaningful, stays "not ready" instead of
 * pretending to be a reference.
 */

const median = (values) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};

const mad = (values, centre) => {
  if (values.length === 0 || centre === null) return null;
  return median(values.map((value) => Math.abs(value - centre)));
};

/**
 * @param {{minSamples?: number, maxSpreadRatio?: number}} [options]
 */
export function createBaselineCollector(options = {}) {
  const minSamples = options.minSamples ?? 20;
  const maxSpreadRatio = options.maxSpreadRatio ?? 0.25;

  const breathing = [];
  const pulse = [];
  const hrv = [];

  return {
    /** @param {import('./frame.js').SignalFrame} frame */
    push(frame) {
      if (frame.breathingRate !== null && frame.confidence !== 0) breathing.push(frame.breathingRate);
      if (frame.pulseRate !== null) pulse.push(frame.pulseRate);
      if (frame.hrvRmssd !== null) hrv.push(frame.hrvRmssd);
    },

    get samples() {
      return breathing.length;
    },

    /** @returns {{ready: boolean, reason: string, breathingRate: number|null, pulseRate: number|null, hrvRmssd: number|null, spread: number|null, samples: number}} */
    result() {
      if (breathing.length < minSamples) {
        return {
          ready: false,
          reason: 'collecting',
          breathingRate: null,
          pulseRate: null,
          hrvRmssd: null,
          spread: null,
          samples: breathing.length,
        };
      }

      const breathingRate = median(breathing);
      const spread = mad(breathing, breathingRate);
      const tooScattered = spread !== null && breathingRate > 0 && spread / breathingRate > maxSpreadRatio;

      return {
        ready: !tooScattered,
        reason: tooScattered ? 'unstable' : 'ready',
        breathingRate,
        pulseRate: median(pulse),
        hrvRmssd: median(hrv),
        spread,
        samples: breathing.length,
      };
    },
  };
}

export { median, mad };
