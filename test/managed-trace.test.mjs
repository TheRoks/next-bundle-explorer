import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withLocalServer, runManagedTrace } from '../dist/src/infrastructure/node/managed-trace.js';

test('managed server runs an action and closes after success or failure', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'explorer-server-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cli = join(root, 'server.cjs');
  await writeFile(
    cli,
    "const http=require('node:http');const port=Number(process.argv[process.argv.indexOf('--port')+1]);http.createServer((q,s)=>s.end('ready')).listen(port,'127.0.0.1')",
  );
  let url;
  await withLocalServer(cli, root, '/', async (address) => {
    url = address;
    assert.equal(await (await fetch(address)).text(), 'ready');
  });
  await assert.rejects(fetch(url));
  await assert.rejects(
    withLocalServer(cli, root, '/', async () => {
      throw new Error('action failed');
    }),
    /action failed/,
  );
  await assert.rejects(withLocalServer(cli, root, '/', async () => {}, AbortSignal.abort()));
});

test('rejects mismatched scenario routes before starting a server', async () => {
  await assert.rejects(
    runManagedTrace('.', '.next', 'id', 'test', { route: '/a', path: '/b' }),
    /does not match/,
  );
});
