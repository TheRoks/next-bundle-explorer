import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';
import { contributorRegressions } from '../dist/src/domain/contributor-regressions.js';

const build = (size) =>
  normalize({
    nextVersion: '16.5.3',
    routes: ['/', '/other'].map((path) => ({
      path,
      chunks: [
        {
          file: 'static/chunks/shared.js',
          phase: 'initial',
          bytes: size,
          modules: [
            { path: 'node_modules/lib/index.js', bytes: size, imports: ['src/page.tsx'] },
            { path: 'src/unknown.ts', bytes: null },
          ],
        },
      ],
    })),
  });

test('ranks attribution by maximum route increase without double counting shared sources', () => {
  const result = contributorRegressions(build(100), build(140), 'package', 'all');
  const lib = result.find((item) => item.name === 'lib');
  assert.equal(lib.maxIncrease, 40);
  assert.deepEqual(lib.routes, ['/', '/other']);
  assert.deepEqual(lib.importers, ['src/page.tsx']);
  assert.ok(!result.some((item) => item.name === 'src/unknown.ts'));
});
