import type { Build, Metric, Scope } from './bundle.js';
import { routeGroup } from './route-selection.js';
import { routeTotals } from './totals.js';

export type RouteKind = 'page' | 'api' | 'internal' | 'metadata' | 'unknown';

/** Classify conservatively from paths; metadata routes are not assumed to be zero bytes. */
export function routeKind(path: string): RouteKind {
  if (!path.startsWith('/') || /[?#]/.test(path)) return 'unknown';
  const group = routeGroup(path);
  if (group === 'API routes') return 'api';
  if (group === 'Internal routes' || /^\/(?:_global-error|global-error)(?:\/|$)/.test(path))
    return 'internal';
  if (
    /(?:^|\/)(?:robots\.txt|sitemap\.xml|favicon\.ico|(?:apple-)?icon(?:\.[a-z0-9]+)?|(?:opengraph|twitter)-image(?:\.[a-z0-9]+)?|manifest\.(?:json|webmanifest))$/i.test(
      path,
    )
  )
    return 'metadata';
  if (/\/[^/]+\.[a-z0-9]+$/i.test(path)) return 'unknown';
  return 'page';
}

export function routeCoverage(build: Build, metric: Metric, scope: Scope) {
  const pages = build.routes.filter((route) => routeKind(route.path) === 'page');
  const totals = pages.map((route) => routeTotals(route, metric, scope));
  const complete = totals.filter((total) => total.exact).length;
  const partial = totals.filter((total) => !total.exact && total.size !== null).length;
  const count = (kind: Exclude<RouteKind, 'page'>) =>
    build.routes.filter((route) => routeKind(route.path) === kind).length;
  return {
    complete,
    partial,
    unavailable: pages.length - complete - partial,
    api: count('api'),
    internal: count('internal'),
    metadata: count('metadata'),
    unknown: count('unknown'),
  };
}
