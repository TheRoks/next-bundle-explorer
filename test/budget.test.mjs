import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBudgets } from '../dist/src/domain/budget.js';
import { decodeBudgets } from '../dist/src/infrastructure/formats/budget.js';
import { parse } from '../dist/src/infrastructure/formats/parse.js';

const build = (bytes, phase = 'initial') =>
  parse(
    JSON.stringify({
      name: 'test',
      routes: [{ path: '/', chunks: [{ file: 'static/chunks/app.js', bytes, phase }] }],
    }),
  );
const rule = { route: '/', metric: 'raw', scope: 'all', maxBytes: 120, maxIncrease: 20 };

test('budget rules validate limits and reject empty or unknown settings', () => {
  assert.deepEqual(decodeBudgets({ schemaVersion: 1, rules: [rule] }), [rule]);
  for (const input of [
    {},
    { schemaVersion: 1, rules: [] },
    { schemaVersion: 1, rules: [{ ...rule, maxBytes: -1 }] },
    { schemaVersion: 1, rules: [{ ...rule, typo: true }] },
  ])
    assert.throws(() => decodeBudgets(input));
});

test('budget evaluation distinguishes pass, exceed and unavailable baselines', () => {
  assert.equal(evaluateBudgets([rule], build(120), build(100)).passed, true);
  assert.equal(evaluateBudgets([rule], build(121), build(100)).results[0].status, 'exceeded');
  assert.equal(evaluateBudgets([rule], build(120)).results[0].status, 'unavailable');
  assert.equal(evaluateBudgets([{ ...rule, route: '/missing' }], build(120)).passed, false);
  assert.equal(
    evaluateBudgets([{ ...rule, scope: 'initial' }], build(120, 'unknown'), build(100)).results[0]
      .status,
    'unavailable',
  );
});
