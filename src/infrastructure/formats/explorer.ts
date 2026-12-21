import { decodeCapture } from './capture.js';
import {
  PHASES,
  type Build,
  type Chunk,
  type ImportEdge,
  type ModuleInfo,
  type Phase,
  type Route,
} from '../../domain/bundle.js';
import { assetKey } from '../../domain/assets.js';
import {
  array,
  boolean,
  bytes,
  isRecord,
  optionalString,
  record,
  string,
  strings,
} from './json.js';

function moduleOf(input: unknown): ModuleInfo | null {
  const item = typeof input === 'string' ? { path: input } : record(input);
  const path = string(item.path, string(item.name));
  if (!path) return null;
  const imports = array(item.imports).flatMap((value): ImportEdge[] => {
    const edge = typeof value === 'string' ? { path: value, kind: 'import' } : record(value);
    return typeof edge.path === 'string'
      ? [{ path: edge.path, kind: string(edge.kind, 'import') }]
      : [];
  });
  return {
    path,
    id: string(item.id, path),
    lazy: boolean(item.lazy),
    rendered: boolean(item.rendered),
    component: string(item.component),
    lazyEvidence: string(item.lazyEvidence),
    size: bytes(item.bytes ?? item.size),
    imports,
  };
}

function chunkOf(input: unknown): Chunk | null {
  const item = record(input);
  const file = string(item.file, string(item.filename));
  if (!file) return null;
  const phase: Phase = PHASES.find((candidate) => candidate === item.phase) ?? 'unknown';
  const sizes = record(item.sizes);
  const measured = record(item.measured);
  return {
    file,
    key: string(item.key),
    phase,
    observed: phase === 'observed' || item.observed === true,
    sizes: {
      raw: bytes(sizes.raw ?? item.bytes),
      gzip: bytes(sizes.gzip ?? item.gzipBytes),
      attributed: bytes(sizes.attributed),
      compressed: bytes(sizes.compressed),
      stat: bytes(sizes.stat),
    },
    modules: array(item.modules).flatMap((module) => {
      const normalized = moduleOf(module);
      return normalized ? [normalized] : [];
    }),
    loaders: strings(item.loaders),
    groups: strings(item.groups),
    coverage: string(item.coverage, 'Unspecified'),
    client: item.client !== false,
    ...(measured.raw === 'emitted-file' || measured.gzip === 'emitted-file'
      ? {
          measured: {
            ...(measured.raw === 'emitted-file' ? { raw: 'emitted-file' as const } : {}),
            ...(measured.gzip === 'emitted-file' ? { gzip: 'emitted-file' as const } : {}),
          },
        }
      : {}),
  };
}

function routeOf(input: unknown): Route {
  if (!isRecord(input) || typeof input.path !== 'string' || !Array.isArray(input.chunks))
    throw new Error('Expected each route to have a path and a chunks array.');
  const chunks = array(input.chunks).map((value) => {
    const chunk = chunkOf(value);
    if (!chunk) throw new Error('Expected a chunk filename on route ' + input.path);
    return chunk;
  });
  const files = chunks.map((chunk) => assetKey(chunk.file));
  if (new Set(files).size !== files.length)
    throw new Error('Duplicate chunk file on route ' + input.path);
  return {
    path: input.path,
    chunks,
    total: bytes(input.firstLoadUncompressedJsBytes ?? input.total),
    note: string(input.note),
    unknownGroupCoverage: input.unknownGroupCoverage === true,
    ...(Array.isArray(input.boundaries)
      ? {
          boundaries: array(input.boundaries).flatMap((value) => {
            const item = record(value);
            const path = string(item.path);
            return path ? [{ path, importers: strings(item.importers) }] : [];
          }),
        }
      : {}),
  };
}
export function normalize(input: unknown): Build {
  const data = record(input);
  const routes = array(data.routes).map(routeOf);
  if (!routes.length)
    throw new Error('Expected at least one route with a path and a chunks array.');
  if (new Set(routes.map((route) => route.path)).size !== routes.length)
    throw new Error('Each route path must be unique.');
  const nextVersion = optionalString(data.nextVersion);
  return {
    name: string(data.name),
    format: string(data.format, 'Explorer JSON'),
    routes,
    ...(nextVersion ? { nextVersion } : {}),
    ...(data.capture === undefined ? {} : { capture: decodeCapture(data.capture) }),
  };
}
