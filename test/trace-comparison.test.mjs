import test from 'node:test';
import assert from 'node:assert/strict';
import { compareTraces } from '../dist/src/domain/trace-comparison.js';
import { decodeTraceScenarios } from '../dist/src/domain/trace-scenario.js';
import { scenarioFingerprint } from '../dist/src/infrastructure/node/trace-scenario.js';
import { decodeAttachedTrace } from '../dist/src/infrastructure/formats/trace.js';
import { decodeProjectConfig } from '../dist/src/infrastructure/node/config.js';

const scenario = {
  route: '/products/[id]',
  path: '/products/123',
  click: '#details',
  wait: 50,
  afterWait: 100,
};
const trace = {
  schemaVersion: 1,
  captureId: '00000000-0000-4000-8000-000000000001',
  route: scenario.route,
  observationMs: 50,
  blockedExternalRequests: 0,
  policy: 'same-origin-only; service-workers blocked',
  scenario: { name: 'product-details', fingerprint: scenarioFingerprint(scenario) },
  interaction: { action: 'click', observationMs: 100 },
  assets: ['static/chunks/app.js'],
  prefetchAssets: [],
  interactionAssets: ['static/chunks/old.js'],
  scriptBodyBytes: { initial: 100, prefetch: 0, interaction: 30 },
};

test('scenarios validate local paths, bounded waits and stable fingerprints', () => {
  assert.deepEqual(
    decodeProjectConfig({ scenarios: { details: scenario } }).scenarios.details,
    scenario,
  );
  assert.equal(scenarioFingerprint(scenario), scenarioFingerprint({ ...scenario }));
  assert.notEqual(
    scenarioFingerprint(scenario),
    scenarioFingerprint({ ...scenario, click: '#other' }),
  );
  for (const invalid of [
    { ...scenario, path: '//example.com' },
    { ...scenario, path: '/a?token=secret' },
    { ...scenario, wait: 30001 },
    { ...scenario, click: '' },
    { route: '/', path: '/', afterWait: 2 },
    { ...scenario, unknown: true },
  ])
    assert.throws(() => decodeTraceScenarios({ details: invalid }));
  assert.throws(() => decodeTraceScenarios({ '../name': scenario }));
});

test('compare browser phases without conflating estimates or missing bytes', () => {
  const next = {
    ...trace,
    captureId: '00000000-0000-4000-8000-000000000002',
    assets: ['static/chunks/app.js', 'static/chunks/new.js'],
    interactionAssets: ['static/chunks/lazy.js'],
    scriptBodyBytes: { initial: 120, prefetch: null, interaction: 35 },
  };
  const result = compareTraces(trace, next);
  assert.equal(result.comparable, true);
  assert.equal(result.phases[0].deltaBytes, 20);
  assert.deepEqual(result.phases[0].added, ['static/chunks/new.js']);
  assert.equal(result.phases[1].deltaBytes, null);
  assert.deepEqual(result.phases[2].removed, ['static/chunks/old.js']);
  assert.equal(result.phases[2].deltaBytes, 5);
  assert.equal(compareTraces(trace, { ...next, scenario: undefined }).comparable, false);
  assert.deepEqual(compareTraces(trace, { ...next, observationMs: 51 }).phases, []);
  assert.equal(compareTraces(trace, { ...next, blockedExternalRequests: 1 }).warnings.length, 1);
});

test('attachment decoding preserves sanitized observations and rejects invalid sizes or scenarios', () => {
  assert.deepEqual(decodeAttachedTrace(trace), trace);
  assert.throws(() =>
    decodeAttachedTrace({
      ...trace,
      scriptBodyBytes: { initial: -1, prefetch: 0, interaction: 0 },
    }),
  );
  assert.throws(() =>
    decodeAttachedTrace({ ...trace, scenario: { name: 'secret/path', fingerprint: 'bad' } }),
  );
});
