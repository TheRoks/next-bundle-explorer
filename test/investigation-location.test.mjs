import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeLocation, decodeLocation } from '../dist/src/domain/investigation-location.js';
test('round trips a local investigation without external URLs', () => {
  const location = {
    target: 'capture-id',
    reference: 'base-id',
    route: '/products/[id]',
    referenceRoute: '/old',
    metric: 'gzip',
    scope: 'initial',
    view: 'modules',
    module: 'src/Widget.tsx',
  };
  assert.deepEqual(decodeLocation(encodeLocation(location)), location);
  assert.equal(decodeLocation('?target=x&route=//x&metric=no&scope=all&view=routes'), null);
});

test('resolves linked captures outside the initial selection, including same-build comparisons', async () => {
  const { linkedBuildIds } = await import('../dist/src/application/build-index.js');
  const index = [
    { id: 'snapshot-0', name: 'first', capture: { id: 'a' } },
    { id: 'snapshot-1', name: 'second', capture: { id: 'b' } },
    { id: 'snapshot-2', name: 'third', capture: { id: 'c' } },
  ];
  assert.deepEqual(linkedBuildIds(index, 'b', 'c'), ['snapshot-2', 'snapshot-1']);
  assert.deepEqual(linkedBuildIds(index, 'b', 'b'), ['snapshot-1']);
  assert.deepEqual(linkedBuildIds(index, 'snapshot-1'), ['snapshot-1']);
  assert.equal(linkedBuildIds(index, 'b', 'missing'), null);
});
