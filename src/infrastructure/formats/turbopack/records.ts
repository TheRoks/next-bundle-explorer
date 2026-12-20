import { array, bytes, optionalString, record, requiredString, strings } from '../json.js';

export const DEPENDENCY_KINDS = ['sync', 'async'] as const;
export type DependencyKind = (typeof DEPENDENCY_KINDS)[number];
export interface MetaRecord {
  readonly type: 'meta';
  readonly snapshotName: string | undefined;
  readonly selectedRoutes: number | null;
}
export interface ModuleRecord {
  readonly type: 'module';
  readonly ident: string;
  readonly path: string;
  readonly dependencies: Readonly<Record<DependencyKind, readonly string[]>>;
}
export interface RouteRecord {
  readonly type: 'route';
  readonly route: string;
  readonly roots: readonly string[];
  readonly exactEntries: boolean;
  readonly exactGroups: boolean;
}
export interface OutputRecord {
  readonly type: 'output';
  readonly route: string;
  readonly filename: string;
  readonly modules: readonly string[];
  readonly asyncLoaders: readonly string[];
  readonly coverage: string | undefined;
}
export interface GroupRecord {
  readonly type: 'group';
  readonly route: string;
  readonly kind: string;
  readonly trigger: string | undefined;
  readonly outputs: readonly string[];
}
export interface PartRecord {
  readonly type: 'part';
  readonly route: string;
  readonly filename: string;
  readonly source: string;
  readonly size: number;
  readonly compressed: number;
}
export type GraphRecord =
  MetaRecord | ModuleRecord | RouteRecord | OutputRecord | GroupRecord | PartRecord;

export function decodeRecord(value: unknown): GraphRecord {
  const item = record(value);
  switch (item.type) {
    case 'meta':
      if (item.schema_version !== 1)
        throw new Error('Expected a Next.js analyzer graph v1 export.');
      return {
        type: 'meta',
        snapshotName: optionalString(item.snapshot_name),
        selectedRoutes: bytes(item.selected_routes),
      };
    case 'module': {
      const deps = record(item.dependencies);
      const ident = requiredString(item.ident, 'module ident');
      return {
        type: 'module',
        ident,
        path: optionalString(item.path) ?? ident,
        dependencies: { sync: strings(deps.sync), async: strings(deps.async) },
      };
    }
    case 'route': {
      const coverage = record(item.coverage);
      return {
        type: 'route',
        route: requiredString(item.route, 'route'),
        roots: array(item.entries).flatMap((entry) => {
          const ident = optionalString(record(entry).module_ident);
          return ident ? [ident] : [];
        }),
        exactEntries: coverage.entries === 'exact',
        exactGroups: coverage.groups === 'exact',
      };
    }
    case 'output':
      return {
        type: 'output',
        route: requiredString(item.route, 'route'),
        filename: requiredString(item.filename, 'filename'),
        modules: strings(item.modules),
        asyncLoaders: strings(item.async_loaders),
        coverage: optionalString(item.coverage),
      };
    case 'group':
      return {
        type: 'group',
        route: requiredString(item.route, 'route'),
        kind: requiredString(item.kind, 'group kind'),
        trigger:
          item.kind === 'async' && item.trigger_join === 'joined'
            ? optionalString(item.trigger_module_ident)
            : undefined,
        outputs: strings(item.outputs),
      };
    case 'part':
      return {
        type: 'part',
        route: requiredString(item.route, 'route'),
        filename: requiredString(item.filename, 'filename'),
        source: requiredString(item.source_path, 'source_path'),
        size: bytes(item.size) ?? 0,
        compressed: bytes(item.compressed_size) ?? 0,
      };
    default:
      throw new Error('Invalid analyzer record: unknown record type.');
  }
}
