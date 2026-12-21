import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBudgets } from '../dist/src/domain/budget.js';
import { decodeBudgets } from '../dist/src/infrastructure/formats/budget.js';
import { parse } from '../dist/src/infrastructure/formats/parse.js';

const build = (bytes, phase = 'initial') => ({
  ...parse(
    JSON.stringify({
      name: 'test',
      routes: [{ path: '/', chunks: [{ file: 'static/chunks/app.js', bytes, phase }] }],
    }),
  ),
  capture: { app: 'app', nextVersion: '16.5.3', configurationFingerprint: 'a'.repeat(64) },
});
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

test('absolute and increase checks retain independent results and failure takes precedence', async () => {
  const { budgetExitCode } = await import('../dist/src/domain/budget.js');
  const report = evaluateBudgets([{ ...rule, maxBytes: 1000 }], build(2000));
  assert.deepEqual(
    report.results[0].checks.map(({ kind, status, actual, limit }) => ({
      kind,
      status,
      actual,
      limit,
    })),
    [
      { kind: 'absolute', status: 'exceeded', actual: 2000, limit: 1000 },
      { kind: 'increase', status: 'unavailable', actual: null, limit: 20 },
    ],
  );
  assert.equal(report.results[0].targetMeasurement.basis, 'all');
  assert.equal(report.results[0].status, 'exceeded');
  assert.equal(budgetExitCode(report), 1);
  assert.equal(budgetExitCode(evaluateBudgets([rule], build(120))), 2);
  assert.equal(budgetExitCode(evaluateBudgets([rule], build(120), build(100))), 0);
  assert.equal(
    budgetExitCode(evaluateBudgets([rule, { ...rule, route: '/missing' }], build(121), build(100))),
    1,
  );
});

test('regression budgets require compatible provenance unless explicitly overridden', async () => {
  const { baselineCompatibility } = await import('../dist/src/domain/baseline-compatibility.js');
  const capture = { app: 'app', nextVersion: '16.5.3', configurationFingerprint: 'a'.repeat(64) };
  const target = { ...build(120), format: 'graph', capture };
  const baseline = { ...build(100), format: 'graph', capture: { ...capture } };
  assert.equal(baselineCompatibility(target, baseline).compatible, true);
  assert.equal(evaluateBudgets([rule], target, baseline).passed, true);
  const changed = { ...baseline, capture: { ...capture, app: 'other' } };
  assert.equal(evaluateBudgets([rule], target, changed).results[0].checks[1].status, 'unavailable');
  assert.equal(evaluateBudgets([rule], target, changed, true).passed, true);
  assert.equal(
    evaluateBudgets([{ ...rule, maxBytes: 100 }], target, changed).results[0].status,
    'exceeded',
  );
});

test('selective provenance allows dependency changes and supports strict comparison', async () => {
  const { baselineCompatibility } = await import('../dist/src/domain/baseline-compatibility.js');
  const provenance = { version: 1, analyzer: 'a', configuration: 'b', dependencies: 'c' };
  const capture = { app: 'app', nextVersion: '16.5.3', configurationFingerprint: 'x', provenance };
  const target = { ...build(120), format: 'graph', capture };
  const changed = {
    ...target,
    capture: { ...capture, provenance: { ...provenance, dependencies: 'd' } },
  };
  const result = baselineCompatibility(target, changed);
  assert.equal(result.compatible, true);
  assert.match(result.warnings[0], /Dependency/);
  assert.equal(baselineCompatibility(target, changed, true).compatible, false);
  assert.equal(
    evaluateBudgets([rule], target, changed, false, true).results[0].checks[1].status,
    'unavailable',
  );
  for (const change of [{ analyzer: 'z' }, { configuration: 'z' }]) {
    const other = { ...target, capture: { ...capture, provenance: { ...provenance, ...change } } };
    assert.equal(baselineCompatibility(target, other, true).compatible, false);
  }
  assert.equal(
    baselineCompatibility(target, { ...target, capture: { ...capture, nextVersion: '16.6.0' } })
      .compatible,
    false,
  );
  assert.equal(
    baselineCompatibility(target, {
      ...target,
      capture: { ...capture, provenance: undefined, configurationFingerprint: 'different' },
    }).compatible,
    false,
  );
});
