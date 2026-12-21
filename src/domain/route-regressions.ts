import type { Build, Metric, RouteTotal, Scope } from './bundle.js';
import { baselineCompatibility } from './baseline-compatibility.js';
import { pairRoutes, type RoutePair } from './route-pairs.js';
import { comparableTotals, routeTotals } from './totals.js';

export interface RouteRegression {
  readonly path: string;
  readonly referencePath: string | null;
  readonly explicit: boolean;
  readonly status: 'matched' | 'added' | 'removed';
  readonly reference: RouteTotal | null;
  readonly current: RouteTotal | null;
  readonly delta: number | null;
  readonly unavailable: string | null;
}

export interface RouteRegressionOverview {
  readonly routes: readonly RouteRegression[];
  readonly warnings: readonly string[];
}

/** Compare route totals only when their measurement bases and known provenance agree. */
export function routeRegressions(
  reference: Build,
  current: Build,
  metric: Metric,
  scope: Scope,
  pairs: readonly RoutePair[] = [],
): RouteRegressionOverview {
  const compatibility = baselineCompatibility(current, reference);
  const knownConflict = compatibility.issues.some(
    (issue) =>
      issue !== 'Capture provenance is unavailable.' && issue !== 'Next.js version is unknown.',
  );
  const routes = pairRoutes(reference, current, pairs).map(
    ({ reference: a, current: b, explicit }): RouteRegression => {
      const path = b?.path ?? a?.path ?? '';
      const left = a ? routeTotals(a, metric, scope) : null;
      const right = b ? routeTotals(b, metric, scope) : null;
      const status = a && b ? 'matched' : b ? 'added' : 'removed';
      const unavailable =
        !left || !right
          ? null
          : knownConflict
            ? 'Build provenance differs.'
            : !comparableTotals(left, right)
              ? 'Measurement basis or coverage differs.'
              : null;
      return {
        path,
        referencePath: a?.path ?? null,
        explicit,
        status,
        reference: left,
        current: right,
        unavailable,
        delta:
          !unavailable && left?.size != null && right?.size != null ? right.size - left.size : null,
      };
    },
  );
  return {
    routes: routes.toSorted(
      (a, b) =>
        (b.delta ?? -Infinity) - (a.delta ?? -Infinity) ||
        (a.status === 'added' ? 0 : a.status === 'removed' ? 1 : 2) -
          (b.status === 'added' ? 0 : b.status === 'removed' ? 1 : 2) ||
        a.path.localeCompare(b.path),
    ),
    warnings: [...compatibility.issues, ...compatibility.warnings],
  };
}
