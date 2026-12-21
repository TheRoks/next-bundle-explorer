import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { discoverApps } from '../dist/src/infrastructure/node/workspace.js';

test('discovers nested Next applications and ignores dependencies and symlinks', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'explorer-workspace-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [path, manifest] of [
    ['.', { name: 'workspace' }],
    ['headapps/apps/web', { name: 'web', dependencies: { next: '16.5.3' } }],
    ['apps/admin', { name: 'admin', devDependencies: { next: '^16.5.0' } }],
    ['node_modules/hidden', { name: 'hidden', dependencies: { next: '*' } }],
  ]) {
    const directory = join(root, path);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'package.json'), JSON.stringify(manifest));
  }
  await writeFile(join(root, 'headapps/apps/web/next.config.mjs'), 'export default {}');
  await writeFile(join(root, 'apps/admin/project.json'), '{"projectType":"application"}');
  const library = join(root, 'libs/shared');
  await mkdir(library, { recursive: true });
  await writeFile(
    join(library, 'package.json'),
    '{"name":"shared","peerDependencies":{"next":"catalog:"}}',
  );
  await writeFile(join(library, 'project.json'), '{"projectType":"library"}');
  const installed = join(root, 'headapps/apps/web/node_modules/next');
  await mkdir(installed, { recursive: true });
  await writeFile(join(installed, 'package.json'), '{"name":"next","version":"16.5.3"}');
  const unknown = join(root, 'libs/unknown');
  await mkdir(unknown, { recursive: true });
  await writeFile(
    join(unknown, 'package.json'),
    '{"name":"unknown","dependencies":{"next":"catalog:"}}',
  );
  await symlink(join(root, 'apps'), join(root, 'linked'), 'dir');
  assert.deepEqual(
    (await discoverApps(root)).map((app) => app.path),
    ['apps/admin', 'headapps/apps/web'],
  );
  const apps = await discoverApps(root);
  assert.equal(apps.find((app) => app.name === 'web').installedNextVersion, '16.5.3');
  assert.equal(apps.find((app) => app.name === 'admin').installedNextVersion, null);
  const expanded = await discoverApps(root, 6, true);
  assert.equal(expanded.find((app) => app.name === 'unknown').kind, 'unconfirmed');
  assert.ok(!expanded.some((app) => app.name === 'shared'));
  assert.deepEqual(await discoverApps(root, 0), []);
  await assert.rejects(discoverApps(root, -1), /depth/);
});

test('fingerprints nested package-manager workspaces and records only file coverage', async (t) => {
  const { configurationCoverage, workspaceRoot } =
    await import('../dist/src/infrastructure/node/configuration.js');
  const root = await mkdtemp(join(tmpdir(), 'explorer-provenance-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workspace = join(root, 'headapps');
  const app = join(workspace, 'apps', 'web');
  await mkdir(app, { recursive: true });
  await writeFile(join(root, 'nx.json'), '{"version":1}');
  await writeFile(join(workspace, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n');
  await writeFile(join(workspace, 'pnpm-lock.yaml'), 'lockfileVersion: 9');
  await writeFile(join(app, 'package.json'), '{"name":"web"}');
  await writeFile(join(app, '.env'), 'SECRET=never-store');
  assert.equal(await workspaceRoot(app, root), workspace);
  const before = await configurationCoverage(app, root, ['--output'], '16.5.3');
  assert.ok(before.files.includes('workspace/pnpm-lock.yaml'));
  assert.ok(before.files.includes('git/nx.json'));
  assert.ok(!JSON.stringify(before).includes('never-store'));
  await writeFile(join(app, '.env'), 'SECRET=changed');
  assert.equal(
    (await configurationCoverage(app, root, ['--output'], '16.5.3')).fingerprint,
    before.fingerprint,
  );
  await writeFile(join(workspace, 'pnpm-lock.yaml'), 'lockfileVersion: 10');
  assert.notEqual(
    (await configurationCoverage(app, root, ['--output'], '16.5.3')).fingerprint,
    before.fingerprint,
  );
});

test('fingerprints canonical paths consistently through symlinks', async (t) => {
  const { configurationCoverage, workspaceRoot } =
    await import('../dist/src/infrastructure/node/configuration.js');
  const root = await mkdtemp(join(tmpdir(), 'explorer-realpath-'));
  const alias = root + '-alias';
  t.after(() =>
    Promise.all([rm(alias, { force: true }), rm(root, { recursive: true, force: true })]),
  );
  const app = join(root, 'apps', 'web');
  await mkdir(app, { recursive: true });
  await writeFile(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n');
  await writeFile(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9');
  await writeFile(join(root, 'nx.json'), '{}');
  await writeFile(join(app, 'package.json'), '{"name":"web"}');
  await symlink(root, alias, 'dir');
  const canonical = await configurationCoverage(app, root, ['--output'], '16.5.3');
  const linked = await configurationCoverage(join(alias, 'apps/web'), root, ['--output'], '16.5.3');
  assert.deepEqual(linked, canonical);
  assert.equal(await workspaceRoot(join(alias, 'apps/web'), root), root);
  assert.ok(linked.files.includes('workspace/pnpm-lock.yaml'));
  await writeFile(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 10');
  assert.notEqual(
    (await configurationCoverage(join(alias, 'apps/web'), root, ['--output'], '16.5.3'))
      .fingerprint,
    canonical.fingerprint,
  );
  await assert.rejects(workspaceRoot(tmpdir(), root), /outside the Git checkout/);
});

test('Git provenance follows the selected project from another working directory', async (t) => {
  const { projectGit } = await import('../dist/src/infrastructure/node/project-git.js');
  const { execFileSync } = await import('node:child_process');
  const { realpath } = await import('node:fs/promises');
  const root = await mkdtemp(join(tmpdir(), 'explorer-git-context-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const selected = join(root, 'selected');
  const caller = join(root, 'caller');
  for (const repo of [selected, caller]) {
    await mkdir(repo);
    execFileSync('git', ['init', '-q', repo]);
  }
  const app = join(selected, 'apps', 'web');
  await mkdir(app, { recursive: true });
  const selectedRoot = await realpath(selected);
  assert.equal(await projectGit(app, ['rev-parse', '--show-toplevel']), selectedRoot);
  const inherited = {
    ...process.env,
    GIT_DIR: join(caller, '.git'),
    GIT_WORK_TREE: caller,
    GIT_INDEX_FILE: join(caller, '.git', 'index'),
  };
  assert.equal(await projectGit(app, ['rev-parse', '--show-toplevel'], inherited), selectedRoot);
  assert.equal(await projectGit(root, ['rev-parse', '--show-toplevel'], inherited), null);
  assert.equal(inherited.GIT_DIR, join(caller, '.git'));
});
