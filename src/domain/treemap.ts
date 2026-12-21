import type { AttributionGroup } from './module-attribution.js';

export interface Tile {
  readonly group: AttributionGroup;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Weighted {
  readonly group: AttributionGroup;
  readonly area: number;
}

/** Squarify positive attribution weights into a bounded rectangle. */
export function layoutTreemap(
  groups: readonly AttributionGroup[],
  width = 1000,
  height = 360,
): Tile[] {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return [];
  const sorted = groups
    .filter((group) => group.bytes !== null && group.bytes > 0)
    .toSorted((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0) || a.key.localeCompare(b.key));
  const total = sorted.reduce((sum, group) => sum + (group.bytes ?? 0), 0);
  if (!total) return [];
  const remaining = sorted.map((group): Weighted => ({
    group,
    area: ((group.bytes ?? 0) / total) * width * height,
  }));
  const tiles: Tile[] = [];
  let x = 0,
    y = 0,
    w = width,
    h = height;
  const worst = (row: readonly Weighted[], side: number): number => {
    if (!row.length || side <= 0) return Infinity;
    const sum = row.reduce((n, item) => n + item.area, 0);
    const min = Math.min(...row.map((item) => item.area));
    const max = Math.max(...row.map((item) => item.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  const place = (row: readonly Weighted[]) => {
    const area = row.reduce((sum, item) => sum + item.area, 0);
    if (w >= h) {
      const strip = Math.min(w, area / h);
      let offset = y;
      for (const item of row) {
        const size = item.area / strip;
        tiles.push({ group: item.group, x, y: offset, width: strip, height: size });
        offset += size;
      }
      x += strip;
      w = Math.max(0, w - strip);
    } else {
      const strip = Math.min(h, area / w);
      let offset = x;
      for (const item of row) {
        const size = item.area / strip;
        tiles.push({ group: item.group, x: offset, y, width: size, height: strip });
        offset += size;
      }
      y += strip;
      h = Math.max(0, h - strip);
    }
  };
  let row: Weighted[] = [];
  for (const item of remaining) {
    const side = Math.min(w, h);
    if (row.length && worst([...row, item], side) > worst(row, side)) {
      place(row);
      row = [];
    }
    row.push(item);
  }
  if (row.length) place(row);
  return tiles;
}

/** Stable color assignment across drill-down and changes in rank. */
export function treemapColor(key: string): number {
  let hash = 2166136261;
  for (const character of key) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0) % 6;
}
