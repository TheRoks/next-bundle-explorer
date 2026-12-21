import test from 'node:test';
import assert from 'node:assert/strict';
import { bundleLandscape } from '../dist/src/domain/bundle-landscape.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

test('landscape excludes unknown attribution and uses stable bounded positions', () => {
  const build = normalize({
    name: 'fixture',
    routes: [
      {
        path: '/',
        chunks: [
          {
            file: 'a.js',
            phase: 'initial',
            modules: [
              { path: 'node_modules/react/index.js', bytes: 100 },
              { path: 'node_modules/next/index.js', bytes: 50 },
              { path: 'src/unknown.ts' },
            ],
          },
        ],
      },
    ],
  });
  const blocks = bundleLandscape(build.routes[0], 'all');
  assert.equal(blocks.length, 2);
  assert.deepEqual(
    blocks.map((block) => block.bytes),
    [100, 50],
  );
  assert.deepEqual(bundleLandscape(build.routes[0], 'all'), blocks);
});
