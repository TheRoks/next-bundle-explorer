import { aggregateModules, type AttributionGroup } from './module-attribution.js';
import type { Build, EvidenceStrength, Scope, Suspect } from './bundle.js';
import { applyEvidence, type RouteEvidence } from './evidence.js';
import { findSuspects } from './suspects.js';

export type OpportunityKind =
  'observed-eager' | 'lazy-candidate' | 'shared-dependency' | 'large-source';
export interface Opportunity {
  readonly kind: OpportunityKind;
  readonly key: string;
  readonly name: string;
  readonly bytes: number | null;
  readonly routes: readonly string[];
  readonly modulePath: string | null;
  readonly evidence: string;
  readonly action: string;
}

/** Rank investigation leads by evidence. Sizes describe attribution, not possible savings. */
export function opportunities(
  build: Build,
  scope: Scope = 'all',
  evidence: ReadonlyMap<string, RouteEvidence> = new Map(),
): Opportunity[] {
  const packages = new Map<string, { group: AttributionGroup; routes: Set<string> }>();
  const lazy = new Map<string, { hit: Suspect; routes: Map<string, EvidenceStrength> }>();
  for (const original of build.routes) {
    const annotation = evidence.get(original.path);
    const route = annotation ? applyEvidence(original, annotation) : original;
    for (const group of aggregateModules(route, 'package', scope)) {
      const existing = packages.get(group.key);
      if (existing) {
        existing.routes.add(route.path);
        if ((group.bytes ?? -1) > (existing.group.bytes ?? -1)) existing.group = group;
      } else packages.set(group.key, { group, routes: new Set([route.path]) });
    }
    for (const chunk of route.chunks)
      for (const hit of findSuspects(chunk, {}, annotation?.patterns)) {
        const existing = lazy.get(hit.module.path);
        if (existing) {
          const previous = existing.routes.get(route.path);
          if (previous === undefined || hit.strength > previous)
            existing.routes.set(route.path, hit.strength);
          if (hit.strength > existing.hit.strength) existing.hit = hit;
        } else lazy.set(hit.module.path, { hit, routes: new Map([[route.path, hit.strength]]) });
      }
  }
  const results: Opportunity[] = [];
  for (const [path, { hit, routes }] of lazy)
    results.push({
      kind: hit.strength === 3 ? 'observed-eager' : 'lazy-candidate',
      key: 'lazy:' + path,
      name: hit.module.component || path,
      bytes: hit.module.size,
      routes: [...routes]
        .toSorted(([a, strengthA], [b, strengthB]) => strengthB - strengthA || a.localeCompare(b))
        .map(([route]) => route),
      modulePath: path,
      evidence:
        hit.strength === 3
          ? 'Initial request and absent render recorded'
          : 'Async import with initial or render-dependent output',
      action:
        hit.strength === 3
          ? 'Inspect importers and repeat the cold navigation after a change.'
          : 'Verify initial requests and rendered content before changing imports.',
    });
  for (const [key, { group, routes }] of packages) {
    if (
      group.package.kind === 'runtime' ||
      group.package.kind === 'unknown' ||
      group.package.kind === 'framework' ||
      group.bytes === null ||
      group.bytes === 0
    )
      continue;
    if (
      routes.size > 1 ||
      group.package.kind === 'application' ||
      group.package.kind === 'workspace'
    )
      results.push({
        kind: routes.size > 1 ? 'shared-dependency' : 'large-source',
        key: 'package:' + key,
        name: group.package.name + (group.package.version ? ' ' + group.package.version : ''),
        bytes: group.bytes,
        routes: [...routes].toSorted(),
        modulePath: null,
        evidence:
          routes.size > 1
            ? 'Source appears on multiple routes; size is the largest route attribution'
            : 'Reported source attribution on one route',
        action:
          routes.size > 1
            ? 'Inspect shared layouts and importers for route-specific dependencies.'
            : 'Inspect large modules and review client component boundaries.',
      });
  }
  const priority: Record<OpportunityKind, number> = {
    'observed-eager': 0,
    'lazy-candidate': 1,
    'shared-dependency': 2,
    'large-source': 3,
  };
  return results.toSorted(
    (a, b) =>
      priority[a.kind] - priority[b.kind] ||
      (b.bytes ?? -1) - (a.bytes ?? -1) ||
      a.name.localeCompare(b.name),
  );
}
