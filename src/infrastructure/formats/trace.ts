import { assetKey, isScript } from '../../domain/assets.js';
import type { AttachedTrace } from '../../domain/trace.js';
import { validCaptureId } from './capture.js';
import { record } from './json.js';

/** Accept only the sanitized attachment format used by the local dashboard. */
export function decodeAttachedTrace(input: unknown): AttachedTrace {
  const value = record(input);
  if (
    value.schemaVersion !== 1 ||
    typeof value.captureId !== 'string' ||
    !validCaptureId(value.captureId) ||
    typeof value.route !== 'string' ||
    !value.route.startsWith('/') ||
    /[?#\r\n]/.test(value.route) ||
    typeof value.observationMs !== 'number' ||
    !Number.isInteger(value.observationMs) ||
    value.observationMs < 0 ||
    value.observationMs > 30000 ||
    typeof value.blockedExternalRequests !== 'number' ||
    !Number.isSafeInteger(value.blockedExternalRequests) ||
    value.blockedExternalRequests < 0 ||
    value.policy !== 'same-origin-only; service-workers blocked' ||
    (value.prefetchAssets !== undefined &&
      (!Array.isArray(value.prefetchAssets) ||
        !value.prefetchAssets.every(
          (asset) => typeof asset === 'string' && !/[?#\r\n]/.test(asset) && isScript(asset),
        ))) ||
    !Array.isArray(value.assets) ||
    !value.assets.every(
      (asset): asset is string =>
        typeof asset === 'string' && !/[?#\r\n]/.test(asset) && isScript(asset),
    )
  )
    throw new Error('Invalid attached trace.');
  return {
    schemaVersion: 1,
    captureId: value.captureId,
    route: value.route,
    observationMs: value.observationMs,
    blockedExternalRequests: value.blockedExternalRequests,
    policy: value.policy,
    assets: [...new Set(value.assets.map(assetKey))],
    ...(Array.isArray(value.prefetchAssets)
      ? { prefetchAssets: [...new Set(value.prefetchAssets.map(assetKey))] }
      : {}),
  };
}
