import type { Metric, Route, RouteTotal, Scope } from './bundle.js';
import { clientScripts, firstLoad, phaseOf } from './assets.js';

/** A complete zero is distinct from an unknown size or incomplete attribution. */
export function routeTotals(
  route: Route | null | undefined,
  metric: Metric,
  scope: Scope = 'initial',
): RouteTotal {
  const scripts = clientScripts(route);
  const selected = scope === 'all' ? scripts : scripts.filter(firstLoad);
  const missing = selected.filter((chunk) => chunk.sizes[metric] === null).length;
  if (route?.total != null && metric === 'raw' && scope === 'initial')
    return {
      size: route.total,
      missing: 0,
      count: selected.length,
      exact: true,
      label: 'Route diagnostics total',
      basis: 'diagnostics',
    };
  const coverageGap =
    !route ||
    (scope === 'initial' &&
      (scripts.some((chunk) => phaseOf(chunk) === 'unknown') || route.unknownGroupCoverage));
  const known = selected.length - missing;
  const size = known
    ? selected.reduce((sum, chunk) => sum + (chunk.sizes[metric] ?? 0), 0)
    : selected.length === 0 && !coverageGap
      ? 0
      : null;
  const observed = selected.some((chunk) => chunk.observed);
  const basis = scope === 'all' ? 'all' : observed ? 'observed-and-build' : 'build-first-load';
  const label =
    scope === 'all'
      ? 'All listed client JS'
      : observed
        ? 'Observed + build-listed candidates'
        : 'Build first-load candidates';
  return {
    size,
    missing,
    count: selected.length,
    exact: !coverageGap && !missing && size !== null,
    label,
    basis,
  };
}

/** Only totals with complete coverage and the same measurement basis can be compared. */
export function comparableTotals(a: RouteTotal, b: RouteTotal): boolean {
  return a.exact && b.exact && a.size !== null && b.size !== null && a.basis === b.basis;
}
