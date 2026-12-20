import type { Build, Phase } from '../../../domain/bundle.js';
import { isScript } from '../../../domain/assets.js';
import { traverse, unique } from '../../../domain/collections.js';
import { normalize } from '../explorer.js';
import { decodeRecord } from './records.js';
import { indexGraph, type GraphIndex, type RouteGraph } from './index.js';
import { analyzeReachability } from './reachability.js';

function outputPhase(groups: readonly string[]): Phase {
  if (groups.includes('bootstrap')) return 'bootstrap';
  if (groups.includes('render_dependent')) return 'render';
  if (groups.includes('async')) return 'async';
  return 'unknown';
}

function projectRoute(graph: GraphIndex, path: string, entry: RouteGraph) {
  const record = entry.record;
  if (!record) throw new Error('Incomplete analyzer export: missing route record for ' + path);
  const analysis = analyzeReachability(graph, entry, record);
  const modulePath = (id: string) => graph.modules.get(id)?.path ?? id;
  const chunks = [...entry.outputs].flatMap(([file, output]) => {
    if (!file.startsWith('[client-fs]/') || !isScript(file)) return [];
    const groups = unique(entry.groups.get(file) ?? []);
    const parts = entry.parts.get(file);
    const values = [...(parts?.values() ?? [])];
    const identities = unique(output.modules);
    const paths = new Set(identities.map(modulePath));
    const modules = identities.map((id) => {
      const sourcePath = modulePath(id);
      const evidence = analysis.lazy.get(id);
      const edges = (graph.inbound.get(id) ?? []).filter(
        (edge) => !analysis.exact || analysis.reachable.has(edge.sourceId),
      );
      const imports = [
        ...new Map(
          [...edges, ...(evidence?.edges ?? [])].map((edge) => [
            edge.kind + '\0' + edge.path,
            edge,
          ]),
        ).values(),
      ];
      return {
        path: sourcePath,
        id,
        bytes: parts?.get(sourcePath)?.size,
        lazy: evidence ? true : null,
        lazyEvidence: evidence
          ? (evidence.direct ? 'Indexed async target' : 'Async target via same-source variant') +
            (analysis.exact ? '' : ' (route reachability unknown)')
          : '',
        imports,
      };
    });
    const unattributed = [...(parts ?? [])]
      .filter(([source]) => !paths.has(source))
      .map(([source, part]) => ({ path: source, bytes: part.size }));
    return [
      {
        file,
        phase: outputPhase(groups),
        groups,
        coverage: output.coverage,
        loaders: output.asyncLoaders.map(modulePath),
        sizes: {
          attributed: values.length ? values.reduce((n, p) => n + p.size, 0) : null,
          compressed: values.length ? values.reduce((n, p) => n + p.compressed, 0) : null,
        },
        modules: [...modules, ...unattributed],
      },
    ];
  });
  // A client-reference proxy is explicit graph evidence of a server/client boundary.
  const emitted = new Set(
    [...entry.outputs.values()]
      .filter((output) => output.filename.startsWith('[client-fs]/') && isScript(output.filename))
      .flatMap((output) => output.modules),
  );
  const boundaryPaths = new Map<string, Set<string>>();
  if (analysis.exact) {
    for (const id of analysis.reachable) {
      const proxy = graph.modules.get(id);
      if (!proxy || !/\[client reference proxy\]/.test(id)) continue;
      const variants = traverse([id], (variant) => {
        const module = graph.modules.get(variant);
        return module?.path === proxy.path
          ? module.dependencies.sync.filter((next) => graph.modules.get(next)?.path === proxy.path)
          : [];
      });
      if (![...variants].some((variant) => variant !== id && emitted.has(variant))) continue;
      const sourceVariants = traverse([id], (variant) =>
        (graph.inbound.get(variant) ?? [])
          .filter(
            (edge) =>
              edge.path === proxy.path &&
              analysis.reachable.has(edge.sourceId) &&
              !emitted.has(edge.sourceId),
          )
          .map((edge) => edge.sourceId),
      );
      const importers = [...sourceVariants].flatMap((variant) =>
        (graph.inbound.get(variant) ?? [])
          .filter((edge) => analysis.reachable.has(edge.sourceId) && edge.path !== proxy.path)
          .map((edge) => edge.path),
      );
      if (!importers.length) continue;
      const paths = boundaryPaths.get(proxy.path) ?? new Set<string>();
      for (const importer of importers) paths.add(importer);
      boundaryPaths.set(proxy.path, paths);
    }
  }
  const boundaries = analysis.exact
    ? [...boundaryPaths].map(([source, importers]) => ({
        path: source,
        importers: [...importers].toSorted(),
      }))
    : undefined;
  return {
    path,
    chunks,
    unknownGroupCoverage: !record.exactGroups,
    ...(boundaries ? { boundaries } : {}),
  };
}

export function parseGraph(input: readonly unknown[]): Build {
  const [header, ...rest] = input;
  if (!header || typeof header !== 'object' || !('type' in header) || header.type !== 'meta')
    throw new Error('Expected a Next.js analyzer graph v1 export.');
  const meta = decodeRecord(header);
  if (meta.type !== 'meta') throw new Error('Expected a Next.js analyzer graph v1 export.');
  // Decode as the index is built to avoid retaining a second full graph.
  const graph = indexGraph(
    (function* () {
      for (const value of rest) yield decodeRecord(value);
    })(),
  );
  const routes = [...graph.routes].map(([path, entry]) => projectRoute(graph, path, entry));
  if (meta.selectedRoutes !== null && routes.length !== meta.selectedRoutes)
    throw new Error('Incomplete analyzer export: route count differs from the snapshot header.');
  if (!routes.some((route) => route.chunks.length))
    throw new Error('This graph has no client JavaScript outputs.');
  return normalize({ name: meta.snapshotName, format: 'Turbopack graph', routes });
}
