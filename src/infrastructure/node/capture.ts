import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import type { CaptureSource } from '../../application/history.js';
import { analyzerOutput } from './analyzer-output.js';
import { resolveNext, exportSnapshot, type NextInstallation } from './next.js';
import { configurationCoverage } from './configuration.js';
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

export function nativeCapture(project: string, distDir: string): CaptureSource {
  let installation: NextInstallation | undefined;
  const nextInstallation = () => (installation ??= resolveNext(project));
  const analyzerOptions = ['--output'];
  return {
    async metadata() {
      const next = nextInstallation();
      const manifest = record(parseJson(await readFile(join(project, 'package.json'), 'utf8')));
      const [branch, commit, status, root] = await Promise.all([
        git(project, ['rev-parse', '--abbrev-ref', 'HEAD']),
        git(project, ['rev-parse', 'HEAD']),
        git(project, ['status', '--porcelain', '--untracked-files=normal']),
        git(project, ['rev-parse', '--show-toplevel']),
      ]);
      const coverage = await configurationCoverage(
        project,
        root,
        [...analyzerOptions, distDir],
        next.version,
      );
      return {
        id: randomUUID(),
        app: optionalString(manifest.name) ?? basename(project),
        createdAt: new Date().toISOString(),
        nextVersion: next.version,
        branch,
        commit,
        dirty: status === null ? null : Boolean(status),
        analyzerOptions,
        configurationFingerprint: coverage.fingerprint,
        configurationFiles: coverage.files,
      };
    },
    async capture(metadata) {
      const next = nextInstallation();
      const name = 'explorer-' + metadata.id;
      await new Promise<void>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [next.cli, 'analyze', ...analyzerOptions, '--snapshot', name],
          {
            cwd: project,
            stdio: ['inherit', 'pipe', 'pipe'],
            env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
          },
        );
        child.stdout.pipe(analyzerOutput()).pipe(process.stdout, { end: false });
        child.stderr.pipe(analyzerOutput()).pipe(process.stderr, { end: false });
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
