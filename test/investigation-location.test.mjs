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
