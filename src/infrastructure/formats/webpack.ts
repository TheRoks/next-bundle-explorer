import type { Build, Phase } from '../../domain/bundle.js';
import { isScript } from '../../domain/assets.js';
import { getOrCreate, traverse, unique } from '../../domain/collections.js';
import { normalize } from './explorer.js';
import { array, bytes, isRecord, record, string, type JsonRecord } from './json.js';

function appRoute(name: string): string {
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
}
const dynamicImport = (type: unknown): boolean =>
  typeof type === 'string' && /import\(\)|dynamic import/i.test(type);
const chunkIds = (value: unknown): string[] =>
  array(value).flatMap((id) =>
    typeof id === 'string' || typeof id === 'number' ? [String(id)] : [],
  );
const filesOf = (value: unknown): string[] =>
  array(value)
    .map((item) => (typeof item === 'string' ? item : record(item).name))
    .filter((file): file is string => typeof file === 'string' && isScript(file));

interface ModuleProjection {
  path: string;
  id: string;
  bytes: number | null;
  lazy: true | null;
  imports: { path: string; kind: string }[];
}
interface ChunkProjection {
  file: string;
  phase: Phase;
  sizes: { stat: number | null };
  modules: ModuleProjection[];
}
interface RouteProjection {
  path: string;
  chunks: ChunkProjection[];
}

function indexModules(data: JsonRecord): Map<string, Map<string, ModuleProjection>> {
  const byChunk = new Map<string, Map<string, ModuleProjection>>();
  const visit = (items: unknown, inherited: string[] = []) => {
    for (const value of array(items)) {
      const item = record(value);
      const own = chunkIds(item.chunks);
      const ids = own.length ? own : inherited;
      if (array(item.modules).length) {
        visit(item.modules, ids);
        continue;
      }
      const path = string(item.nameForCondition, string(item.name, string(item.identifier)));
      if (!path) continue;
      const reasons = array(item.reasons)
        .filter(isRecord)
        .filter((reason) => reason.active !== false && typeof reason.moduleName === 'string');
      const module: ModuleProjection = {
        path,
        id: string(item.identifier, path),
        bytes: bytes(item.size),
        lazy: reasons.some((reason) => dynamicImport(reason.type)) ? true : null,
        imports: reasons.map((reason) => ({
          path: string(reason.moduleName),
          kind: dynamicImport(reason.type) ? 'async' : 'sync',
        })),
      };
      for (const id of ids) getOrCreate(byChunk, id, () => new Map()).set(module.id, module);
    }
  };
  visit(data.modules);
  for (const chunk of array(data.chunks).filter(isRecord))
    visit(chunk.modules, chunkIds([chunk.id]));
  return byChunk;
}

export function parseWebpack(input: unknown): Build {
  const data = record(input);
  const assets = new Map(
    array(data.assets)
      .filter(isRecord)
      .flatMap((asset) =>
        typeof asset.name === 'string' ? [[asset.name, bytes(asset.size)] as const] : [],
      ),
  );
  const chunkById = new Map(
    array(data.chunks)
      .filter(isRecord)
      .flatMap((chunk) => chunkIds([chunk.id]).map((id) => [id, chunk] as const)),
  );
  const byChunk = indexModules(data);
  const routes = new Map<string, RouteProjection>();
  for (const [name, value] of Object.entries(record(data.entrypoints))) {
    if (!isRecord(value)) continue;
    const initialIds = chunkIds(value.chunks);
    const ids = traverse(initialIds, (id) => chunkIds(chunkById.get(id)?.children));
    const first = unique([
      ...filesOf(value.assets),
      ...initialIds.flatMap((id) => filesOf(chunkById.get(id)?.files)),
    ]);
    const makeChunk = (file: string, phase: Phase): ChunkProjection => ({
      file,
      phase,
      sizes: { stat: assets.get(file) ?? null },
      modules: [],
    });
    const chunks = new Map(first.map((file) => [file, makeChunk(file, 'initial')]));
    for (const id of ids) {
      const chunk = chunkById.get(id);
      for (const file of filesOf(chunk?.files)) {
        const current = getOrCreate(chunks, file, () =>
          makeChunk(file, chunk?.initial === false ? 'async' : 'unknown'),
        );
        current.modules = [
          ...new Map(
            [...current.modules, ...(byChunk.get(id)?.values() ?? [])].map((module) => [
              module.id,
              module,
            ]),
          ).values(),
        ];
      }
    }
    if (!chunks.size) continue;
    const path = routes.has(appRoute(name)) ? name : appRoute(name);
    routes.set(path, { path, chunks: [...chunks.values()] });
  }
  if (!routes.size)
    throw new Error(
      'Webpack stats need client entrypoints with JavaScript assets or chunk references.',
    );
  return normalize({ format: 'Webpack client stats', routes: [...routes.values()] });
}
