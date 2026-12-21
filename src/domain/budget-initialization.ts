import type { Build, Metric, Scope } from './bundle.js';
import type { BudgetRule } from './budget.js';
import { routeKind } from './route-coverage.js';
import { comparableTotals, routeTotals } from './totals.js';
import { referenceRoute, type RoutePair } from './route-pairs.js';
import { baselineCompatibility } from './baseline-compatibility.js';

export interface BudgetInitialization {
  readonly schemaVersion: 1;
  readonly rules: readonly BudgetRule[];
}
export interface SkippedBudgetRoute {
  readonly route: string;
  readonly reason: string;
}
export interface BudgetDraft {
  readonly configuration: BudgetInitialization;
  readonly skipped: readonly SkippedBudgetRoute[];
}

/** Create limits from complete measurements; preserve unknowns as skipped routes. */
export function initializeBudgets(
  build: Build,
  metric: Metric,
  scope: Scope,
  headroom: number,
  maxIncrease?: number,
  baseline?: Build,
  increasePercent?: number,
  pairs: readonly RoutePair[] = [],
): BudgetDraft {
  if (!Number.isSafeInteger(headroom) || headroom < 0 || headroom > 1000)
    throw new Error('Headroom must be an integer from 0 to 1000 percent.');
  if (maxIncrease !== undefined && (!Number.isSafeInteger(maxIncrease) || maxIncrease < 0))
    throw new Error('Maximum increase must be a nonnegative safe integer in bytes.');
  if (
    increasePercent !== undefined &&
    (!Number.isSafeInteger(increasePercent) || increasePercent < 0 || increasePercent > 1000)
  )
    throw new Error('Increase percent must be an integer from 0 to 1000.');
  if (increasePercent !== undefined && (maxIncrease !== undefined || !baseline))
    throw new Error(
      'A baseline is required for a percentage increase and cannot be combined with a fixed limit.',
    );
  if (baseline && !baselineCompatibility(build, baseline).compatible)
    throw new Error('Baseline provenance is incompatible. Select a comparable capture.');
  const rules: BudgetRule[] = [];
  const skipped: SkippedBudgetRoute[] = [];
  for (const route of build.routes.toSorted((a, b) => a.path.localeCompare(b.path, 'en'))) {
    const group = routeKind(route.path);
    if (group !== 'page') {
      skipped.push({ route: route.path, reason: 'Non-page route.' });
      continue;
    }
    const total = routeTotals(route, metric, scope);
    if (!total.exact || total.size === null) {
      skipped.push({ route: route.path, reason: 'Measurement is incomplete or unavailable.' });
      continue;
    }
    const maxBytes = Math.ceil((total.size * (100 + headroom)) / 100);
    if (!Number.isSafeInteger(maxBytes)) {
      skipped.push({
        route: route.path,
        reason: 'Calculated limit exceeds the safe integer range.',
      });
      continue;
    }
    let increase = maxIncrease;
    if (increasePercent !== undefined && baseline) {
      const previous = routeTotals(
        baseline.routes.find((item) => item.path === referenceRoute(route.path, pairs)),
        metric,
        scope,
      );
      if (!comparableTotals(total, previous) || previous.size === null) {
        skipped.push({
          route: route.path,
          reason: 'Baseline measurement is incomplete or incompatible.',
        });
        continue;
      }
      increase = Math.ceil((previous.size * increasePercent) / 100);
      if (!Number.isSafeInteger(increase)) {
        skipped.push({
          route: route.path,
          reason: 'Calculated increase exceeds the safe integer range.',
        });
        continue;
      }
    }
    rules.push({
      route: route.path,
      metric,
      scope,
      maxBytes,
      ...(increase !== undefined ? { maxIncrease: increase } : {}),
    });
  }
  return { configuration: { schemaVersion: 1, rules }, skipped };
}
