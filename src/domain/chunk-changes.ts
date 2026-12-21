import type { Chunk, Comparison, Route } from './bundle.js';
import { clientScripts } from './assets.js';
import { identity } from './comparison.js';

export const CHANGE_KINDS = ['matched', 'added', 'removed', 'uncertain'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

const count = (chunks: readonly Chunk[]) => {
  const counts = new Map<string, number>();
  for (const chunk of chunks) counts.set(identity(chunk), (counts.get(identity(chunk)) ?? 0) + 1);
  return counts;
};

/** Unmatched files with non-unique or file-only identities may be renamed chunks. */
export function chunkChangeKinds(
  rows: readonly Comparison[],
  before: Route | null | undefined,
  after: Route,
): ChangeKind[] {
  const left = count(clientScripts(before));
  const right = count(clientScripts(after));
  return rows.map((row) => {
    if (row.target && row.baseline) return 'matched';
    const chunk = row.target ?? row.baseline;
    const key = identity(chunk);
    if ((left.get(key) ?? 0) > 0 && (right.get(key) ?? 0) > 0) return 'uncertain';
    if (key.startsWith('file:') && (row.target ? left.size : right.size)) return 'uncertain';
    return row.target ? 'added' : 'removed';
  });
}
