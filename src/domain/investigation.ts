import type { Build, Chunk, Metric, Route, Scope, Suspect } from './bundle.js';
import { regressionInvestigation } from './shared-regressions.js';
import type { RoutePair } from './route-pairs.js';

export interface InvestigationLead {
  readonly kind: 'eager' | 'regression' | 'unverified' | 'review';
  readonly title: string;
  readonly evidence: string;
  readonly route: string;
  readonly module: string | null;
  readonly chunk: string | null;
}

/** Choose a next step without promoting build membership to observed network evidence. */
export function investigationLead(
  route: Route,
  ranked: readonly (Suspect & { readonly chunk: Chunk })[],
  current: Build,
  reference: Build | null,
  metric: Metric,
  scope: Scope,
  pairs: readonly RoutePair[] = [],
): InvestigationLead {
  const observed = ranked.find((hit) => hit.strength === 3);
  if (observed)
    return {
      kind: 'eager',
      title: 'Inspect an observed eager component',
      route: route.path,
      module: observed.module.path,
      chunk: observed.chunk.file,
      evidence: 'Initial request, absent render and async import evidence are recorded.',
    };
  const regression = reference
    ? regressionInvestigation(reference, current, metric, scope, pairs).largestRoute
    : null;
  if (regression)
    return {
      kind: 'regression',
      title: 'Investigate the largest route increase',
      route: regression.path,
      module: null,
      chunk: null,
      evidence: 'Comparable build measurements increased by ' + regression.delta + ' bytes.',
    };
  const candidate = ranked[0];
  return candidate
    ? {
        kind: 'unverified',
        title: 'Verify a lazy component candidate',
        route: route.path,
        module: candidate.module.path,
        chunk: candidate.chunk.file,
        evidence: 'The build graph lists a candidate. Confirm the request and rendered content.',
      }
    : {
        kind: 'review',
        title: 'Review route composition',
        route: route.path,
        module: null,
        chunk: null,
        evidence: 'No supported eager-import lead is available with the selected evidence.',
      };
}

/** A local, explicit copy action can include source paths for the developer's chosen agent. */
export function investigationBrief(lead: InvestigationLead): string {
  return [
    'Bundle investigation',
    'Route: ' + lead.route,
    'Finding: ' + lead.title,
    'Evidence: ' + lead.evidence,
    ...(lead.module ? ['Module: ' + lead.module] : []),
    ...(lead.chunk ? ['Chunk: ' + lead.chunk] : []),
    'Inspect the import chain and client boundaries. Verify the same route with a cold browser trace before claiming savings.',
  ].join('\n');
}
