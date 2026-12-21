import type { Route, Scope } from './bundle.js';
import { aggregateModules } from './module-attribution.js';

export interface LandscapeBlock {
  readonly key: string;
  readonly name: string;
  readonly bytes: number;
  readonly x: number;
  readonly z: number;
}

/** Bounded, deterministic package attribution for an optional spatial view. */
export function bundleLandscape(route: Route, scope: Scope): LandscapeBlock[] {
  const groups = aggregateModules(route, 'package', scope)
    .filter((group) => group.bytes !== null && group.bytes > 0)
    .slice(0, 60);
  const columns = Math.max(1, Math.ceil(Math.sqrt(groups.length)));
  return groups.map((group, index) => ({
    key: group.key,
    name: group.name,
    bytes: group.bytes ?? 0,
    x: (index % columns) - (columns - 1) / 2,
    z: Math.floor(index / columns) - (columns - 1) / 2,
  }));
}
