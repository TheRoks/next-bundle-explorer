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

function validSizes(value: unknown): value is AttachedTrace['scriptBodyBytes'] {
  if (value === undefined) return true;
  const sizes = record(value);
  return ['initial', 'prefetch', 'interaction'].every(
    (key) =>
      sizes[key] === null ||
      (typeof sizes[key] === 'number' &&
        Number.isSafeInteger(sizes[key]) &&
        Number(sizes[key]) >= 0),
  );
}

function nonnegative(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

function validRequests(value: unknown): value is AttachedTrace['requests'] {
  if (value === undefined) return true;
  return (
    Array.isArray(value) &&
    value.length <= 2000 &&
    value.every((raw: unknown) => {
      const item = record(raw);
      return (
        typeof item.asset === 'string' &&
        item.asset.length <= 1024 &&
        !/[?#\r\n]/.test(item.asset) &&
        isScript(item.asset) &&
        ['initial', 'prefetch', 'interaction'].includes(String(item.phase)) &&
        nonnegative(item.startMs) &&
        (item.durationMs === null || nonnegative(item.durationMs)) &&
        (item.bodyBytes === null ||
          (nonnegative(item.bodyBytes) && Number.isSafeInteger(item.bodyBytes))) &&
        ['parser', 'script', 'other'].includes(String(item.initiator))
      );
    })
  );
}

function validScenario(value: unknown): value is AttachedTrace['scenario'] {
  if (value === undefined) return true;
  const scenario = record(value);
  return (
    typeof scenario.name === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(scenario.name) &&
    typeof scenario.fingerprint === 'string' &&
    /^[0-9a-f]{64}$/.test(scenario.fingerprint)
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
    !validSizes(value.scriptBodyBytes) ||
    !validRequests(value.requests) ||
    (value.requestsTruncated !== undefined && typeof value.requestsTruncated !== 'boolean') ||
    !validScenario(value.scenario) ||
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
    ...(validSizes(value.scriptBodyBytes) && value.scriptBodyBytes
      ? {
          scriptBodyBytes: {
            initial: value.scriptBodyBytes.initial,
            prefetch: value.scriptBodyBytes.prefetch,
            interaction: value.scriptBodyBytes.interaction,
          },
        }
      : {}),
    ...(validScenario(value.scenario) && value.scenario
      ? {
          scenario: { name: value.scenario.name, fingerprint: value.scenario.fingerprint },
        }
      : {}),
    ...(validRequests(value.requests) && value.requests
      ? {
          requests: value.requests.map(
            ({ asset, phase, startMs, durationMs, bodyBytes, initiator }) => ({
              asset: assetKey(asset),
              phase,
              startMs,
              durationMs,
              bodyBytes,
              initiator,
            }),
          ),
        }
      : {}),
    ...(value.requestsTruncated === true ? { requestsTruncated: true } : {}),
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
