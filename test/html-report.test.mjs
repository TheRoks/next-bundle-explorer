import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlReport } from '../dist/src/application/html-report.js';

test('offline report redacts route names and escapes opt-in disclosures', () => {
  const build = {
    name: 'private',
    format: 'test',
    routes: [
      { path: '/secret/<script>?token=abc', chunks: [], total: null, unknownGroupCoverage: false },
    ],
  };
  const options = { metric: 'gzip', scope: 'initial' };
  const redacted = htmlReport(build, null, options);
  assert.doesNotMatch(redacted, /secret|token|<script>/);
  const disclosed = htmlReport(build, build, { ...options, includeRoutes: true });
  assert.doesNotMatch(disclosed, /<script>|token=abc/);
  assert.match(disclosed, /&lt;script&gt;/);
  assert.match(disclosed, /<details>/);
});
