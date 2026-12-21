import type { RenderStatus, Route } from './bundle.js';
import { assetKey, filename, moduleLabel } from './assets.js';
import { unique } from './collections.js';
import type { TraceProvenance } from './trace.js';

export interface RouteEvidence {
  readonly patterns: string;
  readonly observed: readonly string[];
  readonly prefetch?: readonly string[];
  readonly interaction?: readonly string[];
  readonly absent: readonly string[];
  readonly overrides: Readonly<Record<string, RenderStatus>>;
  readonly matchReport?: EvidenceMatchReport;
  readonly interactionReport?: EvidenceMatchReport;
  readonly trace?: TraceProvenance;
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
  const prefetched = new Set(evidence.prefetch ?? []);
  const interaction = new Set(evidence.interaction ?? []);
  return {
    ...route,
    chunks: route.chunks.map((chunk) => ({
      ...chunk,
      observed: chunk.observed || seen.has(assetKey(chunk.file)),
      ...(prefetched.has(assetKey(chunk.file)) ? { prefetched: true } : {}),
      ...(interaction.has(assetKey(chunk.file)) &&
      !seen.has(assetKey(chunk.file)) &&
      !chunk.observed
        ? { interactionLoaded: true }
        : {}),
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

export interface AssetMatch {
  readonly input: string;
  readonly status: 'matched' | 'unmatched' | 'ambiguous';
  readonly asset: string | null;
  readonly candidates: readonly string[];
}

export interface EvidenceMatchReport {
  readonly matches: readonly AssetMatch[];
  readonly matched: number;
  readonly unmatched: number;
  readonly ambiguous: number;
}

/** Match full asset paths first. Bare names must identify exactly one chunk. */
export function explainAssetMatches(
  route: Route,
  candidates: readonly string[],
): EvidenceMatchReport {
  const keys = new Set(route.chunks.map((chunk) => assetKey(chunk.file)));
  const byName = new Map<string, string[]>();
  for (const key of keys) {
    const name = filename(key);
    byName.set(name, [...(byName.get(name) ?? []), key]);
  }
  const matches = unique(
    candidates.map((candidate) => assetKey(candidate.replace(/#.*$/, ''))),
  ).map((input): AssetMatch => {
    if (keys.has(input)) return { input, status: 'matched', asset: input, candidates: [input] };
    const possible = !input.includes('/') ? (byName.get(input) ?? []) : [];
    return {
      input,
      status: possible.length > 1 ? 'ambiguous' : possible.length === 1 ? 'matched' : 'unmatched',
      asset: possible.length === 1 ? (possible[0] ?? null) : null,
      candidates: possible,
    };
  });
  return {
    matches,
    matched: matches.filter((match) => match.status === 'matched').length,
    unmatched: matches.filter((match) => match.status === 'unmatched').length,
    ambiguous: matches.filter((match) => match.status === 'ambiguous').length,
  };
}

export function matchObservedAssets(route: Route, candidates: readonly string[]): string[] {
  const report = explainAssetMatches(route, candidates);
  const matches = unique(report.matches.flatMap((match) => (match.asset ? [match.asset] : [])));
  if (candidates.length && !matches.length)
    throw new Error('No request matched a chunk in the selected route.');
  return matches;
}
