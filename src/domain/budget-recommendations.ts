import type { Build, Metric, Scope } from './bundle.js';
import type { BudgetRule } from './budget.js';
import { routeKind } from './route-coverage.js';
import { routeTrend } from './route-trend.js';

export interface BudgetRecommendation {
  readonly rule: BudgetRule;
  readonly samples: number;
  readonly highWater: number;
}
export interface BudgetRecommendations {
  readonly schemaVersion: 1;
  readonly recommendations: readonly BudgetRecommendation[];
  readonly skipped: readonly { readonly route: string; readonly reason: string }[];
}

/** Suggest reviewable limits from complete, comparable historical measurements. */
export function recommendBudgets(
  builds: readonly Build[],
  metric: Metric,
  scope: Scope,
  headroom: number,
): BudgetRecommendations {
  if (!Number.isSafeInteger(headroom) || headroom < 0 || headroom > 1000)
    throw new Error('Headroom must be an integer from 0 to 1000 percent.');
  const current = builds.at(-1);
  if (!current) throw new Error('At least one managed capture is required.');
  const recommendations: BudgetRecommendation[] = [];
  const skipped: { route: string; reason: string }[] = [];
  for (const route of current.routes.toSorted((a, b) => a.path.localeCompare(b.path))) {
    if (routeKind(route.path) !== 'page') continue;
    const points = routeTrend(builds, route.path, metric, scope).points;
    const values = points.flatMap((point) => (point.bytes === null ? [] : [point.bytes]));
    if (values.length < 3 || points.at(-1)?.bytes == null) {
      skipped.push({
        route: route.path,
        reason: 'Three comparable complete samples including the current capture are required.',
      });
      continue;
    }
    const highWater = Math.max(...values);
    const maxBytes = Math.ceil((highWater * (100 + headroom)) / 100);
    if (!Number.isSafeInteger(maxBytes)) {
      skipped.push({
        route: route.path,
        reason: 'Calculated limit exceeds the safe integer range.',
      });
      continue;
    }
    recommendations.push({
      rule: { route: route.path, metric, scope, maxBytes },
      samples: values.length,
      highWater,
    });
  }
  return { schemaVersion: 1, recommendations, skipped };
}
