import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { isRecord, parseJson, record } from '../formats/json.js';

export interface WorkspaceApp {
  readonly path: string;
  readonly name: string;
  readonly nextRange: string;
}

const ignored = new Set([
  'node_modules',
  '.git',
  '.next',
  '.bundle-explorer',
  '.turbo',
  '.nx',
  'dist',
  'build',
  'coverage',
  'out',
  'vendor',
  'target',
]);

/** Discover Next.js manifests in a workspace without following symlinks or reading build output. */
export async function discoverApps(root: string, maxDepth = 6): Promise<WorkspaceApp[]> {
  if (!Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 12)
    throw new Error('Workspace scan depth must be from 0 to 12.');
  const apps: WorkspaceApp[] = [];
  let visited = 0;
  async function visit(directory: string, depth: number): Promise<void> {
    if (++visited > 20000)
      throw new Error('Workspace scan exceeded 20,000 directories. Choose a narrower --project.');
    const entries = await readdir(directory, { withFileTypes: true });
    if (entries.some((entry) => entry.isFile() && entry.name === 'package.json')) {
      const file = join(directory, 'package.json');
      const info = await stat(file);
      if (info.size > 1024 * 1024) throw new Error('Package manifest exceeds 1 MiB: ' + file);
      const manifest: unknown = parseJson(await readFile(file, 'utf8'));
      if (isRecord(manifest)) {
        const nextRange = ['dependencies', 'devDependencies', 'peerDependencies']
          .map((key) => record(manifest[key]).next)
          .find((value): value is string => typeof value === 'string' && value.length > 0);
        if (nextRange)
          apps.push({
            path: relative(root, directory).split(sep).join('/') || '.',
            name:
              typeof manifest.name === 'string' ? manifest.name : relative(root, directory) || '.',
            nextRange,
          });
      }
    }
    if (depth === maxDepth) return;
    for (const entry of entries.toSorted((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory() && !entry.name.startsWith('.') && !ignored.has(entry.name))
        await visit(join(directory, entry.name), depth + 1);
    }
  }
  await visit(root, 0);
  return apps.toSorted((a, b) => a.path.localeCompare(b.path));
}
