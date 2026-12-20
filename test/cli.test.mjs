import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { selectSnapshots } from '../dist/src/application/snapshots.js';
import { startServer } from '../dist/src/infrastructure/node/server.js';

test('selects latest two in baseline/target order and validates explicit names', () => {
  const history = [{ name: 'new' }, { name: 'old' }, { name: 'older' }];
  assert.deepEqual(
    selectSnapshots(history, []).map((s) => s.name),
    ['old', 'new'],
  );
  assert.deepEqual(
    selectSnapshots(history, ['older', 'new']).map((s) => s.name),
    ['older', 'new'],
  );
  assert.throws(() => selectSnapshots(history, ['missing']), /not found/);
  assert.throws(() => selectSnapshots(history, ['new', 'new']), /distinct/);
});

test('serves snapshots and packaged assets only on the exact loopback origin', async (t) => {
  const builds = [{ name: 'fixture', routes: [] }];
  const { server, url } = await startServer(builds, 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  assert.equal(server.address().address, '127.0.0.1');
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Bundle Explorer/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-security-policy'), /connect-src 'self'/);
  assert.deepEqual(await (await fetch(url + 'api/builds')).json(), builds);
  assert.equal((await fetch(url + 'app.js')).status, 200);
  assert.equal((await fetch(url + 'package.json')).status, 404);
  assert.equal((await fetch(url + 'api/builds', { method: 'POST' })).status, 405);
  const status = await new Promise((resolve, reject) => {
    const req = request(url + 'api/builds', { headers: { Host: 'untrusted.example' } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject).end();
  });
  assert.equal(status, 403);
});
