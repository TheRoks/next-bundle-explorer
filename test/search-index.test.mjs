import test from 'node:test';
import assert from 'node:assert/strict';
import { searchIndex, searchEntries } from '../dist/src/domain/search-index.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

test('search ranks exact matches and preserves route context', () => {
  const build = normalize({
    routes: [
      {
        path: '/products',
        chunks: [
          {
            file: 'static/chunks/a.js',
            phase: 'initial',
            modules: [
              { path: 'src/Products.tsx', bytes: 42 },
              { path: 'node_modules/lib/index.js', bytes: 10 },
            ],
          },
        ],
      },
    ],
  });
  const entries = searchIndex(build);
  assert.ok(entries.some((entry) => entry.kind === 'package' && entry.label === 'lib'));
  assert.equal(searchEntries(entries, '/products')[0].kind, 'route');
  assert.equal(searchEntries(entries, 'Products.tsx')[0].route, '/products');
  assert.equal(searchEntries(entries, 'missing').length, 0);
  assert.equal(searchEntries(entries, '', 1).length, 1);
});
