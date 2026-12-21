import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileHistory } from '../dist/src/infrastructure/node/history.js';
import {
  exportCapture,
  importCapture,
  decodePortableCapture,
} from '../dist/src/infrastructure/node/portable-capture.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

test('portable captures round trip without overwriting existing history', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'explorer-portable-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const metadata = {
    id: '00000000-0000-4000-8000-000000000001',
    app: 'web',
    createdAt: '2026-01-01T00:00:00Z',
    nextVersion: '16.5.3',
    branch: 'main',
    commit: null,
    dirty: false,
    analyzerOptions: ['--output'],
    configurationFingerprint: 'a'.repeat(64),
  };
  const build = normalize({ name: 'capture', routes: [{ path: '/', chunks: [] }] });
  const source = fileHistory(join(root, 'source'));
  const dest = fileHistory(join(root, 'dest'));
  await source.save({ metadata, build });
  const file = join(root, 'capture.json');
  await exportCapture(source, metadata.id, file);
  const archive = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(archive.schemaVersion, 1);
  assert.equal(await importCapture(dest, file), metadata.id);
  assert.equal((await dest.load(metadata.id)).build.capture.app, 'web');
  await assert.rejects(importCapture(dest, file), /already exists/);
  await assert.rejects(exportCapture(source, metadata.id, file), /EEXIST/);
  assert.throws(() => decodePortableCapture({ ...archive, schemaVersion: 2 }), /schema/);
  await writeFile(join(root, 'invalid.json'), '{}');
  await assert.rejects(importCapture(dest, join(root, 'invalid.json')), /schema/);
});
