import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutTreemap, treemapColor } from '../dist/src/domain/treemap.js';

test('squarified tiles preserve area and stable package colors', () => {
  const groups = [50, 25, 15, 10, 0, null].map((bytes, index) => ({ key: String(index), bytes }));
  const tiles = layoutTreemap(groups, 100, 60);
  assert.equal(tiles.length, 4);
  for (const tile of tiles) {
    assert.ok(Math.abs(tile.width * tile.height - tile.group.bytes * 60) < 0.00001);
    assert.ok(
      tile.x >= 0 &&
        tile.y >= 0 &&
        tile.x + tile.width <= 100.00001 &&
        tile.y + tile.height <= 60.00001,
    );
  }
  assert.equal(treemapColor('react'), treemapColor('react'));
  assert.ok(treemapColor('react') < 6);
});
