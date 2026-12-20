import type { Build, Scope } from './bundle.js';
import { aggregateModules } from './module-attribution.js';

export interface DependencyVersion {
  readonly version: string;
  readonly routes: readonly string[];
  readonly largestRouteBytes: number | null;
}
export interface VersionConflict {
  readonly name: string;
  readonly versions: readonly DependencyVersion[];
  readonly unversionedRoutes: readonly string[];
}

/** Identify distinct versions only when the analyzer paths supply version information. */
export function dependencyVersions(build: Build, scope: Scope = 'all'): VersionConflict[] {
  const packages = new Map<
    string,
    Map<string | null, { routes: Set<string>; bytes: number | null }>
  >();
  for (const route of build.routes) {
    for (const group of aggregateModules(route, 'package', scope)) {
      if (!['dependency', 'framework'].includes(group.package.kind)) continue;
      const versions = packages.get(group.package.name) ?? new Map();
      const entry = versions.get(group.package.version) ?? {
        routes: new Set<string>(),
        bytes: null,
      };
      entry.routes.add(route.path);
      if (group.bytes !== null) entry.bytes = Math.max(entry.bytes ?? 0, group.bytes);
      versions.set(group.package.version, entry);
      packages.set(group.package.name, versions);
    }
  }
  return [...packages]
    .flatMap(([name, entries]): VersionConflict[] => {
      const versions = [...entries].flatMap(([version, entry]): DependencyVersion[] =>
        version === null
          ? []
          : [{ version, routes: [...entry.routes].toSorted(), largestRouteBytes: entry.bytes }],
      );
      if (versions.length < 2) return [];
      return [
        {
          name,
          versions: versions.toSorted((a, b) => a.version.localeCompare(b.version)),
          unversionedRoutes: [...(entries.get(null)?.routes ?? [])].toSorted(),
        },
      ];
    })
    .toSorted((a, b) => b.versions.length - a.versions.length || a.name.localeCompare(b.name));
}
