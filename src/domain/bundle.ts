import type { CaptureMetadata } from './capture.js';

/** The normalized, portable vocabulary shared by every analyzer and consumer. */
export const PHASES = ['observed', 'initial', 'bootstrap', 'render', 'async', 'unknown'] as const;
export type Phase = (typeof PHASES)[number];
export const METRICS = ['raw', 'gzip', 'attributed', 'compressed', 'stat'] as const;
export type Metric = (typeof METRICS)[number];
export const SCOPES = ['initial', 'all'] as const;
export type Scope = (typeof SCOPES)[number];
export type RenderStatus = boolean | null;
export type ByteSize = number | null;
export const DIAGNOSTICS_FORMAT = 'Next.js route diagnostics';

export interface ImportEdge {
  readonly path: string;
  readonly kind: string;
}
export interface ModuleInfo {
  readonly path: string;
  readonly id: string;
  readonly lazy: boolean | null;
  readonly rendered: RenderStatus;
  readonly component: string;
  readonly lazyEvidence: string;
  readonly size: ByteSize;
  readonly imports: readonly ImportEdge[];
}
export interface Chunk {
  readonly file: string;
  readonly key: string;
  readonly phase: Phase;
  readonly observed: boolean;
  /** Associated with background route prefetch in a browser trace. */
  readonly prefetched?: boolean;
  /** Requested during the explicit interaction window. */
  readonly interactionLoaded?: boolean;
  readonly sizes: Readonly<Record<Metric, ByteSize>>;
  readonly modules: readonly ModuleInfo[];
  readonly loaders: readonly string[];
  readonly groups: readonly string[];
  readonly coverage: string;
  readonly client: boolean;
  /** Size values obtained from the emitted file, when the analyzer omitted them. */
  readonly measured?: Readonly<Partial<Record<'raw' | 'gzip', 'emitted-file'>>>;
}
export interface ClientBoundary {
  readonly path: string;
  readonly importers: readonly string[];
}
export interface Route {
  readonly path: string;
  readonly chunks: readonly Chunk[];
  readonly total: ByteSize;
  readonly note: string;
  readonly unknownGroupCoverage: boolean;
  readonly boundaries?: readonly ClientBoundary[];
}
export interface Build {
  readonly name: string;
  readonly format: string;
  readonly routes: readonly Route[];
  readonly nextVersion?: string;
  readonly capture?: CaptureMetadata;
}
export type MatchKind = 'File path' | 'Stable key' | 'Module set';
/** A comparison always contains at least one chunk; impossible pairs cannot be constructed. */
export type Comparison =
  | { readonly target: Chunk; readonly baseline: Chunk; readonly match: MatchKind }
  | { readonly target: Chunk; readonly baseline: null; readonly match: '' }
  | { readonly target: null; readonly baseline: Chunk; readonly match: '' };
export const EVIDENCE_STRENGTH = { candidate: 1, absent: 2, observed: 3 } as const;
export type EvidenceStrength = (typeof EVIDENCE_STRENGTH)[keyof typeof EVIDENCE_STRENGTH];
export interface Suspect {
  readonly module: ModuleInfo;
  readonly rendered: RenderStatus;
  readonly strength: EvidenceStrength;
  readonly phase: Phase;
}
export type MeasurementBasis = 'diagnostics' | 'all' | 'build-first-load' | 'observed-and-build';
export interface RouteTotal {
  readonly size: ByteSize;
  readonly missing: number;
  readonly count: number;
  readonly exact: boolean;
  readonly label: string;
  readonly basis: MeasurementBasis;
}
