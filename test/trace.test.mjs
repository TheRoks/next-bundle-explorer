import test from 'node:test';
import assert from 'node:assert/strict';
import { localTraceUrl, captureNetwork } from '../dist/src/infrastructure/node/trace.js';
import { matchesTraceRoute } from '../dist/src/domain/trace.js';
import { decodeAttachedTrace } from '../dist/src/infrastructure/formats/trace.js';
import {
  loadAttachedTraces,
  saveAttachedTrace,
} from '../dist/src/infrastructure/node/trace-store.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('trace accepts only credential-free loopback HTTP URLs', async () => {
  for (const url of ['http://localhost:3000/a', 'https://127.0.0.1/', 'http://[::1]:3000/'])
    assert.equal(localTraceUrl(url).href, new URL(url).href);
  for (const url of [
    'file:///tmp/a',
    'https://example.com/',
    'http://localhost.evil.test/',
    'http://user@localhost/',
  ])
    assert.throws(() => localTraceUrl(url), /loopback/);
  await assert.rejects(captureNetwork(new URL('http://localhost'), -1, null), /wait/);
});

test('trace attachments validate scope and retain sanitized provenance', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'explorer-trace-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const trace = {
    schemaVersion: 1,
    captureId: '00000000-0000-4000-8000-000000000001',
    route: '/products/[id]',
    observationMs: 2000,
    blockedExternalRequests: 2,
    policy: 'same-origin-only; service-workers blocked',
    assets: ['/_next/static/chunks/app.js'],
  };
  assert.equal(matchesTraceRoute(trace.route, '/products/123'), true);
  assert.equal(matchesTraceRoute(trace.route, '/other/123'), false);
  assert.equal(matchesTraceRoute('/docs/[...slug]', '/docs/a/b'), true);
  assert.equal(matchesTraceRoute('/docs/[...slug]', '/docs'), false);
  assert.equal(matchesTraceRoute('/docs/[[...slug]]', '/docs'), true);
  assert.throws(() => decodeAttachedTrace({ ...trace, assets: ['/app.js?token=secret'] }));
  await saveAttachedTrace(project, trace);
  assert.deepEqual(await loadAttachedTraces(project, [trace.captureId]), [
    { ...trace, assets: ['static/chunks/app.js'] },
  ]);
  assert.deepEqual(await loadAttachedTraces(project, ['00000000-0000-4000-8000-000000000002']), []);
});

test('timed trace attachments validate bounded, sanitized request evidence', () => {
  const trace = {
    schemaVersion: 1,
    captureId: '00000000-0000-4000-8000-000000000001',
    route: '/',
    observationMs: 100,
    blockedExternalRequests: 0,
    policy: 'same-origin-only; service-workers blocked',
    assets: ['static/chunks/a.js'],
    requests: [
      {
        asset: '/_next/static/chunks/a.js',
        phase: 'initial',
        startMs: 4,
        durationMs: null,
        bodyBytes: null,
        initiator: 'parser',
      },
    ],
  };
  assert.equal(decodeAttachedTrace(trace).requests[0].asset, 'static/chunks/a.js');
  assert.throws(() =>
    decodeAttachedTrace({
      ...trace,
      requests: [{ ...trace.requests[0], asset: 'a.js?token=secret' }],
    }),
  );
  assert.throws(() =>
    decodeAttachedTrace({ ...trace, requests: [{ ...trace.requests[0], startMs: -1 }] }),
  );
});
