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
  await symlink(join(root, 'apps'), join(root, 'linked'), 'dir');
  assert.deepEqual(
    (await discoverApps(root)).map((app) => app.path),
    ['apps/admin', 'headapps/apps/web'],
  );
  assert.deepEqual(await discoverApps(root, 0), []);
  await assert.rejects(discoverApps(root, -1), /depth/);
});
