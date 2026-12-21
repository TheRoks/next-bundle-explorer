import { readdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative, sep } from 'node:path';
import { isRecord, parseJson, record } from '../formats/json.js';

export interface WorkspaceApp {
  readonly path: string;
  readonly name: string;
  readonly nextRange: string | null;
  readonly installedNextVersion: string | null;
  readonly kind: 'application' | 'unconfirmed';
  readonly signals: readonly string[];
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

async function optionalFile(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      ['ENOENT', 'ENOTDIR'].includes(String(error.code))
    )
      return null;
    throw error;
  }
}
async function directoryExists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      ['ENOENT', 'ENOTDIR'].includes(String(error.code))
    )
      return false;
    throw error;
  }
}
async function installedNextVersion(directory: string): Promise<string | null> {
  try {
    const require = createRequire(join(directory, 'package.json'));
    const manifest = record(
      parseJson(await readFile(require.resolve('next/package.json'), 'utf8')),
    );
    return typeof manifest.version === 'string' ? manifest.version : null;
  } catch {
    return null;
  }
}

/** Discover application signals without traversing dependencies or symlinks. */
export async function discoverApps(
  root: string,
  maxDepth = 6,
  includeUnconfirmed = false,
): Promise<WorkspaceApp[]> {
  if (!Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 12)
    throw new Error('Workspace scan depth must be from 0 to 12.');
  const apps: WorkspaceApp[] = [];
  let visited = 0;
  async function visit(directory: string, depth: number): Promise<void> {
    if (++visited > 20000)
      throw new Error('Workspace scan exceeded 20,000 directories. Choose a narrower --project.');
    const entries = await readdir(directory, { withFileTypes: true });
    const manifestEntry = entries.find((entry) => entry.isFile() && entry.name === 'package.json');
    if (manifestEntry) {
      const file = join(directory, 'package.json');
      if ((await stat(file)).size > 1024 * 1024)
        throw new Error('Package manifest exceeds 1 MiB: ' + file);
      const manifest: unknown = parseJson(await readFile(file, 'utf8'));
      if (isRecord(manifest)) {
        const nextRange =
          ['dependencies', 'devDependencies', 'peerDependencies']
            .map((key) => record(manifest[key]).next)
            .find((value): value is string => typeof value === 'string' && value.length > 0) ??
          null;
        const projectText = await optionalFile(join(directory, 'project.json'));
        const project = projectText ? record(parseJson(projectText)) : {};
        const projectType = project.projectType ?? record(manifest.nx).projectType;
        const signals: string[] = [];
        if (projectType === 'application') signals.push('Nx application');
        for (const entry of entries) {
          if (entry.isFile() && /^next\.config\.(?:js|cjs|mjs|ts|mts)$/.test(entry.name))
            signals.push(entry.name);
        }
        for (const routeDir of ['app', 'pages', 'src/app', 'src/pages']) {
          if (await directoryExists(join(directory, routeDir))) signals.push(routeDir);
        }
        const isLibrary = projectType === 'library';
        if (!isLibrary && (signals.length || (nextRange && includeUnconfirmed))) {
          apps.push({
            path: relative(root, directory).split(sep).join('/') || '.',
            name:
              typeof manifest.name === 'string' ? manifest.name : relative(root, directory) || '.',
            nextRange,
            installedNextVersion: await installedNextVersion(directory),
            kind: signals.length ? 'application' : 'unconfirmed',
            signals,
          });
        }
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
