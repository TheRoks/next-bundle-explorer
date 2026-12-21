import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';
import { regressionInvestigation } from '../dist/src/domain/shared-regressions.js';
import { redactedReport } from '../dist/src/application/redacted-report.js';

const make = (size, version = '16.5.0', paths = ['/', '/private']) =>
  normalize({
    nextVersion: version,
    routes: paths.map((path) => ({
      path,
      chunks: [
        { file: 'static/chunks/private-shared.js', phase: 'initial', sizes: { gzip: size } },
        {
          file: 'static/chunks/' + (path === '/' ? 'home' : 'other') + '.js',
          phase: 'initial',
          sizes: { gzip: 10 },
        },
      ],
    })),
  });

test('shared increases are counted once and linked to the largest comparable page', () => {
  const before = make(100);
  const after = make(132);
  const result = regressionInvestigation(before, after, 'gzip', 'initial');
  assert.equal(result.largestRoute.delta, 32);
  assert.equal(result.shared.length, 1);
  assert.deepEqual(result.shared[0].routes, ['/', '/private']);
  assert.equal(result.shared[0].delta, 32);
  assert.equal(result.routeContributors.length, 1);
  const report = redactedReport(after, before, { metric: 'gzip', scope: 'initial' });
  assert.match(report, /Shared matched output/);
  assert.doesNotMatch(report, /private-shared|\/private/);
});

test('incompatible and missing measurements do not produce shared leads', () => {
  assert.equal(
    regressionInvestigation(make(10), make(20, '16.6.0'), 'gzip', 'initial').shared.length,
    0,
  );
  assert.equal(regressionInvestigation(make(null), make(20), 'gzip', 'initial').largestRoute, null);
});
