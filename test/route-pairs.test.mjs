import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';
import { decodeRoutePairs, pairRoutes } from '../dist/src/domain/route-pairs.js';
import { routeRegressions } from '../dist/src/domain/route-regressions.js';
import { evaluateBudgets } from '../dist/src/domain/budget.js';
import { initializeBudgets } from '../dist/src/domain/budget-initialization.js';
import { redactedReport } from '../dist/src/application/redacted-report.js';
import { decodeProjectConfig } from '../dist/src/infrastructure/node/config.js';

const make = (paths, size) => ({
  ...normalize({
    nextVersion: '16.5.3',
    routes: paths.map((path) => ({
      path,
      chunks: [{ file: 'static/chunks/a.js', phase: 'initial', bytes: size }],
    })),
  }),
  capture: { app: 'web', nextVersion: '16.5.3', configurationFingerprint: 'a'.repeat(64) },
});
const pairs = [{ reference: '/[[...path]]', current: '/[site]/[locale]/[[...path]]' }];
const before = make([pairs[0].reference, '/same'], 100);
const after = make([pairs[0].current, '/same'], 120);

test('explicit pairs match renamed routes and preserve exact matches', () => {
  assert.deepEqual(decodeProjectConfig({ routePairs: pairs }).routePairs, pairs);
  const routes = routeRegressions(before, after, 'raw', 'initial', pairs).routes;
  assert.equal(routes.length, 2);
  const renamed = routes.find((route) => route.explicit);
  assert.equal(renamed.referencePath, pairs[0].reference);
  assert.equal(renamed.path, pairs[0].current);
  assert.equal(renamed.delta, 20);
  assert.equal(pairRoutes(before, after).length, 3);
  const report = redactedReport(after, before, {
    metric: 'raw',
    scope: 'initial',
    routePairs: pairs,
  });
  assert.match(report, /paired with reference route/);
  assert.doesNotMatch(report, /\[\[\.\.\.path\]\]/);
});

test('growth budgets and generated limits use the mapped reference route', () => {
  const rule = { route: pairs[0].current, metric: 'raw', scope: 'initial', maxIncrease: 10 };
  const result = evaluateBudgets([rule], after, before, false, false, pairs).results[0];
  assert.equal(result.baselineRoute, pairs[0].reference);
  assert.equal(result.increase, 20);
  assert.equal(result.checks[0].status, 'exceeded');
  const draft = initializeBudgets(after, 'raw', 'initial', 0, undefined, before, 10, pairs);
  assert.equal(
    draft.configuration.rules.find((candidate) => candidate.route === pairs[0].current).maxIncrease,
    10,
  );
});

test('invalid or ambiguous mappings are rejected and missing endpoints stay unmatched', () => {
  for (const invalid of [
    null,
    {},
    [{ reference: 'x', current: '/' }],
    [pairs[0], pairs[0]],
    [pairs[0], { reference: '/other', current: pairs[0].current }],
    [pairs[0], { reference: pairs[0].reference, current: '/other' }],
  ])
    assert.throws(() => decodeRoutePairs(invalid));
  assert.equal(
    pairRoutes(make(['/same'], 1), make(['/same'], 2), [
      { reference: '/missing', current: '/same' },
    ]).length,
    2,
  );
});
