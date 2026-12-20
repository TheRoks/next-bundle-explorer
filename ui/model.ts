import type {
  Build,
  Chunk,
  Comparison,
  ImportEdge,
  Metric,
  ModuleInfo,
  Phase,
  Route,
  RouteTotal,
  Scope,
  Suspect,
} from './types.js';

// These optional fields describe accepted external formats. Normalize them into
// a single typed model before any data is used by the dashboard.
interface RawModule {
  path?: string;
  name?: string;
  id?: string;
  lazy?: boolean | null;
  rendered?: boolean | null;
  component?: string;
  lazyEvidence?: string;
  bytes?: number | null;
  size?: number | null;
  imports?: (string | ImportEdge)[];
}
interface RawChunk {
  file?: string;
  filename?: string;
  key?: string;
  phase?: Phase;
  observed?: boolean;
  sizes?: Partial<Record<Metric, number | null>>;
  bytes?: number;
  gzipBytes?: number;
  modules?: (RawModule | string)[];
  loaders?: string[];
  groups?: string[];
  coverage?: string;
  client?: boolean;
}
interface RawRoute {
  path: string;
  chunks: RawChunk[];
  total?: number | null;
  firstLoadUncompressedJsBytes?: number;
  note?: string;
  unknownGroupCoverage?: boolean;
}
interface RawBuild {
  name?: string;
  format?: string;
  routes: RawRoute[];
}
interface Diagnostic {
  route: string;
  firstLoadUncompressedJsBytes?: number;
  firstLoadChunkPaths: string[];
}
type Dependencies = Partial<Record<'sync' | 'async', string[]>>;
interface GraphRecord {
  type: string;
  schema_version?: number;
  selected_routes?: number;
  snapshot_name?: string;
  route?: string;
  filename: string;
  ident: string;
  path: string;
  dependencies?: Dependencies;
  entries?: { module_ident: string }[];
  coverage?: string | { entries?: string; groups?: string };
  async_loaders?: string[];
  kind: string;
  trigger_join?: string;
  trigger_module_ident: string;
  outputs?: string[];
  source_path: string;
  size?: number;
  compressed_size?: number;
  modules?: string[];
}
interface GraphRoute {
  record?: GraphRecord;
  outputs: Map<string, GraphRecord>;
  groups: Map<string, string[]>;
  parts: Map<string, Map<string, { size: number; compressed: number }>>;
  asyncTargets: Set<string>;
}
interface WebpackReason {
  active?: boolean;
  moduleName: string;
  type?: string;
}
type WebpackAsset = string | { name: string };
type WebpackId = string | number;
interface WebpackModule {
  chunks?: WebpackId[];
  modules?: WebpackModule[];
  nameForCondition?: string;
  name?: string;
  identifier?: string;
  reasons?: WebpackReason[];
  size?: number;
}
interface WebpackChunk {
  id: WebpackId;
  modules?: WebpackModule[];
  files?: WebpackAsset[];
  children?: WebpackId[];
  initial?: boolean;
}
interface WebpackStats {
  name?: string;
  assets?: { name: string; size: number }[];
  entrypoints?: Record<string, { assets?: WebpackAsset[]; chunks?: WebpackId[] }>;
  modules?: WebpackModule[];
  chunks?: WebpackChunk[];
  children?: WebpackStats[];
  routes?: RawRoute[];
}
const kinds = ['sync', 'async'] as const;
const list = <T>(value: T[] | undefined | null): T[] => (Array.isArray(value) ? value : []);
const bytes = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const phases: Phase[] = ['observed', 'initial', 'bootstrap', 'render', 'async', 'unknown'];
const clean = (value: unknown) =>
  String(value ?? '')
    .replaceAll('\\', '/')
    .replace(/\?.*$/, '');
const isScript = (value: unknown) => /\.(?:m?js|cjs)$/i.test(clean(value));
export const assetKey = (value: string) => {
  const name = clean(value);
  const position = name.lastIndexOf('static/chunks/');
  return position < 0 ? name.replace(/^\.\//, '') : name.slice(position);
};
const base = (path: string) => clean(path).split('/').pop();
export const moduleLabel = (path: string) =>
  (base(path) || path).replace(/\.(?:[cm]?[jt]sx?|css)$/, '');
export const phaseLabels: Record<Phase, string> = {
  observed: 'Observed initial',
  initial: 'First-load list',
  bootstrap: 'Bootstrap',
  render: 'Render-dependent',
  async: 'Async group',
  unknown: 'Unknown',
};
export const metricLabels: Record<Metric, string> = {
  raw: 'Uncompressed output',
  gzip: 'Gzip',
  attributed: 'Attributed raw',
  compressed: 'Attributed compressed',
  stat: 'Webpack asset size',
};
const appRoute = (name: string) => {
  if (!name.startsWith('app/') && !name.startsWith('pages/')) return name;
  return (
    '/' +
    name
      .split('/')
      .slice(1)
      .filter((segment) => !/^\(.*\)$|^@/.test(segment))
      .join('/')
      .replace(/(?:^|\/)(?:page|index)$/, '')
  );
};
const str = (value: unknown, fallback = '') =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

function moduleOf(input: RawModule | string): ModuleInfo | null {
  const item = typeof input === 'string' ? { path: input } : input;
  if (!item || typeof item !== 'object') return null;
  const path = str(item.path, str(item.name));
  if (!path) return null;
  return {
    path,
    id: str(item.id, path),
    lazy: typeof item.lazy === 'boolean' ? item.lazy : null,
    rendered: typeof item.rendered === 'boolean' ? item.rendered : null,
    component: str(item.component),
    lazyEvidence: str(item.lazyEvidence),
    size: bytes(item.bytes ?? item.size),
    imports: list(item.imports)
      .map((edge) => (typeof edge === 'string' ? { path: edge, kind: 'import' } : edge))
      .filter((edge) => edge && typeof edge.path === 'string')
      .map((edge) => ({ path: edge.path, kind: str(edge.kind, 'import') })),
  };
}

function chunkOf(input: RawChunk): Chunk | null {
  if (!input || typeof input !== 'object') return null;
  const file = str(input.file, str(input.filename));
  if (!file) return null;
  const phase = input.phase && phases.includes(input.phase) ? input.phase : 'unknown';
  return {
    file,
    key: str(input.key),
    phase,
    observed: phase === 'observed' || input.observed === true,
    sizes: Object.fromEntries(
      (Object.keys(metricLabels) as Metric[]).map((metric) => [
        metric,
        bytes(
          input.sizes?.[metric] ??
            (metric === 'raw' ? input.bytes : metric === 'gzip' ? input.gzipBytes : null),
        ),
      ]),
    ) as Record<Metric, number | null>,
    modules: list(input.modules)
      .map(moduleOf)
      .filter((m): m is ModuleInfo => m !== null),
    loaders: list(input.loaders).filter((x) => typeof x === 'string'),
    groups: list(input.groups).filter((x) => typeof x === 'string'),
    coverage: str(input.coverage, 'Unspecified'),
    client: input.client !== false,
  };
}

function normalize(data: RawBuild): Build {
  const routes = list(data.routes)
    .filter((r) => r && typeof r.path === 'string' && Array.isArray(r.chunks))
    .map((r) => ({
      path: r.path,
      chunks: r.chunks.map(chunkOf).filter((c): c is Chunk => c !== null),
      total: bytes(r.firstLoadUncompressedJsBytes ?? r.total),
      note: str(r.note),
      unknownGroupCoverage: r.unknownGroupCoverage === true,
    }));
  if (!routes.length) throw Error('Expected at least one route with a path and a chunks array.');
  if (new Set(routes.map((r) => r.path)).size !== routes.length)
    throw Error('Each route path must be unique.');
  for (const route of routes) {
    const files = route.chunks.map((chunk) => assetKey(chunk.file));
    if (new Set(files).size !== files.length)
      throw Error('Duplicate chunk file on route ' + route.path);
  }
  return { name: str(data.name), format: str(data.format, 'Explorer JSON'), routes };
}

function diagnostics(rows: Diagnostic[]) {
  return normalize({
    format: 'Next.js route diagnostics',
    routes: rows.map((row) => ({
      path: row.route,
      firstLoadUncompressedJsBytes: row.firstLoadUncompressedJsBytes,
      chunks: [...new Set(list(row.firstLoadChunkPaths))].map((file) => ({
        file,
        phase: 'initial',
        coverage: 'File only',
      })),
    })),
  });
}

export function parseGraph(input: unknown[]): Build {
  const records = input as GraphRecord[];
  const meta = records[0];
  if (meta?.type !== 'meta' || meta.schema_version !== 1)
    throw Error('Expected a Next.js analyzer graph v1 export.');
  const modules = new Map<string, GraphRecord>(),
    inbound = new Map<string, (ImportEdge & { sourceId: string })[]>(),
    routes = new Map<string, GraphRoute>();
  const routeOf = (path: string): GraphRoute => {
    if (!routes.has(path))
      routes.set(path, {
        outputs: new Map(),
        groups: new Map(),
        parts: new Map(),
        asyncTargets: new Set(),
      });
    return routes.get(path)!;
  };
  for (const record of records) {
    if (!record || typeof record !== 'object') throw Error('Invalid analyzer record.');
    const { type, route, filename, ident } = record;
    if (type === 'module') modules.set(ident, record);
    if (typeof route !== 'string') continue;
    const entry = routeOf(route);
    if (type === 'route') entry.record = record;
    if (type === 'output') {
      entry.outputs.set(filename, record);
      for (const id of list(record.async_loaders)) entry.asyncTargets.add(id);
    }
    if (type === 'group') {
      if (record.kind === 'async' && record.trigger_join === 'joined')
        entry.asyncTargets.add(record.trigger_module_ident);
      for (const file of new Set(list(record.outputs))) {
        if (!entry.groups.has(file)) entry.groups.set(file, []);
        entry.groups.get(file)!.push(record.kind);
      }
    }
    if (type === 'part') {
      if (!entry.parts.has(filename)) entry.parts.set(filename, new Map());
      const parts = entry.parts.get(filename)!;
      const old = parts.get(record.source_path) ?? { size: 0, compressed: 0 };
      parts.set(record.source_path, {
        size: old.size + (bytes(record.size) ?? 0),
        compressed: old.compressed + (bytes(record.compressed_size) ?? 0),
      });
    }
  }
  for (const [ident, module] of modules) {
    for (const kind of kinds)
      for (const target of new Set(list(module.dependencies?.[kind]))) {
        if (!inbound.has(target)) inbound.set(target, []);
        inbound.get(target)!.push({ path: module.path || ident, sourceId: ident, kind });
      }
  }
  const result: RawRoute[] = [];
  for (const [path, entry] of routes) {
    if (!entry.record) throw Error('Incomplete analyzer export: missing route record for ' + path);
    // Traverse exact module identities reachable from this route's endpoint roots.
    // The exported module graph is global, even for a route-filtered export.
    const roots = list(entry.record.entries).map((root) => root.module_ident);
    const reachable = new Set(roots);
    const pending = [...roots];
    while (pending.length) {
      const current = modules.get(pending.pop()!);
      for (const kind of kinds) {
        for (const target of list(current?.dependencies?.[kind])) {
          if (reachable.has(target)) continue;
          reachable.add(target);
          pending.push(target);
        }
      }
    }
    const routeScoped =
      (typeof entry.record.coverage === 'object' && entry.record.coverage.entries) === 'exact' &&
      roots.length > 0;
    const lazyTargets = new Set(entry.asyncTargets);
    const asyncImporters = new Map<string, ImportEdge[]>();
    for (const sourceId of routeScoped ? reachable : modules.keys()) {
      const source = modules.get(sourceId);
      if (!source) continue;
      for (const targetId of list(source.dependencies?.async)) {
        lazyTargets.add(targetId);
        if (!asyncImporters.has(targetId)) asyncImporters.set(targetId, []);
        asyncImporters
          .get(targetId)!
          .push({ path: source.path, kind: routeScoped ? 'async' : 'async (route unknown)' });
      }
    }
    // next/dynamic can point to an RSC entry that resolves through the client
    // reference proxy into a distinct browser identity of the same source.
    // Propagate only along actual synchronous edges with identical source paths.
    const lazyEvidence = new Map<
      string,
      { direct: boolean; viaVariant: boolean; edges: ImportEdge[] }
    >();
    for (const target of lazyTargets) {
      const targetPath = modules.get(target)?.path;
      if (!targetPath) continue;
      const seen = new Set<string>();
      const queue = [target];
      const edges = asyncImporters.get(target) ?? [];
      while (queue.length) {
        const id = queue.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        const module = modules.get(id);
        if (module?.path !== targetPath) continue;
        const evidence = lazyEvidence.get(id) ?? { direct: false, viaVariant: false, edges: [] };
        evidence.direct ||= id === target;
        evidence.viaVariant ||= id !== target;
        evidence.edges.push(
          ...edges.map((edge) => ({
            ...edge,
            kind: id === target ? edge.kind : edge.kind + ' via same-source variant',
          })),
        );
        lazyEvidence.set(id, evidence);
        queue.push(...list(module.dependencies?.sync));
      }
    }
    const chunks: RawChunk[] = [];
    for (const [file, output] of entry.outputs) {
      if (!file.startsWith('[client-fs]/') || !isScript(file)) continue;
      const groups = [...new Set(entry.groups.get(file) ?? [])];
      const phase = groups.includes('bootstrap')
        ? 'bootstrap'
        : groups.includes('render_dependent')
          ? 'render'
          : groups.includes('async')
            ? 'async'
            : 'unknown';
      const parts = entry.parts.get(file);
      const values = parts ? [...parts.values()] : [];
      const identities = new Set(list(output.modules));
      const paths = new Set([...identities].map((id) => modules.get(id)?.path || id));
      const joined: RawModule[] = [...identities].map((id) => {
        const path = modules.get(id)?.path || id;
        const evidence = lazyEvidence.get(id);
        const edges = (inbound.get(id) ?? []).filter(
          (edge) => !routeScoped || reachable.has(edge.sourceId),
        );
        const imports = [...edges, ...(evidence?.edges ?? [])];
        const uniqueImports = [
          ...new Map(imports.map((edge) => [edge.kind + '\0' + edge.path, edge])).values(),
        ];
        return {
          path,
          id,
          bytes: parts?.get(path)?.size,
          lazy: evidence ? true : null,
          lazyEvidence: evidence
            ? (evidence.direct ? 'Indexed async target' : 'Async target via same-source variant') +
              (routeScoped ? '' : ' (route reachability unknown)')
            : '',
          imports: uniqueImports,
        };
      });
      for (const [source, part] of parts ?? []) {
        if (!paths.has(source)) joined.push({ path: source, bytes: part.size });
      }
      chunks.push({
        file,
        phase,
        groups,
        coverage: typeof output.coverage === 'string' ? output.coverage : undefined,
        loaders: list(output.async_loaders).map((id) => modules.get(id)?.path || id),
        sizes: {
          attributed: values.length ? values.reduce((n, p) => n + p.size, 0) : null,
          compressed: values.length ? values.reduce((n, p) => n + p.compressed, 0) : null,
        },
        modules: joined,
      });
    }
    result.push({
      path,
      chunks,
      unknownGroupCoverage:
        (typeof entry.record.coverage === 'object' && entry.record.coverage.groups) !== 'exact',
    });
  }
  if (meta.selected_routes !== undefined && result.length !== meta.selected_routes)
    throw Error('Incomplete analyzer export: route count differs from the snapshot header.');
  if (!result.some((route) => route.chunks.length))
    throw Error('This graph has no client JavaScript outputs.');
  return normalize({ name: meta.snapshot_name, format: 'Turbopack graph', routes: result });
}

function webpack(data: WebpackStats): Build {
  const asset = new Map(list(data.assets).map((a) => [a.name, a.size]));
  const entries = Object.entries(data.entrypoints ?? {});
  const byChunk = new Map<string, Map<string, RawModule>>();
  const visit = (items: WebpackModule[] | undefined, inherited: WebpackId[] = []) => {
    for (const item of list(items)) {
      const ids = list(item.chunks).length ? item.chunks! : inherited;
      if (list(item.modules).length) {
        visit(item.modules, ids);
        continue;
      }
      const path = str(item.nameForCondition, str(item.name, str(item.identifier)));
      if (!path) continue;
      const reasons = list(item.reasons).filter(
        (reason) => reason.active !== false && reason.moduleName,
      );
      const record = {
        path,
        id: str(item.identifier, path),
        bytes: item.size,
        lazy: reasons.some((r) => /import\(\)|dynamic import/i.test(r.type ?? '')) ? true : null,
        imports: reasons.map((r) => ({
          path: r.moduleName,
          kind: /import\(\)|dynamic import/i.test(r.type ?? '') ? 'async' : 'sync',
        })),
      };
      for (const id of ids) {
        if (!byChunk.has(String(id))) byChunk.set(String(id), new Map());
        byChunk.get(String(id))!.set(record.id, record);
      }
    }
  };
  visit(data.modules);
  for (const chunk of list(data.chunks)) visit(chunk.modules, [chunk.id]);
  const chunkById = new Map(list(data.chunks).map((c) => [String(c.id), c]));
  const outputs = new Map<string, RawRoute>();
  const filesOf = (values: WebpackAsset[] | undefined): string[] =>
    list(values)
      .map((value) => (typeof value === 'string' ? value : value?.name))
      .filter((file): file is string => typeof file === 'string' && isScript(file));
  for (const [name, entry] of entries) {
    if (typeof entry !== 'object' || !entry) continue;
    const first = new Set(filesOf(entry.assets));
    const initialIds = new Set(list(entry.chunks).map(String));
    const ids = new Set(initialIds);
    const pending = [...ids];
    while (pending.length) {
      const chunk = chunkById.get(pending.pop()!);
      for (const child of list(chunk?.children).map(String))
        if (!ids.has(child)) {
          ids.add(child);
          pending.push(child);
        }
    }
    for (const id of initialIds)
      for (const file of filesOf(chunkById.get(id)?.files)) first.add(file);
    const chunks = new Map<string, RawChunk>(
      [...first].map((file) => [
        file,
        { file, phase: 'initial', sizes: { stat: asset.get(file) }, modules: [] },
      ]),
    );
    for (const id of ids) {
      const c = chunkById.get(id);
      for (const file of filesOf(c?.files)) {
        const current = chunks.get(file) ?? {
          file,
          phase: c?.initial === false ? 'async' : 'unknown',
          sizes: { stat: asset.get(file) },
          modules: [],
        };
        current.modules = [
          ...new Map(
            [...(current.modules ?? []), ...(byChunk.get(id)?.values() ?? [])].map((m) => [
              typeof m === 'string' ? m : m.id,
              m,
            ]),
          ).values(),
        ];
        chunks.set(file, current);
      }
    }
    if (!chunks.size) continue;
    let path = appRoute(name);
    if (outputs.has(path)) path = name;
    outputs.set(path, { path, chunks: [...chunks.values()] });
  }
  if (!outputs.size)
    throw Error(
      'Webpack stats need client entrypoints with JavaScript assets or chunk references.',
    );
  return normalize({ format: 'Webpack client stats', routes: [...outputs.values()] });
}

export function parse(text: string): Build {
  const trimmed = text.trim().replace(/^\uFEFF/, '');
  if (!trimmed) throw Error('Choose a file or paste bundle-analysis data.');
  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2)
      throw Error('Invalid JSON. Check the pasted text or choose a supported export.');
    let records: GraphRecord[];
    try {
      records = lines.map((line) => JSON.parse(line));
    } catch {
      throw Error('Invalid JSON or JSONL. Each JSONL line must be a complete record.');
    }
    if (records[0]?.type === 'meta') return parseGraph(records);
    throw Error('Unrecognized JSONL. Import a Next.js analyzer graph v1 export.');
  }
  if (
    Array.isArray(data) &&
    data.length &&
    data.every((row) => typeof row?.route === 'string' && Array.isArray(row.firstLoadChunkPaths))
  )
    return diagnostics(data);
  if (Array.isArray(data) && data[0]?.type === 'meta') return parseGraph(data);
  const object = data as WebpackStats & RawBuild;
  if (object?.entrypoints) return webpack(object);
  if (Array.isArray(object?.children)) {
    const clients = object.children.filter(
      (child) => /^(client|webpack-client)$/i.test(child?.name ?? '') && child.entrypoints,
    );
    if (clients.length === 1) return webpack(clients[0]);
  }
  if (Array.isArray(object?.routes)) return normalize(object);
  throw Error(
    'Unsupported format. Use Turbopack graph JSONL, route-bundle-stats.json, Webpack client stats JSON, or Explorer JSON.',
  );
}

export function combine(parts: Build[], name: string): Build {
  const primary = parts.filter((p) => p.format !== 'Next.js route diagnostics');
  const diagnostic = parts.filter((p) => p.format === 'Next.js route diagnostics');
  if (primary.length > 1 || diagnostic.length > 1)
    throw Error(
      'Import one graph or stats file per build, optionally with its matching route diagnostics.',
    );
  const build = primary[0] ?? diagnostic[0];
  if (!build) throw Error('Choose at least one file or paste analysis data.');
  if (!primary.length || !diagnostic.length) return { ...build, name: name || build.name };
  const details = new Map(diagnostic[0].routes.map((route) => [route.path, route]));
  let matches = 0;
  const routes = build.routes.map((route) => {
    const stats = details.get(route.path);
    if (!stats) return route;
    details.delete(route.path);
    const first = new Map(stats.chunks.map((chunk) => [assetKey(chunk.file), chunk]));
    const chunks = route.chunks.map((chunk) => {
      const key = assetKey(chunk.file);
      if (!first.has(key)) return chunk;
      first.delete(key);
      matches++;
      return { ...chunk, phase: 'initial' as const };
    });
    return { ...route, total: stats.total, chunks: [...chunks, ...first.values()] };
  });
  if (!matches)
    throw Error(
      'These files share no route and chunk paths. Import them separately or use exports from the same build.',
    );
  return {
    ...build,
    name: name || build.name,
    format: build.format + ' + route diagnostics',
    routes: [...routes, ...details.values()],
  };
}

export function identity(chunk: Chunk) {
  if (chunk.key) return 'stable:' + chunk.key;
  const paths = [...new Set(chunk.modules.map((m) => clean(m.path)))].sort();
  if (paths.length && !['unsupported', 'not_a_chunk', 'File only'].includes(chunk.coverage))
    return 'modules:' + paths.join('\n');
  return 'file:' + assetKey(chunk.file);
}

export function compare(before: Route | null | undefined, after: Route): Comparison[] {
  const left = before?.chunks.filter((c) => c.client && isScript(c.file)) ?? [];
  const right = after.chunks.filter((c) => c.client && isScript(c.file));
  const leftFiles = new Map(left.map((c) => [assetKey(c.file), c]));
  const beforeKeys = new Map<string, Chunk | null>(),
    afterKeys = new Map<string, Chunk | null>(),
    used = new Set<Chunk>();
  for (const [chunks, keys] of [
    [left, beforeKeys],
    [right, afterKeys],
  ] as const) {
    for (const chunk of chunks) {
      const key = identity(chunk);
      keys.set(key, keys.has(key) ? null : chunk);
    }
  }
  const pairs: Comparison[] = right.map((target) => {
    const exact = leftFiles.get(assetKey(target.file));
    if (exact) used.add(exact);
    return { target, baseline: exact ?? null, match: exact ? 'File path' : '' };
  });
  for (const row of pairs) {
    if (row.baseline) continue;
    const key = identity(row.target!);
    const candidate = afterKeys.get(key) ? beforeKeys.get(key) : null;
    if (candidate && !used.has(candidate)) {
      used.add(candidate);
      row.baseline = candidate;
      row.match = key.startsWith('stable:') ? 'Stable key' : 'Module set';
    }
  }
  for (const baseline of left)
    if (!used.has(baseline)) pairs.push({ baseline, target: null, match: '' });
  return pairs;
}

export function phaseOf(chunk: Chunk): Phase {
  return chunk.observed ? 'observed' : chunk.phase;
}
export const firstLoad = (chunk: Chunk) =>
  ['observed', 'initial', 'bootstrap'].includes(phaseOf(chunk));
export function routeTotals(
  route: Route | null | undefined,
  metric: Metric,
  scope: Scope = 'initial',
): RouteTotal {
  const scripts = route?.chunks.filter((c) => c.client && isScript(c.file)) ?? [];
  const selected = scope === 'all' ? scripts : scripts.filter(firstLoad);
  const unknownPhase = scripts.filter((c) => phaseOf(c) === 'unknown').length;
  const missing = selected.filter((c) => c.sizes[metric] === null).length;
  if (route?.total != null && metric === 'raw' && scope === 'initial')
    return {
      size: route.total,
      missing: 0,
      count: selected.filter((c) => c.phase === 'initial').length,
      exact: true,
      label: 'Route diagnostics total',
      basis: 'diagnostics',
    };
  const known = selected.length - missing;
  const size = known ? selected.reduce((sum, c) => sum + (c.sizes[metric] ?? 0), 0) : null;
  const coverageGap =
    scope === 'initial' && (unknownPhase > 0 || route?.unknownGroupCoverage === true);
  const phaseLabel = selected.some((c) => c.observed)
    ? 'Observed + build-listed'
    : selected.some((c) => c.phase === 'bootstrap')
      ? 'Includes bootstrap'
      : 'Build first-load';
  const basis =
    scope === 'all'
      ? 'all'
      : [
          ...new Set(
            selected.map((chunk) =>
              ['initial', 'bootstrap'].includes(chunk.phase) ? chunk.phase : phaseOf(chunk),
            ),
          ),
        ]
          .sort()
          .join('+');
  return {
    size,
    missing,
    count: selected.length,
    exact: !missing && !coverageGap,
    label: scope === 'all' ? 'All listed client JS' : phaseLabel,
    basis,
  };
}

export function findSuspects(
  chunk: Chunk,
  evidence: Record<string, boolean | null> = {},
  pattern = '',
): Suspect[] {
  if (!firstLoad(chunk) && chunk.phase !== 'render') return [];
  const results = new Map<string, Suspect>();
  const all = String(pattern)
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  for (const module of chunk.modules) {
    const match = all.some(
      (p) => module.path.toLowerCase().includes(p) || module.component.toLowerCase().includes(p),
    );
    const recorded = Object.hasOwn(evidence, module.path) ? evidence[module.path] : undefined;
    const rendered = typeof recorded === 'boolean' ? recorded : module.rendered;
    if (rendered === true || module.lazy === false || (!module.lazy && !match)) continue;
    const strength =
      chunk.observed && rendered === false && module.lazy
        ? 3
        : rendered === false && firstLoad(chunk)
          ? 2
          : 1;
    const existing = results.get(module.path);
    if (!existing || strength > existing.strength)
      results.set(module.path, { module, rendered, strength, phase: phaseOf(chunk) });
  }
  return [...results.values()].sort(
    (a, b) => b.strength - a.strength || (b.module.size ?? -1) - (a.module.size ?? -1),
  );
}
