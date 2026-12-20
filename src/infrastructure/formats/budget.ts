import { isMetric, isScope, type BudgetRule } from '../../domain/budget.js';
import { isRecord } from './json.js';

const validLimit = (limit: unknown): limit is number =>
  typeof limit === 'number' && Number.isSafeInteger(limit) && limit >= 0;

export function decodeBudgets(value: unknown): BudgetRule[] {
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    !Array.isArray(value.rules) ||
    !value.rules.length
  )
    throw new Error('Budget file must contain schemaVersion 1 and a nonempty rules array.');
  return value.rules.map((entry: unknown, index: number) => {
    const fail = (): never => {
      throw new Error('Invalid budget rule at index ' + index + '.');
    };
    if (
      !isRecord(entry) ||
      Object.keys(entry).some(
        (key) => !['route', 'metric', 'scope', 'maxBytes', 'maxIncrease'].includes(key),
      )
    )
      return fail();
    const { route, metric, scope, maxBytes, maxIncrease } = entry;
    if (typeof route !== 'string' || !route.startsWith('/') || !isMetric(metric) || !isScope(scope))
      return fail();
    if (
      (maxBytes !== undefined && !validLimit(maxBytes)) ||
      (maxIncrease !== undefined && !validLimit(maxIncrease)) ||
      (maxBytes === undefined && maxIncrease === undefined)
    )
      return fail();
    return {
      route,
      metric,
      scope,
      ...(validLimit(maxBytes) ? { maxBytes } : {}),
      ...(validLimit(maxIncrease) ? { maxIncrease } : {}),
    };
  });
}
