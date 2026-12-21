import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeProjectConfig, loadProjectConfig } from '../dist/src/infrastructure/node/config.js';

test('validates project configuration and handles optional discovery', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'explorer-config-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await loadProjectConfig(root), {});
  await assert.rejects(loadProjectConfig(root, 'missing.json'), /Cannot read/);
  const config = {
    metric: 'gzip',
    scope: 'initial',
    keep: 5,
    defaultRoute: '/',
    budget: 'budget.json',
  };
  await writeFile(join(root, 'next-bundle-explorer.config.json'), JSON.stringify(config));
  assert.deepEqual(await loadProjectConfig(root), config);
  for (const invalid of [
    { typo: true },
    { metric: 'bad' },
    { keep: 0 },
    { defaultRoute: 'x' },
    { scope: null },
  ])
    assert.throws(() => decodeProjectConfig(invalid));
});
