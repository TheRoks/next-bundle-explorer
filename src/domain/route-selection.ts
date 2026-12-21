import type { Route } from './bundle.js';

export type RouteGroup = 'Pages' | 'Dynamic pages' | 'API routes' | 'Internal routes';

export function routeGroup(path: string): RouteGroup {
  if (/^\/(?:_not-found|_error|404|500)(?:\/|$)/.test(path)) return 'Internal routes';
  if (/^\/api(?:\/|$)/.test(path)) return 'API routes';
  if (path.includes('[')) return 'Dynamic pages';
  return 'Pages';
}

/** Prefer a requested route, then a stable customer-facing page. */
export function preferredRoute(
  routes: readonly Route[],
  requested?: string | null,
): Route | undefined {
  const explicit = routes.find((route) => route.path === requested);
  if (explicit) return explicit;
  const home = routes.find((route) => route.path === '/');
  if (home) return home;
  const order: readonly RouteGroup[] = ['Pages', 'Dynamic pages', 'API routes', 'Internal routes'];
  return routes.toSorted(
    (a, b) =>
      order.indexOf(routeGroup(a.path)) - order.indexOf(routeGroup(b.path)) ||
      a.path.localeCompare(b.path, 'en'),
  )[0];
}
