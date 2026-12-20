import { DIAGNOSTICS_FORMAT, type Build } from './bundle.js';
import { assetKey } from './assets.js';

/** Combine only analyses whose routes and output paths overlap. */
export function combine(parts: readonly Build[], name = ''): Build {
  const primary = parts.filter((part) => part.format !== DIAGNOSTICS_FORMAT);
  const diagnostics = parts.filter((part) => part.format === DIAGNOSTICS_FORMAT);
  if (primary.length > 1 || diagnostics.length > 1)
    throw new Error(
      'Import one graph or stats file per build, optionally with its matching route diagnostics.',
    );
  const build = primary[0] ?? diagnostics[0];
  if (!build) throw new Error('Choose at least one file or paste analysis data.');
  const diagnostic = diagnostics[0];
  if (!primary.length || !diagnostic) return { ...build, name: name || build.name };
  const details = new Map(diagnostic.routes.map((route) => [route.path, route]));
  let matches = 0;
  const routes = build.routes.map((route) => {
    const stats = details.get(route.path);
    if (!stats) return route;
    details.delete(route.path);
    const first = new Map(stats.chunks.map((chunk) => [assetKey(chunk.file), chunk]));
    const chunks = route.chunks.map((chunk) => {
      const key = assetKey(chunk.file);
      if (!first.delete(key)) return chunk;
      matches++;
      return { ...chunk, phase: 'initial' as const };
    });
    return { ...route, total: stats.total, chunks: [...chunks, ...first.values()] };
  });
  if (!matches)
    throw new Error(
      'These files share no route and chunk paths. Import them separately or use exports from the same build.',
    );
  return {
    ...build,
    name: name || build.name,
    format: build.format + ' + route diagnostics',
    routes: [...routes, ...details.values()],
  };
}
