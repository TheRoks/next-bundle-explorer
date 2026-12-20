export type Phase = 'observed' | 'initial' | 'bootstrap' | 'render' | 'async' | 'unknown';
export type Metric = 'raw' | 'gzip' | 'attributed' | 'compressed' | 'stat';
export type Scope = 'initial' | 'all';
export interface ImportEdge {
  path: string;
  kind: string;
}
export interface ModuleInfo {
  path: string;
  id: string;
  lazy: boolean | null;
  rendered: boolean | null;
  component: string;
  lazyEvidence: string;
  size: number | null;
  imports: ImportEdge[];
}
export interface Chunk {
  file: string;
  key: string;
  phase: Phase;
  observed: boolean;
  sizes: Record<Metric, number | null>;
  modules: ModuleInfo[];
  loaders: string[];
  groups: string[];
  coverage: string;
  client: boolean;
}
export interface Route {
  path: string;
  chunks: Chunk[];
  total: number | null;
  note: string;
  unknownGroupCoverage: boolean;
}
export interface Build {
  name: string;
  format: string;
  routes: Route[];
  nextVersion?: string;
}
export interface Comparison {
  target: Chunk | null;
  baseline: Chunk | null;
  match: string;
}
export interface Suspect {
  module: ModuleInfo;
  rendered: boolean | null;
  strength: number;
  phase: Phase;
}
export interface RouteTotal {
  size: number | null;
  missing: number;
  count: number;
  exact: boolean;
  label: string;
  basis: string;
}
