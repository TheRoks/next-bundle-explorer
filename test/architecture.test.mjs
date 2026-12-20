import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve, dirname, relative, sep } from 'node:path';

const root = new URL('../', import.meta.url);
async function filesUnder(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const path = resolve(folder, entry.name);
      return entry.isDirectory() ? filesUnder(path) : path.endsWith('.ts') ? [path] : [];
    }),
  );
  return files.flat();
}

test('domain and application dependencies point inward', async () => {
  const src = new URL('src/', root);
  for (const layer of ['domain', 'application']) {
    const dir = new URL(layer + '/', src);
    const files = await filesUnder(dir.pathname);
    for (const file of files) {
      const imports = [
        ...(await readFile(file, 'utf8')).matchAll(/(?:from\s+|import\s*)['"]([^'"]+)['"]/g),
      ].map((match) => match[1]);
      for (const specifier of imports) {
        assert(specifier.startsWith('.'), file + ' imports an external dependency ' + specifier);
        const first = relative(src.pathname, resolve(dirname(file), specifier)).split(sep)[0];
        assert(
          layer === 'domain' ? first === 'domain' : ['application', 'domain'].includes(first),
          file + ' imports ' + specifier + ' across an outward boundary',
        );
      }
    }
  }
});
