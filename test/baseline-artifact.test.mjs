import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchBaseline } from '../dist/src/infrastructure/node/baseline-artifact.js';
import { fileHistory } from '../dist/src/infrastructure/node/history.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

const commit = 'a'.repeat(40);
const options = {
  repository: 'owner/repo',
  run: '123',
  commit,
  workflow: 'baseline.yml',
  branch: 'main',
  artifact: 'bundle-baseline',
};
const run = {
  event: 'push',
  conclusion: 'success',
  head_sha: commit,
  head_branch: 'main',
  path: '.github/workflows/baseline.yml',
};

test('fetch imports only a verified clean baseline from the expected workflow', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'baseline-test-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const metadata = {
    id: '12345678-1234-4234-8234-123456789abc',
    app: 'app',
    createdAt: new Date().toISOString(),
    nextVersion: '16.5.3',
    branch: 'main',
    commit,
    dirty: false,
    analyzerOptions: [],
    configurationFingerprint: 'b'.repeat(64),
  };
  const build = normalize({ name: 'baseline', routes: [{ path: '/', chunks: [] }] });
  const gh = async (args) => {
    if (args[0] === 'api')
      return args.includes('--slurp')
        ? JSON.stringify([{ artifacts: [{ name: 'bundle-baseline', expired: false }] }])
        : JSON.stringify(run);
    assert.deepEqual(args.slice(0, 7), [
      'run',
      'download',
      '123',
      '--repo',
      'owner/repo',
      '--name',
      'bundle-baseline',
    ]);
    await writeFile(
      join(args.at(-1), 'baseline.json'),
      JSON.stringify({ schemaVersion: 1, metadata, build }),
    );
    return '';
  };
  const history = fileHistory(project);
  assert.equal(await fetchBaseline(history, options, gh), metadata.id);
  assert.equal((await history.load(metadata.id)).metadata.commit, commit);
  assert.equal(await history.reference(), null);
  await assert.rejects(fetchBaseline(history, options, gh), /already exists/);
});

test('rejects untrusted or mismatched runs before downloading', async () => {
  for (const change of [
    { event: 'pull_request' },
    { conclusion: 'failure' },
    { head_sha: 'b'.repeat(40) },
    { head_branch: 'other' },
    { path: '.github/workflows/other.yml' },
  ]) {
    let calls = 0;
    await assert.rejects(
      fetchBaseline({}, options, async () => {
        calls++;
        return JSON.stringify({ ...run, ...change });
      }),
      /successful push/,
    );
    assert.equal(calls, 1);
  }
  await assert.rejects(fetchBaseline({}, { ...options, run: '../1' }), /Invalid/);
});

test('reports missing, expired, denied and mismatched baseline evidence', async () => {
  for (const [artifacts, pattern] of [
    [[], /missing.*Run the baseline/],
    [[{ name: 'bundle-baseline', expired: true }], /expired.*Re-run/],
  ]) {
    await assert.rejects(
      fetchBaseline({}, options, async (args) =>
        args.includes('--slurp') ? JSON.stringify([{ artifacts }]) : JSON.stringify(run),
      ),
      pattern,
    );
  }
  await assert.rejects(
    fetchBaseline({}, options, async () => {
      throw new Error('HTTP 403');
    }),
    /actions: read/,
  );
  await assert.rejects(
    fetchBaseline({}, options, async () => {
      throw new Error('HTTP 404');
    }),
    /not found or is inaccessible/,
  );
});

test('resolves only the exact successful base commit within the wait bound', async () => {
  const { resolveBaselineRun } =
    await import('../dist/src/infrastructure/node/baseline-artifact.js');
  let now = 0,
    calls = 0;
  const clock = {
    now: () => now,
    sleep: async (ms) => {
      now += ms;
    },
  };
  const lookup = {
    repository: 'owner/repo',
    commit,
    workflow: 'baseline.yml',
    branch: 'main',
    waitSeconds: 8,
  };
  const found = await resolveBaselineRun(
    lookup,
    async (args) => {
      assert(args.includes('head_sha=' + commit));
      calls++;
      return JSON.stringify({
        workflow_runs: [
          { ...run, id: 8, head_sha: 'b'.repeat(40) },
          { ...run, id: 9, conclusion: calls === 1 ? null : 'success' },
        ],
      });
    },
    clock,
  );
  assert.equal(found, '9');
  assert.equal(now, 5000);
  await assert.rejects(
    resolveBaselineRun(
      { ...lookup, waitSeconds: 1 },
      async () => JSON.stringify({ workflow_runs: [] }),
      clock,
    ),
    /No successful baseline/,
  );
  await assert.rejects(
    resolveBaselineRun({ ...lookup, waitSeconds: 301 }, async () => ''),
    /Invalid/,
  );
});
