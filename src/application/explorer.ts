import type { Build, Chunk, Comparison, Metric, Route, Scope, Suspect } from '../domain/bundle.js';
import type { ChangeKind } from '../domain/chunk-changes.js';
import type { RouteEvidence } from '../domain/evidence.js';

export const SIDES = ['baseline', 'target'] as const;
export type Side = (typeof SIDES)[number];
export const FILTERS = [
  'all',
  'suspect',
  'initial',
  'deferred',
  'interaction',
  'added',
  'removed',
  'uncertain',
] as const;
export type Filter = (typeof FILTERS)[number];
export const SORTS = ['size', 'delta', 'name'] as const;
export type Sort = (typeof SORTS)[number];
export type BuildEntry = Build & { readonly id: string };
export interface Selection {
  readonly build: BuildEntry;
  readonly saved: RouteEvidence;
  readonly route: Route;
}
export type Row = Comparison & {
  readonly index: number;
  readonly change: ChangeKind | null;
  readonly left: number | null;
  readonly right: number | null;
  readonly delta: number | null;
  readonly hits: readonly Suspect[];
  readonly baselineHits: readonly Suspect[];
};
export type Ranked = Suspect & { readonly row: Row; readonly chunk: Chunk };
export type ViewMode = 'inspect' | 'compare';
export interface Selected {
  readonly baseline: Selection | null;
  readonly target: Selection;
}
export interface Current extends Selected {
  readonly rows: readonly Row[];
  readonly ranked: readonly Ranked[];
}
export interface State {
  readonly mode: ViewMode;
  readonly baseline: string;
  readonly target: string;
  readonly baselineRoute: string;
  readonly targetRoute: string;
  readonly metric: Metric;
  readonly scope: Scope;
  readonly filter: Filter;
  readonly search: string;
  readonly sort: Sort;
  readonly page: number;
}
export interface Inspector {
  index: number;
  side: Side;
  modulePath: string;
  query: string;
}

export function choice<const T extends readonly string[]>(
  choices: T,
  value: string | undefined,
): T[number] | undefined {
  return choices.find((item) => item === value);
}
