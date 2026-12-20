import { METRICS, SCOPES, type Build, type Metric, type Scope } from './bundle.js';
import { routeTotals } from './totals.js';

export interface BudgetRule {
  readonly route: string;
  readonly metric: Metric;
  readonly scope: Scope;
  readonly maxBytes?: number;
  readonly maxIncrease?: number;
}
export interface BudgetResult {
  readonly rule: BudgetRule;
  readonly status: 'pass' | 'exceeded' | 'unavailable';
  readonly targetBytes: number | null;
  readonly baselineBytes: number | null;
  readonly increase: number | null;
  readonly reason: string;
}
export interface BudgetReport {
  readonly schemaVersion: 1;
  readonly target: string;
  readonly baseline: string | null;
  readonly passed: boolean;
  readonly results: readonly BudgetResult[];
}

/** Evaluate complete, comparable measurements only. Missing data can never pass a budget. */
export function evaluateBudgets(
  rules: readonly BudgetRule[],
  target: Build,
  baseline: Build | null = null,
): BudgetReport {
  const results = rules.map((rule): BudgetResult => {
    const targetRoute = target.routes.find((route) => route.path === rule.route);
    const baselineRoute = baseline?.routes.find((route) => route.path === rule.route);
    const measured = targetRoute ? routeTotals(targetRoute, rule.metric, rule.scope) : null;
    const reference = baselineRoute ? routeTotals(baselineRoute, rule.metric, rule.scope) : null;
    const targetBytes = measured?.exact ? measured.size : null;
    const baselineBytes = reference?.exact ? reference.size : null;
    const comparable = measured?.basis === reference?.basis;
    const increase =
      targetBytes !== null && baselineBytes !== null && comparable
        ? targetBytes - baselineBytes
        : null;
    const base = { rule, targetBytes, baselineBytes, increase };
    if (targetBytes === null)
      return {
        ...base,
        status: 'unavailable',
        reason: 'Target measurement is incomplete or missing.',
      };
    if (rule.maxIncrease !== undefined && increase === null)
      return {
        ...base,
        status: 'unavailable',
        reason: 'A comparable baseline measurement is required.',
      };
    const exceeded =
      (rule.maxBytes !== undefined && targetBytes > rule.maxBytes) ||
      (rule.maxIncrease !== undefined && increase !== null && increase > rule.maxIncrease);
    return {
      ...base,
      status: exceeded ? 'exceeded' : 'pass',
      reason: exceeded ? 'One or more limits exceeded.' : 'Within configured limits.',
    };
  });
  return {
    schemaVersion: 1,
    target: target.name,
    baseline: baseline?.name ?? null,
    passed: results.length > 0 && results.every((result) => result.status === 'pass'),
    results,
  };
}

export function isMetric(value: unknown): value is Metric {
  return typeof value === 'string' && (METRICS as readonly string[]).includes(value);
}
export function isScope(value: unknown): value is Scope {
  return typeof value === 'string' && (SCOPES as readonly string[]).includes(value);
}
