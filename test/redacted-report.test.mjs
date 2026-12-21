import test from 'node:test';
import assert from 'node:assert/strict';
import { pullRequestReport, redactedReport } from '../dist/src/application/redacted-report.js';
import { evaluateBudgets } from '../dist/src/domain/budget.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

const build = (size) =>
  normalize({
    name: '/Users/private/project',
    routes: [
      {
        path: '/private/customer',
        chunks: [
          {
            file: 'static/chunks/private.js',
            phase: 'initial',
            bytes: size,
            modules: [{ path: '/Users/private/secret/Widget.tsx', lazy: true, bytes: 42 }],
          },
        ],
      },
    ],
  });

test('summary excludes source names, capture metadata and route paths by default', () => {
  const current = build(2000);
  const reference = build(1000);
  const budgets = evaluateBudgets(
    [
      {
        route: '/private/customer',
        metric: 'raw',
        scope: 'initial',
        maxBytes: 1500,
      },
    ],
    current,
    reference,
  );
  const report = redactedReport(current, reference, { metric: 'raw', scope: 'initial', budgets });
  assert.match(report, /B001/);
  assert.match(report, /exceeded/);
  assert.match(report, /Route changes/);
  assert.doesNotMatch(report, /private|customer|Widget|Users|secret/);
  const disclosed = redactedReport(current, reference, {
    metric: 'raw',
    scope: 'initial',
    includeRoutes: true,
  });
  assert.match(disclosed, /\/private\/customer/);
  assert.doesNotMatch(disclosed, /Widget|Users|secret/);
});

test('explicit route disclosure strips query strings and Markdown controls', () => {
  const current = normalize({
    name: 'test',
    routes: [
      {
        path: '/a|b\n#secret',
        chunks: [],
      },
    ],
  });
  const report = redactedReport(current, current, {
    metric: 'raw',
    scope: 'initial',
    includeRoutes: true,
  });
  assert.doesNotMatch(report, /secret|a\|b/);
});

test('PR reports identify budget failures and provide a stable comment marker', () => {
  const current = build(2000);
  const budgets = evaluateBudgets(
    [{ route: '/private/customer', metric: 'raw', scope: 'initial', maxBytes: 1500 }],
    current,
  );
  const summary = redactedReport(current, null, { metric: 'raw', scope: 'initial', budgets });
  const pr = pullRequestReport(summary, budgets);
  assert.match(pr, /Budget exceeded/);
  assert.match(pr, /<details>/);
  assert.match(pr, /next-bundle-explorer:report/);
  assert.doesNotMatch(pr, /private|customer|Widget/);
  assert.match(pullRequestReport(summary), /No budget configured/);
});

test('empty lead summaries explain evidence gaps and next actions', () => {
  const report = redactedReport(normalize({ routes: [{ path: '/', chunks: [] }] }), null, {
    metric: 'raw',
    scope: 'initial',
  });
  assert.match(report, /does not establish that loading is optimal/);
  assert.match(report, /cold navigation/);
});

test('budget IDs follow sorted budget paths across report order and unrelated routes', () => {
  const current = build(100);
  const rules = ['/z', '/a', '/z'].map((route) => ({
    route,
    metric: 'raw',
    scope: 'all',
    maxBytes: 100,
  }));
  const first = evaluateBudgets(rules, current);
  const second = evaluateBudgets(rules.toReversed(), current);
  assert.deepEqual(
    first.results.map((r) => r.routeId),
    ['B002', 'B001', 'B002'],
  );
  assert.deepEqual(
    second.results.map((r) => r.routeId),
    ['B002', 'B001', 'B002'],
  );
  const report = redactedReport(current, null, { metric: 'raw', scope: 'all', budgets: first });
  assert.match(report, /B002/);
});
