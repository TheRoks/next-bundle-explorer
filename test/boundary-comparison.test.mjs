import test from 'node:test';
import assert from 'node:assert/strict';
import { compareBoundaries } from '../dist/src/domain/boundary-comparison.js';

test('compares paths and importer changes without treating missing coverage as empty', () => {
  const before = [
    { path: 'a', importers: ['old'] },
    { path: 'b', importers: [] },
  ];
  const after = [
    { path: 'a', importers: ['new'] },
    { path: 'c', importers: [] },
  ];
  const changes = compareBoundaries(before, after);
  assert.deepEqual(
    changes.map((item) => item.status),
    ['changed', 'removed', 'added'],
  );
  assert.deepEqual(changes[0].addedImporters, ['new']);
  assert.deepEqual(changes[0].removedImporters, ['old']);
  assert.equal(compareBoundaries(undefined, after), null);
  assert.deepEqual(compareBoundaries([], []), []);
});
