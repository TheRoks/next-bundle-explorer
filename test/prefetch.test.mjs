import test from 'node:test';
import assert from 'node:assert/strict';
import { flightScripts, isPrefetchRequest } from '../dist/src/domain/prefetch.js';
import { networkAssets, observedAssets } from '../dist/src/infrastructure/formats/har.js';
import { decodeAttachedTrace } from '../dist/src/infrastructure/formats/trace.js';
import { applyEvidence, EMPTY_EVIDENCE } from '../dist/src/domain/evidence.js';

test('recognizes explicit browser and Next prefetch signals without treating navigation as prefetch', () => {
  for (const headers of [
    { 'Next-Router-Prefetch': '1' },
    { 'next-router-segment-prefetch': '/__PAGE__' },
    { 'Sec-Purpose': 'prefetch;prerender' },
    { Purpose: 'prefetch' },
  ])
    assert.equal(isPrefetchRequest(headers), true);
  assert.equal(isPrefetchRequest({ rsc: '1', 'next-router-prefetch': '0' }), false);
  assert.equal(isPrefetchRequest({ 'next-router-state-tree': 'tree' }), false);
});

const script = (name, initiator) => ({
  request: { url: 'http://localhost/_next/static/chunks/' + name + '.js?secret=1' },
  response: { status: 200 },
  _initiator: { type: initiator },
});

test('Flight references separate associated chunks without overriding parser evidence', () => {
  const flight = '["static/chunks/prefetch.js","static/chunks/shared.js"]';
  assert.deepEqual(flightScripts(flight), ['static/chunks/prefetch.js', 'static/chunks/shared.js']);
  const har = JSON.stringify({
    log: {
      entries: [
        script('shared', 'parser'),
        script('prefetch', 'script'),
        script('app', 'parser'),
        {
          request: {
            url: 'http://localhost/other',
            headers: [{ name: 'next-router-prefetch', value: '1' }],
          },
          response: { status: 200, content: { text: flight } },
        },
      ],
    },
  });
  assert.deepEqual(networkAssets(har), {
    initial: ['static/chunks/shared.js', 'static/chunks/app.js'],
    prefetch: ['static/chunks/prefetch.js'],
    interaction: [],
  });
  assert.deepEqual(observedAssets(har), ['static/chunks/shared.js', 'static/chunks/app.js']);
});

test('prefetch annotation never creates an observed initial request', () => {
  const route = { chunks: [{ file: 'static/chunks/lazy.js', observed: false, modules: [] }] };
  const result = applyEvidence(route, { ...EMPTY_EVIDENCE, prefetch: ['static/chunks/lazy.js'] });
  assert.equal(result.chunks[0].prefetched, true);
  assert.equal(result.chunks[0].observed, false);
  assert.equal(route.chunks[0].prefetched, undefined);
});

test('attached traces validate optional prefetch paths', () => {
  const trace = {
    schemaVersion: 1,
    captureId: '00000000-0000-4000-8000-000000000001',
    route: '/',
    observationMs: 2000,
    blockedExternalRequests: 0,
    policy: 'same-origin-only; service-workers blocked',
    assets: [],
    prefetchAssets: ['/_next/static/chunks/prefetch.js'],
  };
  assert.deepEqual(decodeAttachedTrace(trace).prefetchAssets, ['static/chunks/prefetch.js']);
  assert.throws(() => decodeAttachedTrace({ ...trace, prefetchAssets: ['/x.js?token=secret'] }));
});
