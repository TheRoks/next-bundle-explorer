import type { ImportEdge } from '../../../domain/bundle.js';
import { getOrCreate, traverse } from '../../../domain/collections.js';
import type { GraphIndex, RouteGraph } from './index.js';
import type { RouteRecord } from './records.js';

interface LazyEvidence {
  direct: boolean;
  edges: ImportEdge[];
}
export interface RouteReachability {
  readonly exact: boolean;
  readonly reachable: ReadonlySet<string>;
  readonly lazy: ReadonlyMap<string, LazyEvidence>;
}

/** Propagate asynchronous intent only along real synchronous same-source edges. */
export function analyzeReachability(
  graph: GraphIndex,
  route: RouteGraph,
  record: RouteRecord,
): RouteReachability {
  const { modules } = graph;
  const reachable = traverse(record.roots, (id) => {
    const module = modules.get(id);
    return module ? [...module.dependencies.sync, ...module.dependencies.async] : [];
  });
  const exact = record.exactEntries && record.roots.length > 0;
  const targets = new Set(route.asyncTargets);
  const importers = new Map<string, ImportEdge[]>();
  for (const id of exact ? reachable : modules.keys()) {
    const source = modules.get(id);
    if (!source) continue;
    for (const target of source.dependencies.async) {
      targets.add(target);
      getOrCreate(importers, target, () => []).push({
        path: source.path,
        kind: exact ? 'async' : 'async (route unknown)',
      });
    }
  }
  const lazy = new Map<string, LazyEvidence>();
  for (const target of targets) {
    const path = modules.get(target)?.path;
    if (!path) continue;
    const variants = traverse([target], (id) => {
      const module = modules.get(id);
      return module?.path === path
        ? module.dependencies.sync.filter((next) => modules.get(next)?.path === path)
        : [];
    });
    const edges = importers.get(target) ?? [];
    for (const id of variants) {
      const evidence = getOrCreate(lazy, id, () => ({ direct: false, edges: [] }));
      evidence.direct ||= id === target;
      evidence.edges.push(
        ...edges.map((edge) => ({
          ...edge,
          kind: id === target ? edge.kind : edge.kind + ' via same-source variant',
        })),
      );
    }
  }
  return { exact, reachable, lazy };
}
