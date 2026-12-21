import test from 'node:test';
import assert from 'node:assert/strict';
import { routeKind, routeCoverage } from '../dist/src/domain/route-coverage.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

test('coverage separates non-page routes without treating them as zero', () => {
  const paths = ['/', '/api/data', '/_global-error', '/robots.txt', '/sitemap.xml', '/file.custom'];
  assert.equal(routeKind('/products/[id]'), 'page');
  const build = normalize({ routes: paths.map((path) => ({ path, chunks: [] })) });
  assert.deepEqual(routeCoverage(build, 'raw', 'initial'), {
    complete: 1,
    partial: 0,
    unavailable: 0,
    api: 1,
    internal: 1,
    metadata: 2,
    unknown: 1,
  });
});
