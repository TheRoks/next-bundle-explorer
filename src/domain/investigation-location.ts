import { METRICS, SCOPES, type Metric, type Scope } from './bundle.js';

export const INVESTIGATION_VIEWS = [
  'routes',
  'packages',
  'modules',
  'chunks',
  'waterfall',
  'heatmap',
  'trend',
  'opportunities',
  'treemap',
  'boundaries',
  'versions',
  'landscape',
] as const;
export type InvestigationView = (typeof INVESTIGATION_VIEWS)[number];
export interface InvestigationLocation {
  readonly target: string;
  readonly reference?: string;
  readonly route: string;
  readonly referenceRoute?: string;
  readonly metric: Metric;
  readonly scope: Scope;
  readonly view: InvestigationView;
  readonly module?: string;
}

const safeText = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 2048 && !/[\0\r\n]/.test(value);
export function encodeLocation(location: InvestigationLocation): string {
  const fields: Record<string, string> = {
    target: location.target,
    route: location.route,
    metric: location.metric,
    scope: location.scope,
    view: location.view,
  };
  if (location.reference) fields.reference = location.reference;
  if (location.referenceRoute) fields.referenceRoute = location.referenceRoute;
  if (location.module) fields.module = location.module;
  return (
    '?' +
    Object.entries(fields)
      .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value))
      .join('&')
  );
}

export function decodeLocation(query: string): InvestigationLocation | null {
  const p = new Map<string, string>();
  try {
    for (const field of query.replace(/^\?/, '').split('&')) {
      const separator = field.indexOf('=');
      if (separator < 0) continue;
      const key = decodeURIComponent(field.slice(0, separator).replace(/\+/g, ' '));
      const value = decodeURIComponent(field.slice(separator + 1).replace(/\+/g, ' '));
      if (!p.has(key)) p.set(key, value);
    }
  } catch {
    return null;
  }
  const target = p.get('target'),
    route = p.get('route'),
    metric = METRICS.find((x) => x === p.get('metric')),
    scope = SCOPES.find((x) => x === p.get('scope')),
    view = INVESTIGATION_VIEWS.find((x) => x === p.get('view'));
  if (!safeText(target) || !safeText(route) || !route.startsWith('/') || !metric || !scope || !view)
    return null;
  const reference = p.get('reference'),
    referenceRoute = p.get('referenceRoute'),
    module = p.get('module');
  return {
    target,
    route,
    metric,
    scope,
    view,
    ...(safeText(reference) ? { reference } : {}),
    ...(safeText(referenceRoute) && referenceRoute.startsWith('/') ? { referenceRoute } : {}),
    ...(safeText(module) ? { module } : {}),
  };
}
