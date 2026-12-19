/**
 * The one place that talks to the SmartSpectra SDK.
 *
 * A camera and a recorded file differ by one call (`useCamera` vs `useFile`).
 * Everything after that - the metrics event, the frame shape, the validation
 * hints, the stop path - is identical, so the app behaves the same whether the
 * frames come from a webcam or from a file on disk.
 *
 * Telemetry is disabled here, explicitly, and there is no code path that turns
 * it on.
 */

import {
  CameraSelection,
  SmartSpectraSDK,
  breathingMetrics,
  cardioMetrics,
  decodeMetrics,
  faceMetrics,
} from '@smartspectra/node-sdk';
import { normaliseMetrics } from '../core/frame.js';

export const REQUESTED_METRICS = [...breathingMetrics, ...cardioMetrics, ...faceMetrics];

/**
 * @param {Object} options
 * @param {string} options.apiKey
 * @param {'camera'|'file'} options.mode
 * @param {string} [options.videoPath]
 * @param {(frame: import('../core/frame.js').SignalFrame) => void} options.onFrame
 * @param {(status: {code: string, hint: string, at: number}) => void} [options.onValidation]
 * @param {(status: string) => void} [options.onStatus]
 * @param {(error: {code: number, message: string, retryable: boolean}) => void} [options.onError]
 * @param {boolean} [options.enableTelemetry] defaults to false and should stay false
 */
export function createSdkSource({
  apiKey,
  mode,
  videoPath,
  onFrame,
  onValidation,
  onStatus,
  onError,
  enableTelemetry = false,
}) {
  if (!apiKey) throw new Error('A SmartSpectra API key is required');
  if (mode === 'file' && !videoPath) throw new Error('File mode needs a video path');

  const sdk = new SmartSpectraSDK({
    apiKey,
    requestedMetrics: REQUESTED_METRICS,
    enableTelemetry,
  });

  let running = false;

  sdk.on('metrics', (buffer, timestampUs) => {
    let decoded;
    try {
      decoded = decodeMetrics(buffer);
    } catch (error) {
      onError?.({ code: -1, message: `Could not decode metrics: ${error.message}`, retryable: true });
      return;
    }
    if (Buffer.isBuffer(decoded)) return;
    onFrame?.(normaliseMetrics(decoded, timestampUs));
  });

  sdk.on('validationStatus', (code, timestampUs, hint) => {
    onValidation?.({ code: String(code), hint: hint ?? '', at: Math.round(timestampUs / 1000) });
  });

  sdk.on('processingStatus', (status) => onStatus?.(String(status)));

  sdk.on('error', (code, message, retryable) => {
    onError?.({ code, message, retryable });
  });

  return {
    get running() {
      return running;
    },

    /** Cameras that the SDK can see, without starting a session. */
    cameras() {
      try {
        return SmartSpectraSDK.availableCameras();
      } catch {
        return [];
      }
    },

    async readiness() {
      try {
        const result = await sdk.checkDeviceReadiness();
        return { verdict: result?.verdict ?? 'unknown', reason: result?.reason ?? '' };
      } catch (error) {
        return { verdict: 'unknown', reason: error.message };
      }
    },

    async start() {
      if (mode === 'camera') {
        const cameras = this.cameras();
        if (cameras.length === 0) throw new Error('No camera found');
        sdk.useCamera(CameraSelection.default);
      } else {
        sdk.useFile(videoPath);
      }
      sdk.start();
      running = true;
    },

    async stop() {
      if (!running) return;
      running = false;
      try {
        await sdk.stopAsync();
      } finally {
        await sdk.destroy();
      }
    },
  };
}
