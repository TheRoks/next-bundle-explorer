import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencyVersions } from '../dist/src/domain/dependency-versions.js';
import { parse } from '../dist/src/infrastructure/formats/parse.js';

const module = (version) => ({
  path:
    'node_modules/' + (version ? '.pnpm/lib@' + version + '/node_modules/' : '') + 'lib/index.js',
  bytes: 100,
});

test('reports only distinct known package versions and preserves route evidence', () => {
  const build = parse(
    JSON.stringify({
      name: 'test',
      routes: [
        {
          path: '/',
          chunks: [
            {
              file: 'static/chunks/a.js',
              phase: 'initial',
              modules: [module('1.0.0'), module('2.0.0'), module(null)],
            },
          ],
        },
        {
          path: '/other',
          chunks: [{ file: 'static/chunks/b.js', phase: 'async', modules: [module('2.0.0')] }],
        },
      ],
    }),
  );
  const [conflict] = dependencyVersions(build);
  assert.equal(conflict.name, 'lib');
  assert.deepEqual(
    conflict.versions.map((entry) => entry.version),
    ['1.0.0', '2.0.0'],
  );
  assert.deepEqual(conflict.versions[1].routes, ['/', '/other']);
  assert.deepEqual(conflict.unversionedRoutes, ['/']);
  assert.deepEqual(conflict.overlappingRoutes, ['/']);
});
