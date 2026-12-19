/**
 * Normalises a raw SmartSpectra metrics payload into the single frame shape the
 * rest of the app understands. Everything downstream (baseline, load, pacer,
 * session, UI, harness) sees only this shape, so the camera path and the
 * recorded-file path are the same code from here on.
 *
 * @typedef {Object} SignalFrame
 * @property {number} t            milliseconds, SDK capture timestamp
 * @property {number|null} breathingRate  breaths per minute
 * @property {number|null} chest          chest breathing trace sample
 * @property {number|null} abdomen        abdomen breathing trace sample
 * @property {number|null} pulseRate      beats per minute
 * @property {number|null} hrvRmssd       HRV RMSSD in ms
 * @property {number|null} confidence     confidence of the latest breathing sample
 * @property {boolean} facePresent        a face is in frame for this sample
 */

const lastValue = (series) => {
  if (!Array.isArray(series) || series.length === 0) return null;
  const value = series[series.length - 1];
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value.value === 'number' && Number.isFinite(value.value)) {
    return value.value;
  }
  return null;
};

const lastObject = (series) => {
  if (!Array.isArray(series) || series.length === 0) return null;
  return series[series.length - 1] ?? null;
};

/**
 * @param {any} metrics decoded payload from decodeMetrics()
 * @param {number} timestampUs SDK capture timestamp in microseconds
 * @param {{facePresent?: boolean}} [options]
 * @returns {SignalFrame}
 */
export function normaliseMetrics(metrics, timestampUs, options = {}) {
  const payload = metrics && typeof metrics === 'object' && !Buffer.isBuffer(metrics) ? metrics : {};

  const breathingRate = lastValue(payload.breathing?.rate);
  const chest = lastValue(payload.breathing?.upperTrace);
  const abdomen = lastValue(payload.breathing?.lowerTrace);
  const pulseRate = lastValue(payload.cardio?.pulseRate);
  const hrv = lastObject(payload.cardio?.hrv);
  const landmarks = lastValue(payload.face?.landmarks);

  const breathingSample = lastObject(payload.breathing?.rate);

  return {
    t: Math.round(Number(timestampUs) / 1000),
    breathingRate,
    chest,
    abdomen,
    pulseRate,
    hrvRmssd: hrv && typeof hrv.rmssd === 'number' && Number.isFinite(hrv.rmssd) ? hrv.rmssd : null,
    confidence:
      breathingSample && typeof breathingSample.confidence === 'number'
        ? breathingSample.confidence
        : null,
    facePresent:
      typeof options.facePresent === 'boolean'
        ? options.facePresent
        : landmarks !== null,
  };
}

/** A frame with nothing measured, used for gaps and for tests. */
export function emptyFrame(t, facePresent = false) {
  return {
    t,
    breathingRate: null,
    chest: null,
    abdomen: null,
    pulseRate: null,
    hrvRmssd: null,
    confidence: null,
    facePresent,
  };
}

/** True when the frame carries at least one usable vital sign. */
export function hasSignal(frame) {
  return (
    frame.breathingRate !== null ||
    frame.pulseRate !== null ||
    frame.hrvRmssd !== null
  );
}
