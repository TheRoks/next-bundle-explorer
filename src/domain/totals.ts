import type { Metric, Route, RouteTotal, Scope } from './bundle.js';
import { clientScripts, firstLoad, phaseOf } from './assets.js';

export function routeTotals(
  route: Route | null | undefined,
  metric: Metric,
  scope: Scope = 'initial',
): RouteTotal {
  const scripts = clientScripts(route);
  const selected = scope === 'all' ? scripts : scripts.filter(firstLoad);
  const unknownPhase = scripts.filter((c) => phaseOf(c) === 'unknown').length;
  const missing = selected.filter((c) => c.sizes[metric] === null).length;
  if (route?.total != null && metric === 'raw' && scope === 'initial')
    return {
      size: route.total,
      missing: 0,
      count: selected.filter((c) => c.phase === 'initial').length,
      exact: true,
      label: 'Route diagnostics total',
      basis: 'diagnostics',
    };
  const known = selected.length - missing;
  const size = known ? selected.reduce((sum, c) => sum + (c.sizes[metric] ?? 0), 0) : null;
  const coverageGap =
    scope === 'initial' && (unknownPhase > 0 || route?.unknownGroupCoverage === true);
  const phaseLabel = selected.some((c) => c.observed)
    ? 'Observed + build-listed'
    : selected.some((c) => c.phase === 'bootstrap')
      ? 'Includes bootstrap'
      : 'Build first-load';
  const basis =
    scope === 'all'
      ? 'all'
      : [
          ...new Set(
            selected.map((chunk) =>
              ['initial', 'bootstrap'].includes(chunk.phase) ? chunk.phase : phaseOf(chunk),
            ),
          ),
        ]
          .toSorted()
          .join('+');
  return {
    size,
    missing,
    count: selected.length,
    exact: !missing && !coverageGap,
    label: scope === 'all' ? 'All listed client JS' : phaseLabel,
    basis,
  };
}
