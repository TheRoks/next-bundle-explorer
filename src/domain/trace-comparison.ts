import type { AttachedTrace } from './trace.js';

export const TRACE_PHASES = ['initial', 'prefetch', 'interaction'] as const;
export type TracePhase = (typeof TRACE_PHASES)[number];
export interface TracePhaseChange {
  readonly phase: TracePhase;
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly beforeBytes: number | null;
  readonly afterBytes: number | null;
  readonly deltaBytes: number | null;
}
export interface TraceComparison {
  readonly comparable: boolean;
  readonly warnings: readonly string[];
  readonly phases: readonly TracePhaseChange[];
}

const assets = (trace: AttachedTrace, phase: TracePhase): readonly string[] =>
  phase === 'initial'
    ? trace.assets
    : phase === 'prefetch'
      ? (trace.prefetchAssets ?? [])
      : (trace.interactionAssets ?? []);

/** Compare observations only under the same recorded scenario and observation policy. */
export function compareTraces(before: AttachedTrace, after: AttachedTrace): TraceComparison {
  const warnings: string[] = [];
  if (before.route !== after.route) warnings.push('Routes differ.');
  if (!before.scenario || !after.scenario)
    warnings.push('A reusable scenario was not recorded on both traces.');
  else if (
    before.scenario.name !== after.scenario.name ||
    before.scenario.fingerprint !== after.scenario.fingerprint
  )
    warnings.push('Scenario definitions differ.');
  if (
    before.observationMs !== after.observationMs ||
    JSON.stringify(before.interaction ?? null) !== JSON.stringify(after.interaction ?? null) ||
    before.policy !== after.policy
  )
    warnings.push('Observation windows or request policies differ.');
  const comparable = warnings.length === 0;
  if (before.blockedExternalRequests || after.blockedExternalRequests)
    warnings.push('External requests were blocked. These observations may be unrepresentative.');
  const phases = comparable
    ? TRACE_PHASES.map((phase): TracePhaseChange => {
        const a = new Set(assets(before, phase));
        const b = new Set(assets(after, phase));
        const x = before.scriptBodyBytes?.[phase] ?? null;
        const y = after.scriptBodyBytes?.[phase] ?? null;
        return {
          phase,
          added: [...b].filter((asset) => !a.has(asset)).toSorted(),
          removed: [...a].filter((asset) => !b.has(asset)).toSorted(),
          beforeBytes: x,
          afterBytes: y,
          deltaBytes: x !== null && y !== null ? y - x : null,
        };
      })
    : [];
  return { comparable, warnings, phases };
}
