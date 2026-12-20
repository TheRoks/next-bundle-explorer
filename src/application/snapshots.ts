import { DIAGNOSTICS_FORMAT, type Build } from '../domain/bundle.js';
import { combine } from '../domain/merge.js';

export interface Snapshot {
  readonly name: string;
  readonly nextVersion?: string;
  readonly createdAt?: string;
  readonly routeCount?: number;
}
export interface SnapshotSource {
  readonly version: string;
  list(): Promise<readonly Snapshot[]>;
  export(snapshot: Snapshot, route?: string): Promise<Build>;
}

export function selectSnapshots(
  history: readonly Snapshot[],
  names: readonly string[],
): Snapshot[] {
  const requested = names.length
    ? names
    : history
        .slice(0, 2)
        .toReversed()
        .map((item) => item.name);
  if (new Set(requested).size !== requested.length)
    throw new Error('Snapshot names must be distinct.');
  return requested.map((name) => {
    const snapshot = history.find((item) => item.name === name);
    if (!snapshot)
      throw new Error(
        'Snapshot "' +
          name +
          '" was not found. Available: ' +
          history.map((item) => item.name).join(', '),
      );
    return snapshot;
  });
}
export interface LoadOptions {
  readonly names: readonly string[];
  readonly route?: string | undefined;
  readonly diagnostics?: (() => Promise<Build>) | undefined;
}
export async function loadBuilds(
  source: SnapshotSource,
  options: LoadOptions,
  onExport: (snapshot: Snapshot) => void = () => {},
): Promise<Build[]> {
  const selected = selectSnapshots(await source.list(), options.names);
  if (options.diagnostics && selected.length !== 1)
    throw new Error('--diagnostics requires exactly one selected snapshot from the same build.');
  const builds: Build[] = [];
  for (const snapshot of selected) {
    onExport(snapshot);
    let build = await source.export(snapshot, options.route);
    if (options.diagnostics) {
      const diagnostic = await options.diagnostics();
      if (diagnostic.format !== DIAGNOSTICS_FORMAT)
        throw new Error('--diagnostics must be Next.js route-bundle-stats.json.');
      build = combine([build, diagnostic], build.name);
      if (options.route)
        build = { ...build, routes: build.routes.filter((route) => route.path === options.route) };
    }
    builds.push(build);
  }
  return builds;
}
