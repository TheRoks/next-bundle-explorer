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

test('durable captures survive separate invocations and pinned references stay stable', async (t) => {
  const { mkdtemp, rm, readFile } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { randomUUID } = await import('node:crypto');
  const { fileHistory } = await import('../dist/src/infrastructure/node/history.js');
  const { captureBuild, loadHistory, pinReference } =
    await import('../dist/src/application/history.js');
  const { normalize } = await import('../dist/src/infrastructure/formats/explorer.js');
  const project = await mkdtemp(join(tmpdir(), 'explorer-history-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const history = fileHistory(project);
  const ids = [];
  for (let index = 0; index < 3; index++) {
    const id = randomUUID();
    ids.push(id);
    const metadata = {
      id,
      app: 'app',
      createdAt: new Date(1700000000000 + index * 1000).toISOString(),
      nextVersion: '16.5.3',
      branch: 'main',
      commit: 'abc',
      dirty: false,
      analyzerOptions: ['--output'],
      configurationFingerprint: 'a'.repeat(64),
    };
    await captureBuild(
      {
        metadata: async () => metadata,
        capture: async () => normalize({ name: id, routes: [{ path: '/', chunks: [] }] }),
      },
      history,
    );
    if (index === 0) await pinReference(history);
  }
  const restarted = fileHistory(project);
  assert.equal(await restarted.reference(), ids[0]);
  assert.deepEqual(
    (await restarted.list()).map((x) => x.id),
    ids.toReversed(),
  );
  assert.deepEqual(
    (await loadHistory(restarted)).map((x) => x.capture.id),
    ids,
  );
  assert.equal(await readFile(join(project, '.bundle-explorer/.gitignore'), 'utf8'), '*\n');
  await assert.rejects(restarted.load('../escape'), /Invalid capture ID/);
  await restarted.setReference(null);
  assert.deepEqual(
    (await loadHistory(restarted)).map((x) => x.capture.id),
    ids.slice(1),
  );
});

test('validates options per command and emits valid JSON for empty history', async (t) => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const run = promisify(execFile);
  const project = await mkdtemp(join(tmpdir(), 'explorer-options-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const cli = 'dist/bin/next-bundle-explorer.js';
  const result = await run(process.execPath, [cli, 'history', '--project', project, '--json']);
  assert.deepEqual(JSON.parse(result.stdout), { reference: null, captures: [] });
  await assert.rejects(run(process.execPath, [cli, 'history', '--capture-only']), /not supported/);
  const help = await run(process.execPath, [cli, 'history', '--help']);
  assert.match(help.stdout, /history.*Options: --project, --json/s);
});

test('doctor reports actionable failures as JSON without modifying the project', async (t) => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { mkdtemp, readdir, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const project = await mkdtemp(join(tmpdir(), 'explorer-doctor-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const run = promisify(execFile);
  const command = 'dist/bin/next-bundle-explorer.js';
  await assert.rejects(
    run(process.execPath, [command, 'doctor', '--project', project, '--json']),
    (error) => {
      const { checks } = JSON.parse(error.stdout);
      return (
        error.code === 1 &&
        checks.some((check) => check.stage === 'next' && check.status === 'error' && check.recovery)
      );
    },
  );
  assert.deepEqual(await readdir(project), []);
});

test('unknown flags suggest command options without positional advice', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const run = promisify(execFile);
  await assert.rejects(
    run(process.execPath, ['dist/bin/next-bundle-explorer.js', 'analyze', '--capture-onyl']),
    (error) => {
      assert.match(error.stderr, /Did you mean --capture-only/);
      assert.match(error.stderr, /analyze --help/);
      assert.doesNotMatch(error.stderr, /positional argument/);
      return true;
    },
  );
});

test('doctor checks optional tracing only when requested', async () => {
  const { diagnose } = await import('../dist/src/infrastructure/node/doctor.js');
  const checks = await diagnose(process.cwd(), '.next');
  assert.equal(checks.find((check) => check.stage === 'playwright').status, 'info');
  assert.match(checks.find((check) => check.stage === 'playwright').detail, /--tracing/);
  assert.equal(checks.find((check) => check.stage === 'analyzer').status, 'info');
  const requested = await diagnose(process.cwd(), '.next', true);
  assert.notEqual(requested.find((check) => check.stage === 'playwright').status, 'info');
});

test('serves a small build index and individual graphs on demand', async (t) => {
  const builds = [
    { name: 'Before', routes: [{ path: '/', chunks: [] }] },
    { name: 'After', routes: [{ path: '/', chunks: [] }] },
  ];
  const { server, url } = await startServer(builds, 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const index = await (await fetch(url + 'api/build-index')).json();
  assert.deepEqual(index, [
    { id: 'snapshot-0', name: 'Before' },
    { id: 'snapshot-1', name: 'After' },
  ]);
  assert.deepEqual(await (await fetch(url + 'api/builds/snapshot-1')).json(), builds[1]);
  assert.equal((await fetch(url + 'api/builds/snapshot-2')).status, 404);
  assert.equal((await fetch(url + 'api/builds/snapshot-01')).status, 404);
});

test('validates local history chart requests', async (t) => {
  const builds = [{ name: 'Example', routes: [{ path: '/', chunks: [] }] }];
  const { server, url } = await startServer(builds, 0, {
    loadTrend: async (route, metric, scope) => ({ route, metric, scope, points: [] }),
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  assert.equal((await fetch(url + 'api/trend?route=/&metric=raw&scope=initial')).status, 200);
  assert.equal((await fetch(url + 'api/trend?route=/&metric=invalid&scope=initial')).status, 400);
  const settings = await (await fetch(url + 'api/preferences')).json();
  assert.equal(settings.trendsAvailable, true);
});

test('doctor validates analyzer output only when explicitly requested', async (t) => {
  const { diagnose } = await import('../dist/src/infrastructure/node/doctor.js');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const project = await mkdtemp(join(tmpdir(), 'explorer-analyzer-doctor-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const checks = await diagnose(project, '.next', false, true);
  assert.equal(checks.find((check) => check.stage === 'analyzer').status, 'error');
  assert.match(checks.find((check) => check.stage === 'analyzer').recovery, /doctor --analyzer/);
});

test('serves the dashboard for local investigation query links', async (t) => {
  const { server, url } = await startServer(
    [{ name: 'Test', routes: [{ path: '/', chunks: [] }] }],
    0,
  );
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const response = await fetch(url + '?target=capture&route=%2F&view=routes');
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Next.js Bundle Explorer/);
});
