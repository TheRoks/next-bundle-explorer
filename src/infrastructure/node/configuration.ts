import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { isRecord, parseJson } from '../formats/json.js';

const files = [
  'package.json',
  'next.config.js',
  'next.config.cjs',
  'next.config.mjs',
  'next.config.ts',
  'next.config.mts',
  'tsconfig.json',
  'project.json',
  'pnpm-workspace.yaml',
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  'bun.lock',
  'nx.json',
];
const locks = ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock'];

function missing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
async function readOptional(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}

/** Find the nearest package-manager workspace, bounded by the Git checkout when available. */
export async function workspaceRoot(project: string, gitRoot: string | null): Promise<string> {
  const start = await realpath(project);
  const boundary = gitRoot ? await realpath(gitRoot) : null;
  if (boundary) {
    const path = relative(boundary, start);
    if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path))
      throw new Error('Project is outside the Git checkout.');
  }
  let lockRoot: string | null = null;
  let current = start;
  for (;;) {
    if (await readOptional(join(current, 'pnpm-workspace.yaml'))) return current;
    const manifest = await readOptional(join(current, 'package.json'));
    if (manifest) {
      const parsed = parseJson(manifest.toString('utf8'));
      if (isRecord(parsed) && (Array.isArray(parsed.workspaces) || isRecord(parsed.workspaces)))
        return current;
    }
    if (!lockRoot) {
      for (const lock of locks) {
        if (await readOptional(join(current, lock))) {
          lockRoot = current;
          break;
        }
      }
    }
    const parent = dirname(current);
    if (current === boundary || parent === current) break;
    current = parent;
  }
  return lockRoot ?? boundary ?? start;
}

export interface ConfigurationCoverage {
  readonly fingerprint: string;
  /** Role-relative names only. Contents and environment values are never stored. */
  readonly files: readonly string[];
  readonly provenance: {
    readonly version: 1;
    readonly analyzer: string;
    readonly configuration: string;
    readonly dependencies: string;
    readonly files: Readonly<Record<string, string>>;
  };
}

export async function configurationCoverage(
  project: string,
  gitRoot: string | null,
  options: readonly string[],
  version: string,
): Promise<ConfigurationCoverage> {
  const app = await realpath(project);
  const git = gitRoot ? await realpath(gitRoot) : null;
  const workspace = await workspaceRoot(app, git);
  const locations = [
    ['app', app],
    ['workspace', workspace],
    ...(git ? [['git', git]] : []),
  ] as const;
  const seen = new Set<string>();
  const covered: string[] = [];
  const fileHashes: Record<string, string> = {};
  const hash = createHash('sha256').update(JSON.stringify([version, options]));
  const configuration = createHash('sha256');
  const dependencies = createHash('sha256');
  const analyzer = createHash('sha256').update(JSON.stringify(options)).digest('hex');
  for (const [role, directory] of locations) {
    if (!directory || seen.has(directory)) continue;
    seen.add(directory);
    for (const file of files) {
      const contents = await readOptional(join(directory, file));
      if (!contents) continue;
      const name = role + '/' + file;
      covered.push(name);
      fileHashes[name] = createHash('sha256').update(contents).digest('hex');
      const group =
        file === 'package.json' || locks.includes(file) || file === 'pnpm-workspace.yaml'
          ? dependencies
          : configuration;
      group
        .update(name + '\0')
        .update(contents)
        .update('\0');
      hash
        .update(name + '\0')
        .update(contents)
        .update('\0');
    }
  }
  return {
    fingerprint: hash.digest('hex'),
    files: covered,
    provenance: {
      version: 1,
      analyzer,
      configuration: configuration.digest('hex'),
      dependencies: dependencies.digest('hex'),
      files: fileHashes,
    },
  };
}
