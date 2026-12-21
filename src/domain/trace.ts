export interface ScriptTiming {
  readonly asset: string;
  readonly phase: 'initial' | 'prefetch' | 'interaction';
  /** Milliseconds from the navigation time origin. */
  readonly startMs: number;
  readonly durationMs: number | null;
  readonly bodyBytes: number | null;
  readonly initiator: 'parser' | 'script' | 'other';
}

/** Provenance for a bounded, local browser observation. */
export interface TraceProvenance {
  readonly captureId: string | null;
  readonly route: string;
  readonly observationMs: number;
  readonly blockedExternalRequests: number;
  readonly policy: 'same-origin-only; service-workers blocked';
  /** Encoded script response bodies only, excluding headers and non-script requests. */
  readonly scriptBodyBytes?: Readonly<
    Record<'initial' | 'prefetch' | 'interaction', number | null>
  >;
  /** Observed script timings, absent for older captures. */
  readonly requests?: readonly ScriptTiming[];
  readonly requestsTruncated?: boolean;
  /** A non-secret scenario name and digest of its local configuration. */
  readonly scenario?: { readonly name: string; readonly fingerprint: string };
  readonly interaction?: { readonly action: 'click'; readonly observationMs: number };
}

export interface AttachedTrace extends TraceProvenance {
  readonly schemaVersion: 1;
  readonly captureId: string;
  readonly assets: readonly string[];
  readonly prefetchAssets?: readonly string[];
  readonly interactionAssets?: readonly string[];
}

/** Match common App Router dynamic segments without retaining the concrete URL. */
export function matchesTraceRoute(route: string, pathname: string): boolean {
  if (!route.startsWith('/') || /[?#]/.test(route)) return false;
  const expected = route.split('/').filter(Boolean);
  const actual = pathname.split('/').filter(Boolean);
  let index = 0;
  for (const segment of expected) {
    if (/^\[\[\.\.\.[^/\]]+\]\]$/.test(segment)) return true;
    if (/^\[\.\.\.[^/\]]+\]$/.test(segment)) return index < actual.length;
    if (index >= actual.length) return false;
    if (!/^\[[^/\]]+\]$/.test(segment) && segment !== actual[index]) return false;
    index++;
  }
  return index === actual.length;
}
