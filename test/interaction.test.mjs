import test from 'node:test';
import assert from 'node:assert/strict';
import { networkAssets } from '../dist/src/infrastructure/formats/har.js';
import { decodeAttachedTrace } from '../dist/src/infrastructure/formats/trace.js';
import { applyEvidence, EMPTY_EVIDENCE } from '../dist/src/domain/evidence.js';
import { findSuspects } from '../dist/src/domain/suspects.js';
import { captureNetwork } from '../dist/src/infrastructure/node/trace.js';

const entry = (url, phase) => ({
  request: { url },
  response: { status: 200 },
  _bundleExplorerPhase: phase,
});

test('initial requests take precedence over later requests of the same chunk', () => {
  const trace = JSON.stringify({
    log: {
      entries: [
        entry('static/chunks/shared.js', undefined),
        entry('static/chunks/shared.js', 'interaction'),
        entry('static/chunks/lazy.js', 'interaction'),
        entry('static/chunks/prefetch.js', 'prefetch'),
      ],
    },
  });
  assert.deepEqual(networkAssets(trace), {
    initial: ['static/chunks/shared.js'],
    prefetch: ['static/chunks/prefetch.js'],
    interaction: ['static/chunks/lazy.js'],
  });
});

test('interaction evidence does not establish an observed eager import', () => {
  const chunk = {
    file: 'static/chunks/lazy.js',
    phase: 'async',
    observed: false,
    modules: [{ path: 'src/Lazy.tsx', lazy: true, rendered: false, size: 10 }],
  };
  const result = applyEvidence(
    { chunks: [chunk] },
    {
      ...EMPTY_EVIDENCE,
      interaction: ['static/chunks/lazy.js'],
    },
  ).chunks[0];
  assert.equal(result.interactionLoaded, true);
  assert.equal(result.observed, false);
  assert.deepEqual(findSuspects(result), []);
});

test('interaction options and persisted metadata are validated', async () => {
  await assert.rejects(
    captureNetwork(new URL('http://localhost'), 0, null, undefined, { click: '', waitMs: 0 }),
    /Interaction/,
  );
  const trace = {
    schemaVersion: 1,
    captureId: '00000000-0000-4000-8000-000000000001',
    route: '/',
    observationMs: 0,
    blockedExternalRequests: 0,
    policy: 'same-origin-only; service-workers blocked',
    assets: [],
    interaction: { action: 'click', observationMs: 100 },
    interactionAssets: ['static/chunks/lazy.js'],
  };
  assert.deepEqual(decodeAttachedTrace(trace), trace);
  assert.throws(() =>
    decodeAttachedTrace({ ...trace, interaction: { action: 'click', observationMs: -1 } }),
  );
  assert.throws(() => decodeAttachedTrace({ ...trace, interactionAssets: ['lazy.js?secret=1'] }));
});
