import type { Build } from '../domain/bundle.js';
import type { CaptureMetadata } from '../domain/capture.js';

/** Small selector metadata. Graphs are fetched separately when selected. */
export interface BuildIndexEntry {
  readonly id: string;
  readonly name: string;
  readonly nextVersion?: string;
  readonly capture?: CaptureMetadata;
}

export function buildIndex(builds: readonly Build[]): BuildIndexEntry[] {
  return builds.map((build, index) => ({
    id: 'snapshot-' + index,
    name: build.name,
    ...(build.nextVersion ? { nextVersion: build.nextVersion } : {}),
    ...(build.capture ? { capture: build.capture } : {}),
  }));
}

/** Load the current build and its reference before mounting the dashboard. */
export function initialBuildIds(
  index: readonly BuildIndexEntry[],
  reference: string | null,
): string[] {
  const last = index.at(-1);
  if (!last) return [];
  const baseline = index.find((entry) => reference && entry.capture?.id === reference) ?? index[0];
  return index
    .filter((entry) => entry.id === last.id || entry.id === baseline?.id)
    .map((entry) => entry.id);
}

/** Resolve only the graphs requested by a local investigation link. */
export function linkedBuildIds(
  index: readonly BuildIndexEntry[],
  target: string,
  reference?: string,
): string[] | null {
  const find = (value: string) =>
    index.find((entry) => entry.id === value || entry.capture?.id === value);
  const targetEntry = find(target);
  const referenceEntry = reference ? find(reference) : undefined;
  if (!targetEntry || (reference && !referenceEntry)) return null;
  return [...new Set([...(referenceEntry ? [referenceEntry.id] : []), targetEntry.id])];
}
