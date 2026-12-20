import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import type { CaptureSource } from '../../application/history.js';
import { resolveNext, exportSnapshot } from './next.js';
import { record, parseJson, optionalString } from '../formats/json.js';

const exec = promisify(execFile);
async function git(project: string, args: string[]): Promise<string | null> {
  try {
    return (
      await exec('git', args, { cwd: project, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
    ).stdout.trim();
  } catch {
    return null;
  }
}

async function configurationFingerprint(
  project: string,
  options: readonly string[],
  version: string,
): Promise<string> {
  const hash = createHash('sha256');
  hash.update(JSON.stringify([version, options]));
  const root = await git(project, ['rev-parse', '--show-toplevel']);
  const files = [
    'package.json',
    'next.config.js',
    'next.config.mjs',
    'next.config.ts',
    'next.config.mts',
    'tsconfig.json',
    'project.json',
    'pnpm-workspace.yaml',
    'pnpm-lock.yaml',
    'package-lock.json',
    'yarn.lock',
    'nx.json',
  ];
  for (const [label, directory] of [
    ['app', project],
    ['workspace', root],
  ] as const) {
    if (!directory || (label === 'workspace' && directory === project)) continue;
    for (const file of files) {
      try {
        const data = await readFile(join(directory, file));
        hash.update(label + '/' + file + '\0');
        hash.update(data);
        hash.update('\0');
      } catch (error) {
        if (
          typeof error !== 'object' ||
          error === null ||
          !('code' in error) ||
          error.code !== 'ENOENT'
        )
          throw error;
      }
    }
  }
  return hash.digest('hex');
}

export function nativeCapture(project: string, distDir: string): CaptureSource {
  const next = resolveNext(project);
  const analyzerOptions = ['--output'];
  return {
    async metadata() {
      const manifest = record(parseJson(await readFile(join(project, 'package.json'), 'utf8')));
      const [branch, commit, status, fingerprint] = await Promise.all([
        git(project, ['rev-parse', '--abbrev-ref', 'HEAD']),
        git(project, ['rev-parse', 'HEAD']),
        git(project, ['status', '--porcelain', '--untracked-files=normal']),
        configurationFingerprint(project, [...analyzerOptions, distDir], next.version),
      ]);
      return {
        id: randomUUID(),
        app: optionalString(manifest.name) ?? basename(project),
        createdAt: new Date().toISOString(),
        nextVersion: next.version,
        branch,
        commit,
        dirty: status === null ? null : Boolean(status),
        analyzerOptions,
        configurationFingerprint: fingerprint,
      };
    },
    async capture(metadata) {
      const name = 'explorer-' + metadata.id;
      await new Promise<void>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [next.cli, 'analyze', ...analyzerOptions, '--snapshot', name],
          {
            cwd: project,
            stdio: 'inherit',
            env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
          },
        );
        child.once('error', reject);
        child.once('close', (code, signal) =>
          code === 0
            ? resolve()
            : reject(new Error('Next.js analyze failed (' + (signal ?? code) + ').')),
        );
      });
      const build = await exportSnapshot({
        next,
        project,
        distDir,
        snapshot: { name, nextVersion: next.version },
      });
      return {
        ...build,
        name:
          new Date(metadata.createdAt).toISOString() +
          ' · ' +
          (metadata.branch ?? 'local') +
          (metadata.dirty ? ' (working tree)' : ''),
      };
    },
  };
}
