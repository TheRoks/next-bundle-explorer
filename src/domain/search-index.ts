import type { Build, Scope } from './bundle.js';
import { aggregateModules } from './module-attribution.js';

export type SearchKind = 'route' | 'package' | 'module' | 'chunk';
export interface SearchEntry {
  readonly kind: SearchKind;
  readonly label: string;
  readonly route: string;
  readonly detail: string;
  readonly chunk?: string;
}

/** Build a local index from the selected snapshot. Keep route context for shared sources. */
export function searchIndex(build: Build, scope: Scope = 'all'): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const route of build.routes) {
    entries.push({ kind: 'route', label: route.path, route: route.path, detail: 'Route' });
    for (const kind of ['package', 'module'] as const) {
      for (const group of aggregateModules(route, kind, scope))
        entries.push({
          kind,
          label: group.name,
          route: route.path,
          detail: kind === 'package' && group.package.version ? group.package.version : route.path,
        });
    }
    for (const chunk of route.chunks)
      if (chunk.client)
        entries.push({
          kind: 'chunk',
          label: chunk.file,
          route: route.path,
          detail: route.path,
          chunk: chunk.file,
        });
  }
  return entries;
}

/** Exact and prefix matches first, then substring matches. Bound the rendered result count. */
export function searchEntries(
  entries: readonly SearchEntry[],
  query: string,
  limit = 50,
): SearchEntry[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return entries.filter((entry) => entry.kind === 'route').slice(0, limit);
  const normalized = terms.join(' ');
  return entries
    .flatMap((entry) => {
      const label = entry.label.toLowerCase();
      const haystack = (label + ' ' + entry.route + ' ' + entry.detail).toLowerCase();
      if (!terms.every((term) => haystack.includes(term))) return [];
      return [{ entry, rank: label === normalized ? 0 : label.startsWith(normalized) ? 1 : 2 }];
    })
    .toSorted(
      (a, b) =>
        a.rank - b.rank ||
        a.entry.kind.localeCompare(b.entry.kind) ||
        a.entry.label.localeCompare(b.entry.label) ||
        a.entry.route.localeCompare(b.entry.route),
    )
    .slice(0, limit)
    .map(({ entry }) => entry);
}
