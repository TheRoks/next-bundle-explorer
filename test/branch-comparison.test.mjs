import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { compareBranches, installPlan } from '../dist/src/infrastructure/node/branch-comparison.js';
import { fileHistory } from '../dist/src/infrastructure/node/history.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

const exec = promisify(execFile);
const git = async (cwd, ...args) => (await exec('git', args, { cwd })).stdout.trim();

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'explorer-compare-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = join(root, 'apps', 'web');
  await mkdir(app, { recursive: true });
  await writeFile(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n');
  await writeFile(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  await writeFile(join(root, '.gitignore'), 'node_modules/\n.bundle-explorer/\n');
  await writeFile(join(app, 'package.json'), '{"name":"web"}');
  await writeFile(join(app, 'page.txt'), 'reference');
  await git(root, 'init', '-b', 'main');
  await git(root, 'config', 'user.email', 'test@example.com');
  await git(root, 'config', 'user.name', 'Test');
  await git(root, 'add', '.');
  await git(root, 'commit', '-m', 'reference');
  const commit = await git(root, 'rev-parse', 'HEAD');
  await writeFile(join(app, 'page.txt'), 'current');
  return { root, app, commit };
}

async function captured(project, label) {
  const metadata = {
    id: randomUUID(),
    app: 'web',
    createdAt: new Date().toISOString(),
    nextVersion: '16.5.3',
    branch: null,
    commit: await git(project, 'rev-parse', 'HEAD'),
    dirty: false,
    analyzerOptions: ['build', '--analyze'],
    configurationFingerprint: 'a'.repeat(64),
    buildOutput: 'same-command',
    label,
  };
  const build = { ...normalize({ routes: [{ path: '/', chunks: [] }] }), capture: metadata };
  const result = { metadata, build };
  await fileHistory(project).save(result);
  return result;
}

test('compares a detached monorepo checkout, preserves local changes, and saves both captures', async (t) => {
  const { root, app, commit } = await fixture(t);
  const alias = join(root, 'app-link');
  await symlink(app, alias, 'dir');
  const calls = [];
  let temporary;
  const result = await compareBranches(
    { project: alias, ref: 'main', dist: '.next' },
    {
      async install(workspace, scripts) {
        temporary = workspace;
        assert.notEqual(workspace, root);
        assert.equal(scripts, false);
        assert.equal(await git(workspace, 'rev-parse', 'HEAD'), commit);
      },
      async capture(project, _options, label) {
        calls.push(label);
        const expected = project === app ? 'current' : 'reference';
        assert.equal(await readFile(join(project, 'page.txt'), 'utf8'), expected);
        return captured(project, label);
      },
    },
  );
  assert.equal(calls.length, 2);
  assert.equal(result.reference.metadata.commit, commit);
  assert.equal((await fileHistory(app).list()).length, 2);
  assert.equal(await git(root, 'branch', '--show-current'), 'main');
  assert.equal(await readFile(join(app, 'page.txt'), 'utf8'), 'current');
  assert.equal(
    (await git(root, 'worktree', 'list', '--porcelain')).match(/^worktree /gm).length,
    1,
  );
  await assert.rejects(readFile(join(temporary, 'package.json')));
});

test('cleans up after installation or capture failures and never changes the checkout', async (t) => {
  const { root, app } = await fixture(t);
  for (const stage of ['install', 'capture']) {
    await assert.rejects(
      compareBranches(
        { project: app, ref: 'main', dist: '.next' },
        {
          async install() {
            if (stage === 'install') throw new Error('install failed');
          },
          async capture() {
            throw new Error('capture failed');
          },
        },
      ),
      new RegExp(stage + ' failed'),
    );
    assert.equal(
      (await git(root, 'worktree', 'list', '--porcelain')).match(/^worktree /gm).length,
      1,
    );
    assert.equal(await readFile(join(app, 'page.txt'), 'utf8'), 'current');
  }
});

test('rejects invalid refs, unsafe output paths and cancellation before creating a worktree', async (t) => {
  const { root, app } = await fixture(t);
  const options = { project: app, ref: 'main', dist: '.next' };
  await assert.rejects(compareBranches({ ...options, ref: '--help' }), /Cannot resolve/);
  await assert.rejects(compareBranches({ ...options, dist: '../outside' }), /dist-dir/);
  await assert.rejects(compareBranches({ ...options, signal: AbortSignal.abort() }));
  assert.equal(
    (await git(root, 'worktree', 'list', '--porcelain')).match(/^worktree /gm).length,
    1,
  );
});

test('uses the workspace lockfile and opts into lifecycle scripts explicitly', async (t) => {
  const { root } = await fixture(t);
  assert.deepEqual(await installPlan(root), {
    command: 'pnpm',
    args: ['install', '--frozen-lockfile', '--ignore-scripts'],
  });
  assert.deepEqual((await installPlan(root, true)).args, ['install', '--frozen-lockfile']);
  await writeFile(join(root, 'package-lock.json'), '{}');
  await assert.rejects(installPlan(root), /Both pnpm and npm/);
  await rm(join(root, 'pnpm-lock.yaml'));
  assert.deepEqual(await installPlan(root), { command: 'npm', args: ['ci', '--ignore-scripts'] });
});
