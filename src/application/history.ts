import type { Build } from '../domain/bundle.js';
import { captureLabel, type CaptureMetadata } from '../domain/capture.js';

export interface CapturedBuild {
  readonly metadata: CaptureMetadata;
  readonly build: Build;
}

/** History is scoped to an application; adapters own storage, processes and clocks. */
export interface HistoryStore {
  list(): Promise<readonly CaptureMetadata[]>;
  load(id: string): Promise<CapturedBuild>;
  save(capture: CapturedBuild): Promise<void>;
  reference(): Promise<string | null>;
  setReference(id: string | null): Promise<void>;
  issues(): Promise<readonly { id: string; reason: string }[]>;
  setLabel(id: string, label: string | null): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface CaptureSource {
  metadata(): Promise<CaptureMetadata>;
  capture(metadata: CaptureMetadata): Promise<Build>;
}

export async function captureBuild(
  source: CaptureSource,
  history: HistoryStore,
  label?: string,
): Promise<CapturedBuild> {
  const normalizedLabel = label === undefined ? undefined : captureLabel(label);
  let metadata: CaptureMetadata;
  try {
    metadata = await source.metadata();
    if (normalizedLabel !== undefined) metadata = { ...metadata, label: normalizedLabel };
  } catch (error) {
    throw new Error('Capture stage: metadata. Run doctor to check the app. ' + String(error), {
      cause: error,
    });
  }
  let build: Build;
  try {
    build = { ...(await source.capture(metadata)), capture: metadata };
  } catch (error) {
    throw new Error(
      'Capture stage: analysis. Run doctor and retry analyze --capture-only. ' + String(error),
      { cause: error },
    );
  }
  const result = { metadata, build };
  try {
    await history.save(result);
  } catch (error) {
    throw new Error(
      'Capture stage: save. Run doctor to check history permissions. ' + String(error),
      { cause: error },
    );
  }
  return result;
}

/** Load just the pinned reference, previous capture and current capture by default. */
export async function loadHistory(
  history: HistoryStore,
  ids: readonly string[] = [],
): Promise<Build[]> {
  const entries = await history.list();
  const reference = await history.reference();
  const recent = entries
    .slice(0, 2)
    .toReversed()
    .map((entry) => entry.id);
  const selected = ids.length
    ? ids
    : [...new Set([...(reference && !recent.includes(reference) ? [reference] : []), ...recent])];
  if (!selected.length) return [];
  if (new Set(selected).size !== selected.length) throw new Error('Capture IDs must be distinct.');
  return Promise.all(selected.map(async (id) => (await history.load(id)).build));
}

export async function pinReference(history: HistoryStore, id?: string): Promise<string> {
  const selected = id ?? (await history.list())[0]?.id;
  if (!selected) throw new Error('No saved captures. Run next-bundle-explorer analyze first.');
  await history.load(selected);
  await history.setReference(selected);
  return selected;
}
