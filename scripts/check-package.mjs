import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const archive = resolve(process.argv[2] ?? '');
const entries = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split('\n');
const allowed =
  /^(?:package\/(?:package\.json|README\.md|LICENSE|THIRD_PARTY_NOTICES\.md|CHANGELOG\.md|apm\.yml|(?:dist|skills|schemas)\/[\w./-]+))$/;
const unexpected = entries.filter(
  (entry) => !allowed.test(entry) || entry.split('/').includes('..'),
);
assert.deepEqual(unexpected, [], 'Unexpected files in package');
for (const filename of [
  'package.json',
  'README.md',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'CHANGELOG.md',
  'apm.yml',
  'schemas/ci-budget-v1.schema.json',
  'skills/next-bundle-explorer/SKILL.md',
  'skills/next-bundle-analysis/SKILL.md',
  'dist/bin/next-bundle-explorer.js',
  'dist/ui/index.html',
  'dist/ui/app.js',
  'dist/ui/landscape-scene.js',
  'dist/ui/styles.css',
  'dist/ui/icon.svg',
]) {
  assert.ok(entries.includes(`package/${filename}`), `Missing ${filename}`);
}
const directory = await mkdtemp(join(tmpdir(), 'explorer-pack-'));
try {
  execFileSync('tar', ['-xzf', archive, '-C', directory]);
  const manifest = JSON.parse(await readFile(join(directory, 'package/package.json'), 'utf8'));
  assert.equal(manifest.name, 'next-bundle-explorer');
  const apm = await readFile(join(directory, 'package/apm.yml'), 'utf8');
  assert.ok(apm.includes('version: ' + manifest.version + '\n'), 'APM version must match npm');
  assert.equal(manifest.bin['next-bundle-explorer'], './dist/bin/next-bundle-explorer.js');
  const output = execFileSync(
    process.execPath,
    [join(directory, 'package', manifest.bin['next-bundle-explorer']), '--help'],
    { encoding: 'utf8' },
  );
  assert.match(output, /next-bundle-explorer/);
  console.log(
    `Verified ${manifest.name}@${manifest.version}: ${entries.length} files and working CLI.`,
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
