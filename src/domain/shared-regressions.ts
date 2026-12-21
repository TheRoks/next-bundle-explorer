import type { Build, Chunk, Metric, Scope } from './bundle.js';
import { assetKey, firstLoad } from './assets.js';
import { compare } from './comparison.js';
import type { RoutePair } from './route-pairs.js';
import { routeKind } from './route-coverage.js';
import { routeRegressions } from './route-regressions.js';

export interface SharedContributor {
  readonly beforeFile: string;
  readonly afterFile: string;
  readonly delta: number;
  readonly routes: readonly string[];
}
export interface RegressionInvestigation {
  readonly largestRoute: { readonly path: string; readonly delta: number } | null;
  readonly shared: readonly SharedContributor[];
  readonly routeContributors: readonly SharedContributor[];
  readonly comparablePages: number;
}

function measurementSource(chunk: Chunk, metric: Metric): string {
  return metric === 'raw' || metric === 'gzip'
    ? (chunk.measured?.[metric] ?? 'analyzer')
    : 'analyzer';
}

/** Find positive changes to the same matched output across comparable page routes.
 * Shared bytes are counted once per chunk pair and never summed across route totals.
 */
export function regressionInvestigation(
  reference: Build,
  current: Build,
  metric: Metric,
  scope: Scope,
  pairs: readonly RoutePair[] = [],
): RegressionInvestigation {
  const overview = routeRegressions(reference, current, metric, scope, pairs);
  const pages = overview.routes.filter(
    (route) =>
      routeKind(route.path) === 'page' && route.status === 'matched' && route.delta !== null,
  );
  const largest = pages.find((route) => (route.delta ?? 0) > 0);
  const before = new Map(reference.routes.map((route) => [route.path, route]));
  const after = new Map(current.routes.map((route) => [route.path, route]));
  const contributors = new Map<
    string,
    { beforeFile: string; afterFile: string; delta: number; routes: Set<string> }
  >();
  const conflicted = new Set<string>();
  for (const page of pages) {
    const left = before.get(page.referencePath ?? page.path);
    const right = after.get(page.path);
    if (!left || !right) continue;
    for (const pair of compare(left, right)) {
      if (!pair.baseline || !pair.target) continue;
      const a = pair.baseline;
      const b = pair.target;
      if (scope === 'initial' && (!firstLoad(a) || !firstLoad(b))) continue;
      const x = a.sizes[metric];
      const y = b.sizes[metric];
      if (
        x === null ||
        y === null ||
        y <= x ||
        measurementSource(a, metric) !== measurementSource(b, metric)
      )
        continue;
      const beforeFile = assetKey(a.file);
      const afterFile = assetKey(b.file);
      const key = JSON.stringify([beforeFile, afterFile]);
      if (conflicted.has(key)) continue;
      const existing = contributors.get(key);
      // The same file pair with conflicting measurements cannot be treated as shared evidence.
      if (existing && existing.delta !== y - x) {
        contributors.delete(key);
        conflicted.add(key);
        continue;
      }
      if (existing) existing.routes.add(page.path);
      else
        contributors.set(key, {
          beforeFile,
          afterFile,
          delta: y - x,
          routes: new Set([page.path]),
        });
    }
  }
  const all = [...contributors.values()]
    .map((entry) => ({ ...entry, routes: [...entry.routes].toSorted() }))
    .toSorted(
      (a, b) =>
        b.delta - a.delta ||
        b.routes.length - a.routes.length ||
        a.afterFile.localeCompare(b.afterFile),
    );
  return {
    routeContributors: largest
      ? all.filter((entry) => entry.routes.includes(largest.path)).slice(0, 5)
      : [],
    largestRoute:
      largest && largest.delta !== null ? { path: largest.path, delta: largest.delta } : null,
    comparablePages: pages.length,
    shared: all.filter((entry) => entry.routes.length > 1),
  };
}
