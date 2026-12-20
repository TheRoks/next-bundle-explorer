import type { AttributionGroup } from './module-attribution.js';

export interface Tile {
  readonly group: AttributionGroup;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Divide a rectangle by weight along its longer dimension. Zero and unknown sizes are omitted. */
export function layoutTreemap(
  groups: readonly AttributionGroup[],
  width = 1000,
  height = 360,
): Tile[] {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return [];
  const weighted = groups.filter((group) => group.bytes !== null && group.bytes > 0);
  const tiles: Tile[] = [];
  function divide(
    items: readonly AttributionGroup[],
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const first = items[0];
    if (!first) return;
    if (items.length === 1) {
      tiles.push({ group: first, x, y, width: w, height: h });
      return;
    }
    const total = items.reduce((sum, item) => sum + (item.bytes ?? 0), 0);
    let index = 1,
      left = first.bytes ?? 0;
    while (index < items.length - 1) {
      const next = items[index]?.bytes ?? 0;
      if (Math.abs(total / 2 - left) <= Math.abs(total / 2 - left - next)) break;
      left += next;
      index++;
    }
    const ratio = left / total;
    if (w >= h) {
      divide(items.slice(0, index), x, y, w * ratio, h);
      divide(items.slice(index), x + w * ratio, y, w * (1 - ratio), h);
    } else {
      divide(items.slice(0, index), x, y, w, h * ratio);
      divide(items.slice(index), x, y + h * ratio, w, h * (1 - ratio));
    }
  }
  divide(weighted, 0, 0, width, height);
  return tiles;
}
