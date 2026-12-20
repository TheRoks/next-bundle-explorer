import { assetKey, clientScripts, firstLoad } from './assets.js';
import type { Build, Metric, Scope } from './bundle.js';
import { routeTotals } from './totals.js';

export interface RouteOverview {
  readonly path: string;
  readonly bytes: number | null;
  readonly exact: boolean;
  readonly chunks: number;
  readonly sharedChunks: number;
  readonly sharedBytes: number | null;
}

/** Sharing means the same emitted asset occurs on multiple routes in this build. */
export function routeOverview(build: Build, metric: Metric, scope: Scope): RouteOverview[] {
  const routes = build.routes.map((route) => ({
    route,
    chunks: clientScripts(route).filter((chunk) => scope === 'all' || firstLoad(chunk)),
  }));
  const owners = new Map<string, Set<string>>();
  for (const { route, chunks } of routes) {
    for (const chunk of chunks) {
      const key = assetKey(chunk.file);
      const paths = owners.get(key) ?? new Set<string>();
      paths.add(route.path);
      owners.set(key, paths);
    }
  }
  return routes
    .map(({ route, chunks }) => {
      const total = routeTotals(route, metric, scope);
      const shared = chunks.filter((chunk) => (owners.get(assetKey(chunk.file))?.size ?? 0) > 1);
      const known = shared.filter((chunk) => chunk.sizes[metric] !== null);
      return {
        path: route.path,
        bytes: total.size,
        exact: total.exact,
        chunks: chunks.length,
        sharedChunks: shared.length,
        sharedBytes:
          shared.length === 0
            ? 0
            : known.length
              ? known.reduce((sum, chunk) => sum + (chunk.sizes[metric] ?? 0), 0)
              : null,
      };
    })
    .toSorted((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1) || a.path.localeCompare(b.path));
}
