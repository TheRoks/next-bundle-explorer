import type { Route, Scope } from './bundle.js';
import { aggregateModules, type AttributionGroup } from './module-attribution.js';

export interface AttributionChange {
  readonly key: string;
  readonly before: AttributionGroup | null;
  readonly after: AttributionGroup | null;
  readonly delta: number | null;
  readonly status: 'added' | 'removed' | 'matched';
}

/** Compare source identities across builds independently of changing chunk hashes. */
export function compareAttribution(
  before: Route,
  after: Route,
  kind: 'package' | 'module',
  scope: Scope,
): AttributionChange[] {
  const left = new Map(aggregateModules(before, kind, scope).map((group) => [group.key, group]));
  const right = new Map(aggregateModules(after, kind, scope).map((group) => [group.key, group]));
  return [...new Set([...left.keys(), ...right.keys()])]
    .map((key) => {
      const a = left.get(key) ?? null,
        b = right.get(key) ?? null;
      const knownA = a === null ? 0 : a.missing ? null : a.bytes;
      const knownB = b === null ? 0 : b.missing ? null : b.bytes;
      return {
        key,
        before: a,
        after: b,
        status: a && b ? ('matched' as const) : b ? ('added' as const) : ('removed' as const),
        delta: knownA !== null && knownB !== null ? knownB - knownA : null,
      };
    })
    .toSorted(
      (a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0) || a.key.localeCompare(b.key),
    );
}
