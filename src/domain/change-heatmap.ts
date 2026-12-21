import type { Chunk } from './bundle.js';
import type { ChangeKind } from './chunk-changes.js';

export interface HeatRow {
  readonly index: number;
  readonly target: Chunk | null;
  readonly baseline: Chunk | null;
  readonly change: ChangeKind | null;
  readonly right: number | null;
  readonly left: number | null;
  readonly delta: number | null;
}

export type HeatKind = 'increase' | 'decrease' | 'added' | 'removed' | 'unchanged' | 'unavailable';
export interface HeatCell {
  readonly index: number;
  readonly kind: HeatKind;
  readonly bytes: number | null;
  readonly intensity: number;
  readonly file: string;
}

/** Never infer additions or removals from uncertain matches. */
export function changeHeatmap(rows: readonly HeatRow[]): HeatCell[] {
  const values = rows.map((row) => {
    const file = (row.target ?? row.baseline)?.file ?? '';
    if (row.change === 'added')
      return { index: row.index, file, kind: 'added' as const, bytes: row.right };
    if (row.change === 'removed')
      return { index: row.index, file, kind: 'removed' as const, bytes: row.left };
    if (row.change !== 'matched' || row.delta === null)
      return { index: row.index, file, kind: 'unavailable' as const, bytes: null };
    return {
      index: row.index,
      file,
      kind:
        row.delta > 0
          ? ('increase' as const)
          : row.delta < 0
            ? ('decrease' as const)
            : ('unchanged' as const),
      bytes: row.delta,
    };
  });
  const max = Math.max(1, ...values.map((cell) => Math.abs(cell.bytes ?? 0)));
  return values
    .map((cell) => ({ ...cell, intensity: Math.abs(cell.bytes ?? 0) / max }))
    .toSorted(
      (a, b) => Math.abs(b.bytes ?? 0) - Math.abs(a.bytes ?? 0) || a.file.localeCompare(b.file),
    );
}
