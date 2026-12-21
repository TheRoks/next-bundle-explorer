import type { Build, Metric, Scope } from './bundle.js';
import type { BudgetRule } from './budget.js';
import { routeKind } from './route-coverage.js';
import { routeTotals } from './totals.js';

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
): BudgetDraft {
  if (!Number.isSafeInteger(headroom) || headroom < 0 || headroom > 1000)
    throw new Error('Headroom must be an integer from 0 to 1000 percent.');
  if (maxIncrease !== undefined && (!Number.isSafeInteger(maxIncrease) || maxIncrease < 0))
    throw new Error('Maximum increase must be a nonnegative safe integer in bytes.');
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
    rules.push({
      route: route.path,
      metric,
      scope,
      maxBytes,
      ...(maxIncrease !== undefined ? { maxIncrease } : {}),
    });
  }
  return { configuration: { schemaVersion: 1, rules }, skipped };
}
