import type { Build, Scope } from './bundle.js';
import { compareAttribution } from './attribution-comparison.js';
import { routeRegressions } from './route-regressions.js';
import type { RoutePair } from './route-pairs.js';

export interface ContributorRegression {
  readonly key: string;
  readonly name: string;
  readonly maxIncrease: number;
  readonly route: string;
  readonly routes: readonly string[];
  readonly status: 'added' | 'matched';
  readonly importers: readonly string[];
}

/** Rank complete source attribution changes per comparable route. Shared routes are never summed. */
export function contributorRegressions(
  before: Build,
  after: Build,
  kind: 'package' | 'module',
  scope: Scope,
  pairs: readonly RoutePair[] = [],
): ContributorRegression[] {
  const overview = routeRegressions(before, after, 'raw', scope, pairs);
  const left = new Map(before.routes.map((route) => [route.path, route]));
  const right = new Map(after.routes.map((route) => [route.path, route]));
  const groups = new Map<
    string,
    {
      name: string;
      maxIncrease: number;
      route: string;
      routes: Set<string>;
      status: 'added' | 'matched';
      importers: Set<string>;
    }
  >();
  for (const route of overview.routes) {
    if (route.status !== 'matched' || route.unavailable) continue;
    const a = left.get(route.referencePath ?? route.path),
      b = right.get(route.path);
    if (!a || !b) continue;
    for (const change of compareAttribution(a, b, kind, scope)) {
      if (!change.after || change.delta === null || change.delta <= 0) continue;
      const group = change.after;
      const entry = groups.get(change.key) ?? {
        name: group.name,
        maxIncrease: change.delta,
        route: route.path,
        routes: new Set<string>(),
        status: change.status === 'added' ? 'added' : 'matched',
        importers: new Set<string>(),
      };
      entry.routes.add(route.path);
      if (change.delta > entry.maxIncrease) {
        entry.maxIncrease = change.delta;
        entry.route = route.path;
      }
      for (const occurrence of group.occurrences)
        for (const edge of occurrence.module.imports) entry.importers.add(edge.path);
      groups.set(change.key, entry);
    }
  }
  return [...groups]
    .map(([key, group]) => ({
      ...group,
      key,
      routes: [...group.routes].toSorted(),
      importers: [...group.importers].toSorted().slice(0, 10),
    }))
    .toSorted(
      (a, b) =>
        b.maxIncrease - a.maxIncrease ||
        b.routes.length - a.routes.length ||
        a.name.localeCompare(b.name),
    );
}
