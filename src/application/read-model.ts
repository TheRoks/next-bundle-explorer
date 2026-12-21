import {
  METRICS,
  type Chunk,
  type Metric,
  type Scope,
  type RouteTotal,
  EVIDENCE_STRENGTH,
} from '../domain/bundle.js';
import { filename, firstLoad } from '../domain/assets.js';
import { compare } from '../domain/comparison.js';
import { chunkChangeKinds } from '../domain/chunk-changes.js';
import { findSuspects } from '../domain/suspects.js';
import { comparableTotals, routeTotals } from '../domain/totals.js';
import type { Current, Ranked, Row, Selected, Sort, State } from './explorer.js';
export function displayedChunk(row: Row): Chunk {
  return row.target ?? row.baseline;
}

/** Pure read model for the comparison screen; independent of the browser and input formats. */
export function compareSelections(selected: Selected, metric: Metric): Current {
  const { baseline, target } = selected;
  const pairs = compare(baseline?.route, target.route);
  const kinds = baseline ? chunkChangeKinds(pairs, baseline.route, target.route) : [];
  const rows: Row[] = pairs.map((row, index) => {
    const right = row.target?.sizes[metric] ?? null;
    const left = row.baseline?.sizes[metric] ?? null;
    return {
      ...row,
      index,
      change: kinds[index] ?? null,
      left,
      right,
      delta: left !== null && right !== null ? right - left : null,
      hits: row.target ? findSuspects(row.target, {}, target.saved.patterns) : [],
      baselineHits:
        row.baseline && baseline ? findSuspects(row.baseline, {}, baseline.saved.patterns) : [],
    };
  });
  const suspects: Ranked[] = rows.flatMap((row) => {
    const chunk = row.target;
    return chunk ? row.hits.map((hit) => ({ ...hit, row, chunk })) : [];
  });
  const sortedSuspects = suspects.toSorted(
    (a, b) =>
      b.strength - a.strength ||
      (b.module.size ?? b.row.right ?? -1) - (a.module.size ?? a.row.right ?? -1),
  );
  const ranked = new Map<string, Ranked>();
  for (const hit of sortedSuspects)
    if (!ranked.has(hit.module.path)) ranked.set(hit.module.path, hit);
  return { ...selected, rows, ranked: [...ranked.values()] };
}

export function availableMetrics(selected: Selected): Metric[] {
  return METRICS.filter((metric) =>
    [selected.baseline, selected.target].some((selection) => {
      if (!selection) return false;
      const { route } = selection;
      return (
        (metric === 'raw' && route.total !== null) ||
        route.chunks.some((chunk) => chunk.sizes[metric] !== null)
      );
    }),
  );
}

const increase = (row: Row) =>
  row.change === 'added' ? row.right : row.change === 'matched' ? row.delta : null;

const rowName = (row: Row) => filename(displayedChunk(row).file);

const byName = (a: Row, b: Row) => rowName(a).localeCompare(rowName(b));

export function filterRows(
  rows: readonly Row[],
  state: Pick<State, 'search' | 'filter' | 'sort'>,
): Row[] {
  const query = state.search.trim().toLowerCase();
  const matches = rows.filter((row) => {
    if (['added', 'removed', 'uncertain'].includes(state.filter) && row.change !== state.filter)
      return false;
    if (state.filter === 'suspect' && !row.hits.length) return false;
    if (state.filter === 'interaction' && !row.target?.interactionLoaded) return false;
    if (state.filter === 'initial' && !(row.target && firstLoad(row.target))) return false;
    if (state.filter === 'deferred' && !(row.target && !firstLoad(row.target))) return false;
    return (
      !query ||
      [row.target, row.baseline].some(
        (chunk) =>
          chunk &&
          [
            chunk.file,
            ...chunk.modules.flatMap((module) => [
              module.path,
              module.component,
              ...module.imports.map((edge) => edge.path),
            ]),
          ].some((value) => value.toLowerCase().includes(query)),
      )
    );
  });
  const comparators = {
    name: byName,
    size: (a: Row, b: Row) => (b.right ?? b.left ?? -1) - (a.right ?? a.left ?? -1) || byName(a, b),
    delta: (a: Row, b: Row) => {
      return (increase(b) ?? -Infinity) - (increase(a) ?? -Infinity) || byName(a, b);
    },
  } satisfies Record<Sort, (a: Row, b: Row) => number>;
  return matches.toSorted(comparators[state.sort]);
}

export interface ComparisonSummary {
  readonly baseline: RouteTotal | null;
  readonly target: RouteTotal;
  readonly delta: number | null;
  readonly matched: number;
  readonly added: number;
  readonly removed: number;
  readonly uncertain: number;
  readonly observedSuspects: number;
  readonly flaggedChunks: number;
}
export function summarize(current: Current, metric: Metric, scope: Scope): ComparisonSummary {
  const baseline = current.baseline ? routeTotals(current.baseline.route, metric, scope) : null;
  const target = routeTotals(current.target.route, metric, scope);
  const delta =
    baseline && comparableTotals(baseline, target) && baseline.size !== null && target.size !== null
      ? target.size - baseline.size
      : null;
  return {
    baseline,
    target,
    delta,
    matched: current.rows.filter((row) => row.baseline && row.target).length,
    added: current.rows.filter((row) => row.change === 'added').length,
    removed: current.rows.filter((row) => row.change === 'removed').length,
    uncertain: current.rows.filter((row) => row.change === 'uncertain').length,
    observedSuspects: current.ranked.filter((hit) => hit.strength === EVIDENCE_STRENGTH.observed)
      .length,
    flaggedChunks: current.rows.filter((row) => row.hits.length).length,
  };
}
export function paginate<T>(items: readonly T[], requestedPage: number, pageSize: number) {
  const pages = Math.ceil(items.length / pageSize);
  const page = Math.max(0, Math.min(requestedPage, pages - 1));
  return {
    page,
    pages,
    items: items.slice(page * pageSize, (page + 1) * pageSize),
    count: items.length,
  };
}
