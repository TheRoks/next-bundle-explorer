import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLane, loadLanes } from '../dist/src/domain/load-lanes.js';

test('load lanes retain observed, prefetch and interaction distinctions', () => {
  const chunk = { file: 'a.js', phase: 'async', sizes: { raw: 100 } };
  assert.equal(loadLane({ ...chunk, observed: true, prefetched: true }), 'observed');
  assert.equal(loadLane({ ...chunk, prefetched: true }), 'prefetch');
  assert.equal(loadLane({ ...chunk, interactionLoaded: true }), 'interaction');
  const lanes = loadLanes(
    [
      { index: 4, chunk },
      { index: 5, chunk: { ...chunk, phase: 'initial' } },
    ],
    'raw',
  );
  assert.deepEqual(
    lanes.map((lane) => lane.lane),
    ['initial', 'async'],
  );
  assert.equal(lanes[1].items[0].index, 4);
});
