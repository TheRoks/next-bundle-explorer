import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  emittedAssetPath,
  measureEmittedFiles,
} from '../dist/src/infrastructure/node/emitted-files.js';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';

test('measures emitted client files once and preserves supplied sizes and unknowns', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'explorer-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'static/chunks'), { recursive: true });
  const contents = 'console.log("hello");\n'.repeat(100);
  await writeFile(join(root, 'static/chunks/app.js'), contents);
  await writeFile(join(root, 'outside.js'), 'private');
  await symlink(join(root, 'outside.js'), join(root, 'static/chunks/link.js'));
  const file = '[client-fs]/_next/static/chunks/app.js';
  const build = normalize({
    name: 'test',
    routes: [
      {
        path: '/',
        chunks: [
          { file, phase: 'bootstrap', sizes: { raw: 7, attributed: 123 } },
          { file: '[client-fs]/_next/static/chunks/missing.js' },
          { file: '[client-fs]/_next/static/chunks/link.js' },
        ],
      },
      { path: '/other', chunks: [{ file }] },
    ],
  });
  const measured = await measureEmittedFiles(build, root);
  const [first, missing, link] = measured.routes[0].chunks;
  assert.equal(first.sizes.raw, 7);
  assert.equal(first.sizes.gzip, gzipSync(contents).length);
  assert.equal(first.sizes.attributed, 123);
  assert.deepEqual(first.measured, { gzip: 'emitted-file' });
  assert.equal(missing.sizes.raw, null);
  assert.equal(link.sizes.raw, null);
  assert.equal(measured.routes[1].chunks[0].sizes.raw, Buffer.byteLength(contents));
  assert.equal(build.routes[1].chunks[0].sizes.raw, null);
  assert.deepEqual(normalize(measured), measured);
  for (const unsafe of [
    '../static/a.js',
    'static/../secret.js',
    'static/%2e%2e/a.js',
    '/etc/passwd',
  ])
    assert.equal(emittedAssetPath(root, unsafe), null);
});

test('diagnoses missing production output and counts unique unmeasured client scripts', async (t) => {
  const { inspectBuildOutput, missingClientSizes } =
    await import('../dist/src/infrastructure/node/build-diagnostics.js');
  const root = await mkdtemp(join(tmpdir(), 'explorer-build-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.deepEqual(await inspectBuildOutput(root, '.next-custom'), {
    buildId: false,
    staticFiles: false,
  });
  await mkdir(join(root, '.next-custom', 'static'), { recursive: true });
  assert.deepEqual(await inspectBuildOutput(root, '.next-custom'), {
    buildId: false,
    staticFiles: true,
  });
  await writeFile(join(root, '.next-custom', 'BUILD_ID'), 'build');
  assert.deepEqual(await inspectBuildOutput(root, '.next-custom'), {
    buildId: true,
    staticFiles: true,
  });
  const build = normalize({
    name: 'test',
    routes: [
      {
        path: '/',
        chunks: [{ file: 'static/a.js' }, { file: 'static/b.js', sizes: { raw: 1, gzip: 1 } }],
      },
      { path: '/other', chunks: [{ file: 'static/a.js' }] },
    ],
  });
  assert.equal(missingClientSizes(build), 1);
});
