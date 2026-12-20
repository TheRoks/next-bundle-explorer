import { clientScripts } from './assets.js';
import type { Chunk, ImportEdge, Route } from './bundle.js';

export interface ImportStep {
  readonly path: string;
  readonly kind: string;
}
export interface ImportChain {
  /** Steps run from the selected module toward its importers. */
  readonly steps: readonly ImportStep[];
  readonly end: 'root-or-unavailable' | 'cycle' | 'limit';
}

type ImportIndex = ReadonlyMap<string, ReadonlyMap<string, ImportEdge>>;
// Routes are immutable. Reuse the index for repeated inspections within a session.
const indexes = new WeakMap<Route, ImportIndex>();

function importIndex(route: Route): ImportIndex {
  const cached = indexes.get(route);
  if (cached) return cached;
  const imports = new Map<string, Map<string, ImportEdge>>();
  for (const chunk of clientScripts(route))
    for (const module of chunk.modules) {
      const edges = imports.get(module.path) ?? new Map<string, ImportEdge>();
      for (const edge of module.imports) edges.set(JSON.stringify([edge.path, edge.kind]), edge);
      imports.set(module.path, edges);
    }
  indexes.set(route, imports);
  return imports;
}

/** Find a shortest known importer chain using only edges present in the selected route. */
export function importChains(
  route: Route,
  path: string,
  maxDepth = 12,
  maxChains = 5,
): ImportChain[] {
  if (maxDepth < 1 || maxChains < 1) return [];
  const imports = importIndex(route);
  if (!imports.has(path)) return [];
  const queue: ImportStep[][] = [[{ path, kind: 'selected' }]];
  const result: ImportChain[] = [];
  const maxVisited = 5000;
  let visited = 0;
  for (const steps of queue) {
    if (++visited > maxVisited || result.length >= maxChains) break;
    const last = steps.at(-1);
    if (!last) continue;
    const edges = [...(imports.get(last.path)?.values() ?? [])];
    if (!edges.length) {
      result.push({ steps, end: 'root-or-unavailable' });
      continue;
    }
    if (steps.length >= maxDepth) {
      result.push({ steps, end: 'limit' });
      continue;
    }
    for (const edge of edges) {
      if (steps.some((step) => step.path === edge.path)) {
        if (result.length < maxChains)
          result.push({ steps: [...steps, { path: edge.path, kind: edge.kind }], end: 'cycle' });
      } else if (queue.length < maxVisited)
        queue.push([...steps, { path: edge.path, kind: edge.kind }]);
    }
  }
  return result;
}

export function locateModule(route: Route, path: string): Chunk | undefined {
  return clientScripts(route).find((chunk) => chunk.modules.some((module) => module.path === path));
}
