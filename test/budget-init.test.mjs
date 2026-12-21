import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { initializeBudgets } from '../dist/src/domain/budget-initialization.js';
import { parse } from '../dist/src/infrastructure/formats/parse.js';
import { fileHistory } from '../dist/src/infrastructure/node/history.js';

const build = parse(
  JSON.stringify({
    name: 'fixture',
    routes: [
      { path: '/', chunks: [{ file: 'static/chunks/a.js', bytes: 101, phase: 'initial' }] },
      { path: '/unknown', chunks: [{ file: 'static/chunks/b.js', phase: 'initial' }] },
      { path: '/api/data', chunks: [] },
    ],
  }),
);

test('initializes only complete page measurements with rounded headroom', () => {
  const draft = initializeBudgets(build, 'raw', 'initial', 10);
  assert.deepEqual(draft.configuration.rules, [
    { route: '/', metric: 'raw', scope: 'initial', maxBytes: 112 },
  ]);
  assert.equal(draft.skipped.length, 2);
  assert.throws(() => initializeBudgets(build, 'raw', 'initial', -1));
  assert.throws(() => initializeBudgets(build, 'raw', 'initial', 1001));
});

test('budget init writes a valid file without overwriting existing budgets', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'explorer-budget-init-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const metadata = {
    id: '12345678-1234-4234-8234-123456789abc',
    app: 'app',
    createdAt: new Date().toISOString(),
    nextVersion: '16.5.3',
    branch: null,
    commit: null,
    dirty: false,
    analyzerOptions: [],
    configurationFingerprint: 'a'.repeat(64),
  };
  await fileHistory(project).save({ metadata, build });
  const run = promisify(execFile);
  const args = ['dist/bin/next-bundle-explorer.js', 'budget', 'init', '--project', project];
  const result = await run(process.execPath, args);
  assert.match(result.stderr, /Skipped \/unknown/);
  const output = await readFile(join(project, 'bundle-budgets.json'), 'utf8');
  assert.equal(JSON.parse(output).rules[0].maxBytes, 112);
  await assert.rejects(run(process.execPath, args), /EEXIST/);
  assert.equal(await readFile(join(project, 'bundle-budgets.json'), 'utf8'), output);
});
