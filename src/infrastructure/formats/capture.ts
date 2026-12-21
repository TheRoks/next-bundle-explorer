import type { CaptureMetadata } from '../../domain/capture.js';
import { boolean, isRecord, record, requiredString, strings } from './json.js';

const digest = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

export const validCaptureId = (id: string) =>
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

export function decodeCapture(input: unknown): CaptureMetadata {
  const value = record(input);
  const id = requiredString(value.id, 'capture ID');
  const createdAt = requiredString(value.createdAt, 'capture date');
  const configurationFingerprint = requiredString(
    value.configurationFingerprint,
    'configuration fingerprint',
  );
  if (
    !validCaptureId(id) ||
    !Number.isFinite(Date.parse(createdAt)) ||
    !/^[0-9a-f]{64}$/.test(configurationFingerprint)
  ) {
    throw new Error('Invalid capture metadata.');
  }
  const provenance = value.provenance;
  if (
    provenance !== undefined &&
    (!isRecord(provenance) ||
      provenance.version !== 1 ||
      !digest(provenance.analyzer) ||
      !digest(provenance.configuration) ||
      !digest(provenance.dependencies) ||
      (provenance.files !== undefined &&
        (!isRecord(provenance.files) ||
          Object.entries(provenance.files).some(
            ([key, hash]) => !/^(?:app|workspace|git)\/[a-zA-Z0-9._-]+$/.test(key) || !digest(hash),
          ))))
  )
    throw new Error('Unsupported or invalid capture provenance.');
  return {
    id,
    ...(isRecord(provenance) &&
    provenance.version === 1 &&
    digest(provenance.analyzer) &&
    digest(provenance.configuration) &&
    digest(provenance.dependencies)
      ? {
          provenance: {
            version: 1 as const,
            analyzer: provenance.analyzer,
            configuration: provenance.configuration,
            dependencies: provenance.dependencies,
            ...(isRecord(provenance.files)
              ? { files: provenance.files as Record<string, string> }
              : {}),
          },
        }
      : {}),
    app: requiredString(value.app, 'application name'),
    createdAt,
    nextVersion: requiredString(value.nextVersion, 'Next.js version'),
    branch: typeof value.branch === 'string' ? value.branch : null,
    commit: typeof value.commit === 'string' ? value.commit : null,
    dirty: boolean(value.dirty),
    analyzerOptions: strings(value.analyzerOptions),
    configurationFingerprint,
    ...(value.buildOutput === 'same-command' ||
    value.buildOutput === 'verified-existing' ||
    value.buildOutput === 'unverified' ||
    value.buildOutput === 'missing'
      ? { buildOutput: value.buildOutput }
      : {}),
    ...(typeof value.buildProfile === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value.buildProfile)
      ? { buildProfile: value.buildProfile }
      : {}),
    ...(typeof value.label === 'string' && value.label.length <= 120 ? { label: value.label } : {}),
    ...(Array.isArray(value.configurationFiles)
      ? { configurationFiles: strings(value.configurationFiles) }
      : {}),
  };
}
