import { baselineCompatibility } from './baseline-compatibility.js';
import { METRICS, SCOPES, type Build, type Metric, type RouteTotal, type Scope } from './bundle.js';
import { referenceRoute, type RoutePair } from './route-pairs.js';
import { comparableTotals, routeTotals } from './totals.js';

export interface BudgetRule {
  readonly route: string;
  readonly metric: Metric;
  readonly scope: Scope;
  readonly maxBytes?: number;
  readonly maxIncrease?: number;
}
export type BudgetStatus = 'pass' | 'exceeded' | 'unavailable';
export interface BudgetCheck {
  readonly kind: 'absolute' | 'increase';
  readonly limit: number;
  readonly actual: number | null;
  readonly status: BudgetStatus;
  readonly reason: string;
}
export interface BudgetResult {
  readonly routeId: string;
  readonly baselineRoute?: string;
  readonly rule: BudgetRule;
  readonly status: BudgetStatus;
  readonly targetBytes: number | null;
  readonly baselineBytes: number | null;
  readonly increase: number | null;
  readonly targetMeasurement: RouteTotal | null;
  readonly baselineMeasurement: RouteTotal | null;
  readonly checks: readonly BudgetCheck[];
  readonly reason: string;
}
export interface BudgetReport {
  readonly schemaVersion: 1;
  readonly target: string;
  readonly baseline: string | null;
  readonly passed: boolean;
  readonly results: readonly BudgetResult[];
}

function check(
  kind: BudgetCheck['kind'],
  limit: number,
  actual: number | null,
  unavailable: string,
): BudgetCheck {
  return actual === null
    ? { kind, limit, actual, status: 'unavailable', reason: unavailable }
    : actual > limit
      ? { kind, limit, actual, status: 'exceeded', reason: 'Limit exceeded.' }
      : { kind, limit, actual, status: 'pass', reason: 'Within limit.' };
}

/** A confirmed failure takes precedence over unavailable checks. */
export function budgetExitCode(report: BudgetReport): 0 | 1 | 2 {
  if (report.results.some((result) => result.status === 'exceeded')) return 1;
  return report.passed ? 0 : 2;
}

export function evaluateBudgets(
  rules: readonly BudgetRule[],
  target: Build,
  baseline: Build | null = null,
  allowIncompatibleBaseline = false,
  strictProvenance = false,
  pairs: readonly RoutePair[] = [],
): BudgetReport {
  const compatibility = baseline ? baselineCompatibility(target, baseline, strictProvenance) : null;
  const routeIds = new Map(
    [...new Set(rules.map((rule) => rule.route))]
      .toSorted()
      .map((route, index) => [route, 'B' + String(index + 1).padStart(3, '0')]),
  );
  const results = rules.map((rule): BudgetResult => {
    const targetRoute = target.routes.find((route) => route.path === rule.route);
    const baselineRoute = baseline?.routes.find(
      (route) => route.path === referenceRoute(rule.route, pairs),
    );
    const measured = targetRoute ? routeTotals(targetRoute, rule.metric, rule.scope) : null;
    const reference = baselineRoute ? routeTotals(baselineRoute, rule.metric, rule.scope) : null;
    const targetBytes = measured?.exact ? measured.size : null;
    const baselineBytes = reference?.exact ? reference.size : null;
    const increase =
      targetBytes !== null &&
      baselineBytes !== null &&
      measured &&
      reference &&
      comparableTotals(measured, reference) &&
      (allowIncompatibleBaseline || compatibility?.compatible)
        ? targetBytes - baselineBytes
        : null;
    const checks: BudgetCheck[] = [];
    if (rule.maxBytes !== undefined)
      checks.push(
        check(
          'absolute',
          rule.maxBytes,
          targetBytes,
          'Target measurement is incomplete or missing.',
        ),
      );
    if (rule.maxIncrease !== undefined)
      checks.push(
        check(
          'increase',
          rule.maxIncrease,
          increase,
          compatibility && !compatibility.compatible && !allowIncompatibleBaseline
            ? 'Baseline provenance differs or is unknown: ' + compatibility.issues.join(' ')
            : 'A complete, comparable baseline measurement is required.',
        ),
      );
    const status = checks.some((item) => item.status === 'exceeded')
      ? 'exceeded'
      : !checks.length || checks.some((item) => item.status === 'unavailable')
        ? 'unavailable'
        : 'pass';
    return {
      rule,
      ...(baselineRoute && baselineRoute.path !== rule.route
        ? { baselineRoute: baselineRoute.path }
        : {}),
      routeId: routeIds.get(rule.route) ?? 'Unknown',
      status,
      targetBytes,
      baselineBytes,
      increase,
      targetMeasurement: measured,
      baselineMeasurement: reference,
      checks,
      reason:
        checks
          .filter((item) => item.status !== 'pass')
          .map((item) => item.kind + ': ' + item.reason)
          .join(' ') || 'Within configured limits.',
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
