import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';
import { phaseCoverage } from '../dist/src/domain/phase-coverage.js';
import { routeTotals } from '../dist/src/domain/totals.js';
import { redactedReport } from '../dist/src/application/redacted-report.js';

const build = (unknownGroupCoverage = false) =>
  normalize({
    routes: [
      {
        path: '/private',
        unknownGroupCoverage,
        chunks: [
          { file: 'a.js', phase: 'bootstrap', gzipBytes: 0 },
          { file: 'b.js', phase: 'render', gzipBytes: 20 },
          { file: 'c.js', phase: 'async' },
          { file: 'd.js', phase: 'unknown', gzipBytes: 30 },
          { file: 'e.js', phase: 'unknown', observed: true, gzipBytes: 10 },
        ],
      },
    ],
  });

test('coverage partitions listed scripts and distinguishes missing from measured zero', () => {
  const route = build().routes[0];
  const coverage = phaseCoverage(route, 'gzip');
  assert.equal(coverage.totalChunks, 5);
  assert.deepEqual(
    coverage.buckets.map(({ phase, count, knownBytes, missingSizes }) => [
      phase,
      count,
      knownBytes,
      missingSizes,
    ]),
    [
      ['initial', 2, 10, 0],
      ['render', 1, 20, 0],
      ['async', 1, null, 1],
      ['unknown', 1, 30, 0],
    ],
  );
  assert.equal(coverage.partial, true);
  assert.equal(routeTotals(route, 'gzip', 'initial').exact, false);
  assert.equal(phaseCoverage(build(true).routes[0], 'gzip').incompleteGroups, true);
});

test('reports coverage without disclosing routes by default', () => {
  const report = redactedReport(build(), build(), { metric: 'gzip', scope: 'initial' });
  assert.match(report, /unknown 1 \(30 B/);
  assert.match(report, /async 1 \(unavailable/);
  assert.doesNotMatch(report, /private/);
});
