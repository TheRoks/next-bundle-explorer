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

test('optionally generates growth limits evaluated against an explicit baseline', async () => {
  const { evaluateBudgets } = await import('../dist/src/domain/budget.js');
  const { decodeBudgets } = await import('../dist/src/infrastructure/formats/budget.js');
  const draft = initializeBudgets(build, 'raw', 'initial', 10, 5);
  const rules = decodeBudgets(draft.configuration);
  assert.deepEqual(rules, [
    { route: '/', metric: 'raw', scope: 'initial', maxBytes: 112, maxIncrease: 5 },
  ]);
  const capture = { app: 'app', nextVersion: '16.5.3', configurationFingerprint: 'a'.repeat(64) };
  const target = { ...build, capture };
  const baseline = {
    ...build,
    capture,
    routes: [
      {
        ...build.routes[0],
        chunks: [
          { ...build.routes[0].chunks[0], sizes: { ...build.routes[0].chunks[0].sizes, raw: 95 } },
        ],
      },
    ],
  };
  assert.equal(evaluateBudgets(rules, target, baseline).results[0].checks[1].status, 'exceeded');
  assert.equal(evaluateBudgets(rules, target).results[0].checks[1].status, 'unavailable');
  assert.equal(
    initializeBudgets(build, 'raw', 'initial', 0, 0).configuration.rules[0].maxIncrease,
    0,
  );
  for (const limit of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => initializeBudgets(build, 'raw', 'initial', 10, limit), /Maximum increase/);
});

test('budget init validates and writes the optional growth cap through the CLI', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'explorer-growth-init-'));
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
  await assert.rejects(run(process.execPath, [...args, '--max-increase', '-1']), /max-increase/);
  await run(process.execPath, [...args, '--max-increase', '20000']);
  const output = JSON.parse(await readFile(join(project, 'bundle-budgets.json'), 'utf8'));
  assert.equal(output.rules[0].maxIncrease, 20000);
});

test('supports explicit units and baseline-derived growth limits', async () => {
  const { parseByteSize } = await import('../dist/src/infrastructure/node/byte-size.js');
  assert.equal(parseByteSize('10kb'), 10000);
  assert.equal(parseByteSize('10KiB'), 10240);
  assert.equal(parseByteSize('1.5 MB'), 1500000);
  for (const invalid of ['-2', '1.1b', '1e9', '999999999999999999999'])
    assert.throws(() => parseByteSize(invalid));
  const capture = { app: 'app', nextVersion: '16.5.3', configurationFingerprint: 'a'.repeat(64) };
  const target = { ...build, capture };
  const baseline = { ...target, routes: [build.routes[0]] };
  const draft = initializeBudgets(target, 'raw', 'initial', 0, undefined, baseline, 10);
  assert.equal(draft.configuration.rules[0].maxIncrease, 11);
  assert.throws(
    () => initializeBudgets(target, 'raw', 'initial', 0, 1, baseline, 10),
    /cannot be combined/,
  );
  assert.throws(
    () => initializeBudgets(build, 'raw', 'initial', 0, undefined, undefined, 10),
    /baseline/,
  );
});
