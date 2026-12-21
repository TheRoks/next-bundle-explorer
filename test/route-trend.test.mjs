import test from 'node:test';
import assert from 'node:assert/strict';
import { routeTrend } from '../dist/src/domain/route-trend.js';
import { trendHtml } from '../dist/src/infrastructure/node/trend-report.js';

function build(id, total, fingerprint = 'same') {
  return {
    name: id,
    format: 'test',
    nextVersion: '16.5.0',
    capture: {
      id,
      app: 'web',
      createdAt: id,
      commit: id,
      nextVersion: '16.5.0',
      configurationFingerprint: fingerprint,
    },
    routes:
      total === undefined ? [] : [{ path: '/', chunks: [], total, unknownGroupCoverage: false }],
  };
}

test('trends preserve zero, gaps and provenance differences', () => {
  const trend = routeTrend(
    [build('a', 0), build('b'), build('c', 5, 'other'), build('d', 10)],
    '/',
    'raw',
    'initial',
  );
  assert.deepEqual(
    trend.points.map((point) => point.bytes),
    [0, null, null, 10],
  );
  assert.match(trend.points[2].excluded, /provenance/);
  const html = trendHtml({ ...trend, route: '<script>' });
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /<table>/);
});
