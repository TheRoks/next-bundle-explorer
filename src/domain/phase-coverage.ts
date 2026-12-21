import { clientScripts, firstLoad, phaseOf } from './assets.js';
import type { Chunk, Metric, Phase, Route } from './bundle.js';

export const COVERAGE_PHASES = ['initial', 'render', 'async', 'unknown'] as const;
export type CoveragePhase = (typeof COVERAGE_PHASES)[number];

export interface PhaseBucket {
  readonly phase: CoveragePhase;
  readonly count: number;
  readonly knownBytes: number | null;
  readonly missingSizes: number;
}

export interface PhaseCoverage {
  readonly buckets: readonly PhaseBucket[];
  readonly totalChunks: number;
  readonly incompleteGroups: boolean;
  readonly partial: boolean;
}

/** Partition each listed client script once. Observed initial evidence takes precedence. */
function bucketOf(chunk: Chunk): CoveragePhase {
  if (firstLoad(chunk)) return 'initial';
  const phase: Phase = phaseOf(chunk);
  return phase === 'render' || phase === 'async' ? phase : 'unknown';
}

export function phaseCoverage(route: Route, metric: Metric): PhaseCoverage {
  const chunks = clientScripts(route);
  const buckets = COVERAGE_PHASES.map((phase): PhaseBucket => {
    const selected = chunks.filter((chunk) => bucketOf(chunk) === phase);
    const known = selected.filter((chunk) => chunk.sizes[metric] !== null);
    return {
      phase,
      count: selected.length,
      knownBytes: known.length
        ? known.reduce((sum, chunk) => sum + (chunk.sizes[metric] ?? 0), 0)
        : selected.length
          ? null
          : 0,
      missingSizes: selected.length - known.length,
    };
  });
  return {
    buckets,
    totalChunks: chunks.length,
    incompleteGroups: route.unknownGroupCoverage,
    partial:
      route.unknownGroupCoverage ||
      buckets.some((bucket) => bucket.phase === 'unknown' && bucket.count > 0) ||
      (buckets[0]?.missingSizes ?? 0) > 0,
  };
}
