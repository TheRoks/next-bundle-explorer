import { readFile, writeFile } from 'node:fs/promises';

const manifest = new URL('../package.json', import.meta.url);
const apm = new URL('../apm.yml', import.meta.url);
const { version } = JSON.parse(await readFile(manifest, 'utf8'));
const contents = await readFile(apm, 'utf8');
if (!/^version: .+$/m.test(contents)) throw new Error('Missing APM package version');
const updated = contents.replace(/^version: .+$/m, 'version: ' + version);
if (process.argv.includes('--check')) {
  if (contents !== updated) throw new Error('APM package version differs from npm version');
} else if (contents !== updated) {
  await writeFile(apm, updated);
}
