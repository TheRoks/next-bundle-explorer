import type { ClientBoundary } from './bundle.js';

export interface BoundaryChange {
  readonly path: string;
  readonly status: 'added' | 'removed' | 'changed' | 'unchanged';
  readonly before: ClientBoundary | null;
  readonly after: ClientBoundary | null;
  readonly addedImporters: readonly string[];
  readonly removedImporters: readonly string[];
}

/** Missing graph coverage is unknown, even when the other side has references. */
export function compareBoundaries(
  before: readonly ClientBoundary[] | undefined,
  after: readonly ClientBoundary[] | undefined,
): readonly BoundaryChange[] | null {
  if (!before || !after) return null;
  const left = new Map(before.map((item) => [item.path, item]));
  const right = new Map(after.map((item) => [item.path, item]));
  return [...new Set([...left.keys(), ...right.keys()])]
    .map((path): BoundaryChange => {
      const a = left.get(path) ?? null;
      const b = right.get(path) ?? null;
      const addedImporters = (b?.importers ?? [])
        .filter((item) => !a?.importers.includes(item))
        .toSorted();
      const removedImporters = (a?.importers ?? [])
        .filter((item) => !b?.importers.includes(item))
        .toSorted();
      const status = !a
        ? 'added'
        : !b
          ? 'removed'
          : addedImporters.length || removedImporters.length
            ? 'changed'
            : 'unchanged';
      return { path, status, before: a, after: b, addedImporters, removedImporters };
    })
    .toSorted(
      (a, b) =>
        Number(a.status === 'unchanged') - Number(b.status === 'unchanged') ||
        a.path.localeCompare(b.path),
    );
}
