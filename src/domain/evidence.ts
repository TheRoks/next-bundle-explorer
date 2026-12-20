import type { RenderStatus, Route } from './bundle.js';
import { assetKey, filename, moduleLabel } from './assets.js';
import { unique, uniqueIndex } from './collections.js';

export interface RouteEvidence {
  readonly patterns: string;
  readonly observed: readonly string[];
  readonly absent: readonly string[];
  readonly overrides: Readonly<Record<string, RenderStatus>>;
}
export const EMPTY_EVIDENCE: RouteEvidence = {
  patterns: '',
  observed: [],
  absent: [],
  overrides: {},
};

export function applyEvidence(route: Route, evidence: RouteEvidence): Route {
  if (evidence === EMPTY_EVIDENCE) return route;
  const seen = new Set(evidence.observed);
  const absent = new Set(evidence.absent);
  return {
    ...route,
    chunks: route.chunks.map((chunk) => ({
      ...chunk,
      observed: chunk.observed || seen.has(assetKey(chunk.file)),
      modules: chunk.modules.map((module) => {
        const override = Object.hasOwn(evidence.overrides, module.path)
          ? evidence.overrides[module.path]
          : undefined;
        return {
          ...module,
          rendered:
            override !== undefined
              ? override
              : [module.path, module.component, moduleLabel(module.path)].some(
                    (value) => value && absent.has(value),
                  )
                ? false
                : module.rendered,
        };
      }),
    })),
  };
}

export function matchObservedAssets(route: Route, candidates: readonly string[]): string[] {
  const keys = new Set(route.chunks.map((chunk) => assetKey(chunk.file)));
  const byName = uniqueIndex(keys, filename);
  const matches = unique(
    candidates
      .map((key) => (keys.has(key) ? key : !key.includes('/') ? byName.get(key) : null))
      .filter((key): key is string => typeof key === 'string'),
  );
  if (candidates.length && !matches.length)
    throw new Error('No request matched a chunk in the selected route.');
  return matches;
}
