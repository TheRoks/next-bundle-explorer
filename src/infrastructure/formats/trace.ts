import { assetKey, isScript } from '../../domain/assets.js';
import type { AttachedTrace } from '../../domain/trace.js';
import { validCaptureId } from './capture.js';
import { record } from './json.js';

function validOptionalAssets(value: unknown): value is string[] | undefined {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.every(
        (asset) => typeof asset === 'string' && !/[?#\r\n]/.test(asset) && isScript(asset),
      ))
  );
}

function validInteraction(value: unknown): value is AttachedTrace['interaction'] {
  if (value === undefined) return true;
  const item = record(value);
  return (
    item.action === 'click' &&
    typeof item.observationMs === 'number' &&
    Number.isInteger(item.observationMs) &&
    item.observationMs >= 0 &&
    item.observationMs <= 30000
  );
}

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
    !validOptionalAssets(value.prefetchAssets) ||
    !validOptionalAssets(value.interactionAssets) ||
    !validInteraction(value.interaction) ||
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
    ...(validInteraction(value.interaction) && value.interaction
      ? {
          interaction: {
            action: value.interaction.action,
            observationMs: value.interaction.observationMs,
          },
        }
      : {}),
    ...(validOptionalAssets(value.interactionAssets) && value.interactionAssets
      ? { interactionAssets: [...new Set(value.interactionAssets.map(assetKey))] }
      : {}),
    ...(Array.isArray(value.prefetchAssets)
      ? { prefetchAssets: [...new Set(value.prefetchAssets.map(assetKey))] }
      : {}),
  };
}
