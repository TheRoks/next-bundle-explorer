import type { Build, Route } from './bundle.js';

/** Directional mappings apply from reference to current. */
export interface RoutePair {
  readonly reference: string;
  readonly current: string;
}
export interface MatchedRoutes {
  readonly reference: Route | null;
  readonly current: Route | null;
  readonly explicit: boolean;
}

const valid = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !/[?#\r\n]/.test(value);

export function decodeRoutePairs(input: unknown): readonly RoutePair[] {
  if (!Array.isArray(input)) throw new Error('routePairs must be an array.');
  const references = new Set<string>();
  const currents = new Set<string>();
  return input.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new Error('Invalid route pair.');
    const { reference, current } = item as Record<string, unknown>;
    if (!valid(reference) || !valid(current) || references.has(reference) || currents.has(current))
      throw new Error('Route pairs must use valid paths and unique references and currents.');
    references.add(reference);
    currents.add(current);
    return { reference, current };
  });
}

/** Reserve explicit pairs first, then match remaining identical paths. Missing endpoints fail closed. */
export function pairRoutes(
  reference: Build,
  current: Build,
  pairs: readonly RoutePair[] = [],
): MatchedRoutes[] {
  const before = new Map(reference.routes.map((route) => [route.path, route]));
  const after = new Map(current.routes.map((route) => [route.path, route]));
  const result: MatchedRoutes[] = [];
  for (const pair of pairs) {
    const a = before.get(pair.reference);
    const b = after.get(pair.current);
    if (!a || !b) continue;
    result.push({ reference: a, current: b, explicit: true });
    before.delete(a.path);
    after.delete(b.path);
  }
  for (const [path, route] of after) {
    // A configured endpoint missing on the other side must not silently match an identical path.
    const reserved = pairs.some((pair) => pair.current === path || pair.reference === path);
    const match = reserved ? undefined : before.get(path);
    result.push({ reference: match ?? null, current: route, explicit: false });
    if (match) before.delete(path);
  }
  for (const route of before.values())
    result.push({ reference: route, current: null, explicit: false });
  return result;
}

export function referenceRoute(path: string, pairs: readonly RoutePair[] = []): string {
  return pairs.find((pair) => pair.current === path)?.reference ?? path;
}
