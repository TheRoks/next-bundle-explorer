import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runVerifiedBuild, verifyBuild } from '../dist/src/infrastructure/node/build-receipt.js';

test('verified build receipts reject changed output and dirty source', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'explorer-receipt-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: project, stdio: 'ignore' });
  await mkdir(join(project, 'node_modules/next'), { recursive: true });
  await writeFile(join(project, '.gitignore'), 'node_modules/\n.next/\n');
  await writeFile(join(project, 'package.json'), '{"name":"fixture"}');
  await writeFile(
    join(project, 'node_modules/next/package.json'),
    JSON.stringify({ version: '16.5.0', bin: { next: 'cli.cjs' } }),
  );
  await writeFile(
    join(project, 'node_modules/next/cli.cjs'),
    `
    const fs = require('node:fs');
    const dir = '.next/diagnostics/analyze/history';
    const name = 'snapshot-test';
    fs.mkdirSync(dir + '/snapshot-' + name, { recursive: true });
    fs.writeFileSync(dir + '/snapshot-' + name + '/graph', 'graph');
    fs.writeFileSync(dir + '/history.json', JSON.stringify({ snapshots: [{ name, nextVersion: '16.5.0' }] }));
    fs.mkdirSync('.next/static/chunks', { recursive: true });
    fs.writeFileSync('.next/static/chunks/a.js', 'abc');
    fs.writeFileSync('.next/BUILD_ID', 'build');
  `,
  );
  git('init');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('add', '.');
  git('commit', '-m', 'fixture');
  const receipt = await runVerifiedBuild(project, '.next', 'production-ci');
  assert.equal(receipt.profile, 'production-ci');
  assert.equal((await verifyBuild(project, '.next')).outputDigest, receipt.outputDigest);
  await writeFile(join(project, '.next/static/chunks/a.js'), 'changed');
  await assert.rejects(verifyBuild(project, '.next'), /changed after sealing/);
  await writeFile(join(project, '.next/static/chunks/a.js'), 'abc');
  await writeFile(join(project, 'source.js'), 'dirty');
  await assert.rejects(verifyBuild(project, '.next'), /clean Git checkout/);
  assert.match(
    await readFile(join(project, '.bundle-explorer/build-receipt.json'), 'utf8'),
    /production-ci/,
  );
});

test('rejects unsafe profiles and missing receipts', async () => {
  await assert.rejects(runVerifiedBuild('/nonexistent', '.next', 'secret=value'), /non-secret/);
  await assert.rejects(verifyBuild('/nonexistent', '.next'), /No readable build receipt/);
});
