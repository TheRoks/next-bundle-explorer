import { getOrCreate, unique } from '../../../domain/collections.js';
import type { ImportEdge } from '../../../domain/bundle.js';
import {
  DEPENDENCY_KINDS,
  type GraphRecord,
  type ModuleRecord,
  type RouteRecord,
  type OutputRecord,
} from './records.js';

export interface Attribution {
  size: number;
  compressed: number;
}
export interface RouteGraph {
  record?: RouteRecord;
  outputs: Map<string, OutputRecord>;
  groups: Map<string, string[]>;
  parts: Map<string, Map<string, Attribution>>;
  asyncTargets: Set<string>;
}
export type InboundEdge = ImportEdge & { readonly sourceId: string };
export interface GraphIndex {
  readonly modules: ReadonlyMap<string, ModuleRecord>;
  readonly inbound: ReadonlyMap<string, InboundEdge[]>;
  readonly routes: ReadonlyMap<string, RouteGraph>;
}

export function indexGraph(records: Iterable<GraphRecord>): GraphIndex {
  const modules = new Map<string, ModuleRecord>();
  const inbound = new Map<string, InboundEdge[]>();
  const routes = new Map<string, RouteGraph>();
  for (const record of records) {
    if (record.type === 'meta') continue;
    if (record.type === 'module') {
      modules.set(record.ident, record);
      continue;
    }
    const route = getOrCreate(routes, record.route, (): RouteGraph => ({
      outputs: new Map(),
      groups: new Map(),
      parts: new Map(),
      asyncTargets: new Set(),
    }));
    switch (record.type) {
      case 'route':
        route.record = record;
        break;
      case 'output':
        route.outputs.set(record.filename, record);
        record.asyncLoaders.forEach((id) => route.asyncTargets.add(id));
        break;
      case 'group':
        if (record.trigger) route.asyncTargets.add(record.trigger);
        for (const file of unique(record.outputs))
          getOrCreate(route.groups, file, () => []).push(record.kind);
        break;
      case 'part': {
        const parts = getOrCreate(
          route.parts,
          record.filename,
          () => new Map<string, Attribution>(),
        );
        const part = getOrCreate(parts, record.source, () => ({ size: 0, compressed: 0 }));
        part.size += record.size;
        part.compressed += record.compressed;
        break;
      }
    }
  }
  for (const module of modules.values()) {
    for (const kind of DEPENDENCY_KINDS)
      for (const target of unique(module.dependencies[kind])) {
        getOrCreate(inbound, target, () => []).push({
          path: module.path,
          sourceId: module.ident,
          kind,
        });
      }
  }
  return { modules, inbound, routes };
}
