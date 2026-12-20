import { assetKey, cleanPath, clientScripts, firstLoad } from './assets.js';
import type { Chunk, ModuleInfo, Route, Scope } from './bundle.js';

export type PackageKind =
  'framework' | 'dependency' | 'workspace' | 'application' | 'runtime' | 'unknown';
export interface PackageIdentity {
  readonly key: string;
  readonly name: string;
  readonly version: string | null;
  readonly kind: PackageKind;
}

/** Identify installed packages using path segments, including pnpm's version-qualified store. */
export function packageIdentity(path: string): PackageIdentity {
  const normalized = cleanPath(path);
  const segments = normalized.split('/');
  const dependency = segments.lastIndexOf('node_modules');
  if (dependency >= 0) {
    const root = segments[dependency + 1];
    const name = root?.startsWith('@') ? [root, segments[dependency + 2]].join('/') : root;
    if (name && !name.endsWith('/') && !name.startsWith('.')) {
      const pnpm = segments.lastIndexOf('.pnpm', dependency);
      const folder = pnpm >= 0 ? segments[pnpm + 1] : undefined;
      const prefix = name.replace('/', '+') + '@';
      const version = folder?.startsWith(prefix)
        ? (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/.exec(folder.slice(prefix.length))?.[0] ?? null)
        : null;
      const kind =
        ['next', 'react', 'react-dom', 'scheduler'].includes(name) || name.startsWith('@next/')
          ? 'framework'
          : 'dependency';
      return { key: 'npm:' + name + '@' + (version ?? '?'), name, version, kind };
    }
  }
  if (/^(?:\[turbopack\]|\[runtime\]|turbopack\/|webpack\/)/i.test(normalized))
    return { key: 'runtime', name: 'Generated runtime', version: null, kind: 'runtime' };
  // Directory-based classification when package manifests are unavailable in portable exports.
  const workspace = /(?:^|\/)((?:packages|libs)\/[^/]+)(?:\/|$)/.exec(normalized)?.[1];
  if (workspace)
    return { key: 'workspace:' + workspace, name: workspace, version: null, kind: 'workspace' };
  if (normalized.startsWith('[project]/') || /^(?:\.\/)?(?:app|pages|src|apps)\//.test(normalized))
    return { key: 'app', name: 'Application source', version: null, kind: 'application' };
  return { key: 'unknown', name: 'Unclassified source', version: null, kind: 'unknown' };
}

export interface ModuleOccurrence {
  readonly key: string;
  readonly module: ModuleInfo;
  readonly package: PackageIdentity;
  readonly chunk: Chunk;
  readonly bytes: number | null;
  readonly initial: boolean;
}

/** A Turbopack part is keyed by source path within an output; multiple graph variants can share one part. */
export function moduleOccurrences(route: Route, scope: Scope = 'all'): ModuleOccurrence[] {
  return clientScripts(route).flatMap((chunk) => {
    if (scope === 'initial' && !firstLoad(chunk)) return [];
    const seen = new Map<string, ModuleInfo>();
    for (const module of chunk.modules) {
      const key = chunk.sizes.attributed !== null ? module.path : module.id;
      const previous = seen.get(key);
      if (
        !previous ||
        (module.lazy === true && previous.lazy !== true) ||
        (previous.size === null && module.size !== null)
      )
        seen.set(key, module);
    }
    return [...seen].map(([key, module]) => ({
      key: JSON.stringify([assetKey(chunk.file), key]),
      module,
      package: packageIdentity(module.path),
      chunk,
      bytes: module.size,
      initial: firstLoad(chunk),
    }));
  });
}

export interface AttributionGroup {
  readonly key: string;
  readonly name: string;
  readonly package: PackageIdentity;
  readonly bytes: number | null;
  readonly initialBytes: number | null;
  readonly missing: number;
  readonly occurrences: readonly ModuleOccurrence[];
}

export function attributedBytes(occurrences: readonly ModuleOccurrence[]): number | null {
  const known = occurrences.filter((occurrence) => occurrence.bytes !== null);
  return known.length ? known.reduce((sum, occurrence) => sum + (occurrence.bytes ?? 0), 0) : null;
}

// Routes are immutable normalized snapshots. Cache derived groups without retaining old builds.
const aggregates = new WeakMap<Route, Map<string, AttributionGroup[]>>();

export function aggregateModules(
  route: Route,
  groupBy: 'package' | 'module',
  scope: Scope = 'all',
): AttributionGroup[] {
  const cacheKey = groupBy + ':' + scope;
  const cached = aggregates.get(route)?.get(cacheKey);
  if (cached) return cached;
  const groups = new Map<string, ModuleOccurrence[]>();
  for (const occurrence of moduleOccurrences(route, scope)) {
    const key =
      groupBy === 'package'
        ? occurrence.package.key
        : JSON.stringify([occurrence.package.key, occurrence.module.path]);
    const group = groups.get(key) ?? [];
    group.push(occurrence);
    groups.set(key, group);
  }
  const result = [...groups]
    .flatMap(([key, occurrences]) => {
      const first = occurrences[0];
      if (!first) return [];
      const initial = occurrences.filter((occurrence) => occurrence.initial);
      return [
        {
          key,
          name: groupBy === 'package' ? first.package.name : first.module.path,
          package: first.package,
          bytes: attributedBytes(occurrences),
          initialBytes: initial.length ? attributedBytes(initial) : 0,
          missing: occurrences.filter((occurrence) => occurrence.bytes === null).length,
          occurrences,
        },
      ];
    })
    .toSorted(
      (a, b) =>
        (b.bytes ?? -1) - (a.bytes ?? -1) ||
        a.name.localeCompare(b.name) ||
        a.key.localeCompare(b.key),
    );
  const cache = aggregates.get(route) ?? new Map<string, AttributionGroup[]>();
  cache.set(cacheKey, result);
  aggregates.set(route, cache);
  return result;
}
