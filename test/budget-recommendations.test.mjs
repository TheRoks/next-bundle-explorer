import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendBudgets } from '../dist/src/domain/budget-recommendations.js';
import { parse } from '../dist/src/infrastructure/formats/parse.js';

function sample(size, index) {
  const build = parse(
    JSON.stringify({
      name: 'fixture',
      routes: [
        { path: '/', chunks: [{ file: 'static/chunks/a.js', phase: 'initial', bytes: size }] },
      ],
    }),
  );
  return {
    ...build,
    capture: {
      id: String(index),
      createdAt: '2026-01-01',
      app: 'fixture',
      nextVersion: '16.5.3',
      configurationFingerprint: 'a'.repeat(64),
    },
  };
}
test('suggests high-water limits only for sufficient comparable samples', () => {
  const builds = [sample(100, 1), sample(130, 2), sample(110, 3)];
  const result = recommendBudgets(builds, 'raw', 'initial', 10);
  assert.equal(result.recommendations[0].rule.maxBytes, 143);
  assert.equal(result.recommendations[0].samples, 3);
  assert.equal(recommendBudgets(builds.slice(1), 'raw', 'initial', 10).skipped.length, 1);
  assert.throws(() => recommendBudgets(builds, 'raw', 'initial', -1));
});
