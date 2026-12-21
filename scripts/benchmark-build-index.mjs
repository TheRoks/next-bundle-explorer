import { buildIndex, initialBuildIds } from '../dist/src/application/build-index.js';
import { performance } from 'node:perf_hooks';

const count = 20;
const builds = Array.from({ length: count }, (_build, index) => ({
  name: 'Build ' + index,
  routes: Array.from({ length: 100 }, (_route, route) => ({
    path: '/page-' + route,
    chunks: Array.from({ length: 10 }, (_chunk, chunk) => ({
      file: 'static/chunk-' + chunk + '.js',
      modules: Array.from({ length: 8 }, (_module, module) => ({
        path: 'src/module-' + module + '.tsx',
      })),
    })),
  })),
}));
function measure(value) {
  const start = performance.now();
  const json = JSON.stringify(value);
  return { bytes: Buffer.byteLength(json), serializeMs: Math.round(performance.now() - start) };
}
const index = buildIndex(builds);
const selected = initialBuildIds(index, null).map((id) => builds[Number(id.split('-')[1])]);
console.log(
  JSON.stringify(
    { builds: count, aggregate: measure(builds), initial: measure([index, ...selected]) },
    null,
    2,
  ),
);
