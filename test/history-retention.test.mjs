import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileHistory } from '../dist/src/infrastructure/node/history.js';
import { planRetention, pruneHistory } from '../dist/src/application/history-retention.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

test('prune protects references and labels and reports damaged entries', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'explorer-retention-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const history = fileHistory(root);
  const ids = [];
  for (let i = 1; i <= 4; i++) {
    const id = '00000000-0000-4000-8000-00000000000' + i;
    ids.push(id);
    await history.save({
      metadata: {
        id,
        app: 'web',
        createdAt: '2026-01-0' + i + 'T00:00:00Z',
        nextVersion: '16.5.3',
        branch: null,
        commit: null,
        dirty: null,
        analyzerOptions: [],
        configurationFingerprint: 'a'.repeat(64),
      },
      build: normalize({ name: 'test', routes: [{ path: '/', chunks: [] }] }),
    });
  }
  await history.setReference(ids[0]);
  await history.setLabel(ids[1], 'approved');
  const damaged = '00000000-0000-4000-8000-000000000005';
  await mkdir(join(root, '.bundle-explorer/captures', damaged));
  await writeFile(join(root, '.bundle-explorer/captures', damaged, 'metadata.json'), '{');
  const plan = await planRetention(history, 1);
  assert.deepEqual(plan.remove, [ids[2]]);
  assert.equal(plan.issues[0].id, damaged);
  await pruneHistory(history, 1, false);
  assert.equal((await history.list()).length, 4);
  await pruneHistory(history, 1, true);
  assert.equal((await history.list()).length, 3);
  assert.equal((await history.load(ids[1])).metadata.label, 'approved');
  await assert.rejects(history.remove(ids[0]), /pinned/);
  await assert.rejects(history.remove(ids[1]), /labelled/);
  await history.save({
    metadata: { ...(await history.load(ids[1])).metadata, id: damaged.replace(/5$/, '6') },
    build: normalize({ name: 'imported', routes: [{ path: '/', chunks: [] }] }),
  });
  const imported = damaged.replace(/5$/, '6');
  await history.setLabel(imported, null);
  assert.equal((await history.load(imported)).metadata.label, undefined);
  await assert.rejects(planRetention(history, 0), /at least 1/);
});
