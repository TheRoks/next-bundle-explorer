import type { Chunk, Metric } from './bundle.js';
import { phaseOf } from './assets.js';

export const LOAD_LANES = [
  'observed',
  'bootstrap',
  'initial',
  'render',
  'prefetch',
  'interaction',
  'async',
  'unknown',
] as const;
export type LoadLane = (typeof LOAD_LANES)[number];

/** Evidence categories, not timestamps. A recorded request takes precedence. */
export function loadLane(chunk: Chunk): LoadLane {
  if (chunk.observed || phaseOf(chunk) === 'observed') return 'observed';
  if (chunk.interactionLoaded) return 'interaction';
  if (chunk.prefetched) return 'prefetch';
  return phaseOf(chunk);
}

export interface LaneItem {
  readonly index: number;
  readonly chunk: Chunk;
  readonly bytes: number | null;
}

export function loadLanes(
  chunks: readonly { readonly index: number; readonly chunk: Chunk }[],
  metric: Metric,
): { readonly lane: LoadLane; readonly items: readonly LaneItem[] }[] {
  return LOAD_LANES.map((lane) => ({
    lane,
    items: chunks
      .filter(({ chunk }) => loadLane(chunk) === lane)
      .map(({ index, chunk }) => ({ index, chunk, bytes: chunk.sizes[metric] }))
      .toSorted(
        (a, b) => (b.bytes ?? -1) - (a.bytes ?? -1) || a.chunk.file.localeCompare(b.chunk.file),
      ),
  })).filter((lane) => lane.items.length > 0);
}
