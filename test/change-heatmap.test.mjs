import test from 'node:test';
import assert from 'node:assert/strict';
import { changeHeatmap } from '../dist/src/domain/change-heatmap.js';

test('heatmap separates changes, uncertain matches and unavailable sizes', () => {
  const chunk = { file: 'a.js' };
  const cells = changeHeatmap([
    { index: 0, target: chunk, change: 'matched', delta: 20 },
    { index: 1, baseline: chunk, change: 'removed', left: 40 },
    { index: 2, target: chunk, change: 'uncertain', right: 100 },
    { index: 3, target: chunk, change: 'matched', delta: -10 },
  ]);
  assert.deepEqual(
    cells.map((cell) => cell.kind),
    ['removed', 'increase', 'decrease', 'unavailable'],
  );
  assert.equal(cells[0].intensity, 1);
  assert.equal(cells[3].bytes, null);
});
