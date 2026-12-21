import type { CaptureMetadata } from './capture.js';

export type FileChange = 'added' | 'removed' | 'changed' | 'unchanged' | 'unchecked';
export interface ProvenanceFile {
  readonly name: string;
  readonly change: FileChange;
}

/** Compare recorded hashes only. Absence of a hash inventory means unknown coverage. */
export function provenanceFiles(
  reference: CaptureMetadata,
  current: CaptureMetadata,
): readonly ProvenanceFile[] {
  const before = reference.provenance?.files;
  const after = current.provenance?.files;
  const names = new Set([
    ...(reference.configurationFiles ?? []),
    ...(current.configurationFiles ?? []),
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
  ]);
  return [...names].toSorted().map((name) => {
    const a = before?.[name];
    const b = after?.[name];
    const change: FileChange =
      !before || !after
        ? 'unchecked'
        : a && b
          ? a === b
            ? 'unchanged'
            : 'changed'
          : a
            ? 'removed'
            : b
              ? 'added'
              : 'unchecked';
    return { name, change };
  });
}
