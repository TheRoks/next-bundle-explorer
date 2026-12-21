import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAction } from '../scripts/run-action.mjs';

test('action produces reports before enforcing failed budgets', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'explorer-action-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  const result = await runAction(
    {
      EXPLORER_PROJECT: '.',
      EXPLORER_BUDGET: 'budget.json',
      RUNNER_TEMP: dir,
      GITHUB_OUTPUT: join(dir, 'outputs'),
    },
    async (args) => {
      calls.push(args);
      if (args[0] === 'analyze') return { code: 0, stdout: 'Saved capture: abc-def' };
      if (args[0] === 'report')
        return {
          code: 1,
          stdout: JSON.stringify({
            schemaVersion: 1,
            passed: false,
            results: [
              {
                routeId: 'B001',
                rule: { route: '/' },
                checks: [{ kind: 'absolute', status: 'exceeded', actual: 20, limit: 10 }],
              },
            ],
          }),
        };
      return { code: 0, stdout: '## Next.js bundle analysis' };
    },
  );
  assert.deepEqual(result, { status: 'exceeded', failed: true });
  assert.match(await readFile(join(dir, 'outputs'), 'utf8'), /status=exceeded/);
  assert.match(await readFile(join(dir, 'bundle-report.md'), 'utf8'), /bundle analysis/);
  assert(calls.find((args) => args[0] === 'summary').includes('pr'));
});

test('action rejects incomplete baseline inputs before running commands', async () => {
  await assert.rejects(
    runAction(
      {
        EXPLORER_BUDGET: 'budget',
        RUNNER_TEMP: '/tmp',
        GITHUB_OUTPUT: '/tmp/out',
        EXPLORER_BASELINE_RUN: '123',
      },
      async () => {
        throw new Error('Unexpected command');
      },
    ),
    /baseline-commit with baseline-run/,
  );
});

test('trusted comment rendering ignores untrusted route names and rejects invalid checks', async () => {
  const { commentFromBudget } = await import('../scripts/post-pr-comment.mjs');
  const report = {
    schemaVersion: 1,
    ciContract: { version: 1, producerVersion: '0.7.0' },
    results: [
      {
        routeId: 'B001',
        rule: { route: '@malicious' },
        checks: [{ kind: 'absolute', status: 'exceeded', actual: 2000, limit: 1000 }],
      },
    ],
  };
  const comment = commentFromBudget(report, 'https://github.com/owner/repo/actions/runs/1');
  assert.match(comment, /Budget exceeded/);
  assert.doesNotMatch(comment, /malicious/);
  assert.throws(
    () =>
      commentFromBudget(
        {
          schemaVersion: 1,
          ciContract: { version: 1, producerVersion: '0.7.0' },
          results: [{ checks: [{ kind: '<script>' }] }],
        },
        '',
      ),
    /Invalid/,
  );
});

test('independent policies preserve mixed results and never pass empty checks', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'explorer-policy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const exceeded of ['true', 'false'])
    for (const unavailable of ['true', 'false']) {
      const env = {
        EXPLORER_BUDGET: 'budget.json',
        RUNNER_TEMP: dir,
        GITHUB_OUTPUT: join(dir, 'out'),
        GITHUB_STEP_SUMMARY: join(dir, 'summary'),
        EXPLORER_FAIL_ON_EXCEEDED: exceeded,
        EXPLORER_FAIL_ON_UNAVAILABLE: unavailable,
      };
      const result = await runAction(env, async (args) =>
        args[0] === 'analyze'
          ? { code: 0, stdout: 'Saved capture: abc-def' }
          : args[0] === 'report'
            ? {
                code: 1,
                stdout: JSON.stringify({
                  schemaVersion: 1,
                  results: [
                    {
                      routeId: 'B001',
                      rule: { route: '/' },
                      checks: [{ kind: 'absolute', status: 'pass', actual: 1, limit: 2 }],
                    },
                    {
                      routeId: 'B002',
                      rule: { route: '/a' },
                      checks: [{ kind: 'absolute', status: 'exceeded', actual: 3, limit: 2 }],
                    },
                    {
                      routeId: 'B003',
                      rule: { route: '/b' },
                      checks: [{ kind: 'increase', status: 'unavailable', actual: null, limit: 2 }],
                    },
                  ],
                }),
              }
            : { code: 0, stdout: 'Summary' },
      );
      assert.deepEqual(result, {
        status: 'mixed',
        failed: exceeded === 'true' || unavailable === 'true',
      });
    }
  const empty = await runAction(
    { EXPLORER_BUDGET: 'budget', RUNNER_TEMP: dir, GITHUB_OUTPUT: join(dir, 'out') },
    async (args) =>
      args[0] === 'analyze'
        ? { code: 0, stdout: 'Saved capture: abc-def' }
        : args[0] === 'report'
          ? { code: 2, stdout: '{"schemaVersion":1,"results":[]}' }
          : { code: 0, stdout: '' },
  );
  assert.deepEqual(empty, { status: 'unavailable', failed: true });
  assert.match(
    await readFile(join(dir, 'summary'), 'utf8'),
    /Passed: 1 · Exceeded: 1 · Unavailable: 1/,
  );
});

test('trusted comments only disclose explicitly allowed, safe route paths', async () => {
  const { commentFromBudget } = await import('../scripts/post-pr-comment.mjs');
  const result = {
    routeId: 'B004',
    rule: { route: '/products/[id]' },
    checks: [{ kind: 'absolute', status: 'pass', actual: 10, limit: 20 }],
  };
  assert.doesNotMatch(
    commentFromBudget(
      { schemaVersion: 1, ciContract: { version: 1, producerVersion: '0.7.0' }, results: [result] },
      'https://example.com',
    ),
    /products/,
  );
  assert.match(
    commentFromBudget(
      { schemaVersion: 1, ciContract: { version: 1, producerVersion: '0.7.0' }, results: [result] },
      'https://example.com',
      true,
    ),
    /products/,
  );
  result.rule.route = '/bad\n@everyone';
  assert.doesNotMatch(
    commentFromBudget(
      { schemaVersion: 1, ciContract: { version: 1, producerVersion: '0.7.0' }, results: [result] },
      'https://example.com',
      true,
    ),
    /everyone/,
  );
  assert.throws(
    () =>
      commentFromBudget(
        {
          schemaVersion: 1,
          ciContract: { version: 1, producerVersion: '0.7.0' },
          results: [{ ...result, routeId: '<script>' }],
        },
        '',
      ),
    /Invalid budget result/,
  );
});

test('a missing baseline does not hide absolute checks', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'explorer-missing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  const result = await runAction(
    {
      EXPLORER_BUDGET: 'budget',
      RUNNER_TEMP: dir,
      GITHUB_OUTPUT: join(dir, 'out'),
      GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      EXPLORER_BASELINE_RUN: '123',
      EXPLORER_BASELINE_COMMIT: 'a'.repeat(40),
    },
    async (args) => {
      calls.push(args);
      if (args[0] === 'capture') return { code: 1, stderr: 'Artifact expired' };
      if (args[0] === 'analyze') return { code: 0, stdout: 'Saved capture: abc-def' };
      if (args[0] === 'report')
        return {
          code: 2,
          stdout: JSON.stringify({
            schemaVersion: 1,
            results: [
              {
                routeId: 'B001',
                rule: { route: '/' },
                checks: [
                  { kind: 'absolute', status: 'pass', actual: 1, limit: 2 },
                  { kind: 'increase', status: 'unavailable', actual: null, limit: 2 },
                ],
              },
            ],
          }),
        };
      return { code: 0, stdout: 'Summary' };
    },
  );
  assert.equal(result.status, 'unavailable');
  assert.ok(calls.find((args) => args[0] === 'report').includes('--no-reference'));
  assert.match(await readFile(join(dir, 'summary'), 'utf8'), /Baseline unavailable/);
});

test('action resolves only the requested base commit when no run is supplied', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'explorer-resolve-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const calls = [];
  await runAction(
    {
      EXPLORER_BUDGET: 'budget',
      RUNNER_TEMP: dir,
      GITHUB_OUTPUT: join(dir, 'out'),
      GITHUB_REPOSITORY: 'owner/repo',
      EXPLORER_BASELINE_COMMIT: 'a'.repeat(40),
      EXPLORER_BASELINE_WAIT: '30',
    },
    async (args) => {
      calls.push(args);
      if (args[0] === 'capture') return { code: 0, stdout: 'Imported baseline capture: abc-def' };
      if (args[0] === 'analyze') return { code: 0, stdout: 'Saved capture: fed-cba' };
      if (args[0] === 'report') return { code: 0, stdout: '{"schemaVersion":1,"results":[]}' };
      return { code: 0, stdout: 'Summary' };
    },
  );
  const fetch = calls.find((args) => args[0] === 'capture');
  assert(fetch.includes('--baseline-wait'));
  assert.equal(fetch[fetch.indexOf('--baseline-wait') + 1], '30');
  assert.equal(fetch[fetch.indexOf('--commit') + 1], 'a'.repeat(40));
  assert(!fetch.includes('--run'));
  assert(calls.find((args) => args[0] === 'report').includes('abc-def'));
});
