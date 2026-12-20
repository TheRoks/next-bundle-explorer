import test from 'node:test';
import assert from 'node:assert/strict';
import { localTraceUrl, captureNetwork } from '../dist/src/infrastructure/node/trace.js';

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
