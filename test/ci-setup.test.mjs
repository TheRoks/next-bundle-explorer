import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupCi, renderCiTemplate } from '../dist/src/infrastructure/node/ci-setup.js';

test('generates pinned workflows without overwriting existing files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'explorer-ci-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const options = { app: 'apps/web', budget: 'budgets.json', revision: 'a'.repeat(40) };
  const preview = await setupCi(root, options, true);
  assert.equal(preview.length, 3);
  assert.match(preview[1].content, /project: "apps\/web"/);
  assert.match(preview[1].content, new RegExp('next-bundle-explorer@' + options.revision));
  assert.doesNotMatch(preview.map((f) => f.content).join(''), /uses: .*@v\d|@main/);
  await setupCi(root, options, false);
  assert.equal(
    await readFile(join(root, '.github/workflows/bundle-pr.yml'), 'utf8'),
    preview[1].content,
  );
  await assert.rejects(setupCi(root, options, false), /already exists/);
  for (const app of ['../escape', 'a;echo', '/absolute'])
    assert.throws(() => renderCiTemplate('', { ...options, app }));
  assert.throws(() => renderCiTemplate('', { ...options, revision: 'main' }));
});
