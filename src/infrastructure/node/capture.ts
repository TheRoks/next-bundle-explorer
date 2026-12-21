import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { buildProfile } from '../../domain/capture.js';
import type { CaptureSource } from '../../application/history.js';
import { analyzerOutput } from './analyzer-output.js';
import { resolveNext, exportSnapshot, snapshots, type NextInstallation } from './next.js';
import { configurationCoverage } from './configuration.js';
import { projectGit } from './project-git.js';
import { inspectBuildOutput } from './build-diagnostics.js';
import { record, parseJson, optionalString } from '../formats/json.js';

export function nativeCapture(
  project: string,
  distDir: string,
  build = false,
  requireMatchingBuild = false,
  profile?: string,
  signal?: AbortSignal,
): CaptureSource {
  if (profile !== undefined) buildProfile(profile);
  let installation: NextInstallation | undefined;
  const nextInstallation = () => (installation ??= resolveNext(project));
  const analyzerOptions = build ? ['build', '--analyze'] : ['--output'];
  return {
    async metadata() {
      const next = nextInstallation();
      const manifest = record(parseJson(await readFile(join(project, 'package.json'), 'utf8')));
      const [branch, commit, status, root] = await Promise.all([
        projectGit(project, ['rev-parse', '--abbrev-ref', 'HEAD']),
        projectGit(project, ['rev-parse', 'HEAD']),
        projectGit(project, ['status', '--porcelain', '--untracked-files=normal']),
        projectGit(project, ['rev-parse', '--show-toplevel']),
      ]);
      const coverage = await configurationCoverage(
        project,
        root,
        [...analyzerOptions, distDir],
        next.version,
      );
      const output = await inspectBuildOutput(project, distDir);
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
        provenance: coverage.provenance,
        ...(profile ? { buildProfile: profile } : {}),
        buildOutput: build
          ? 'same-command'
          : output.buildId && output.staticFiles
            ? 'unverified'
            : 'missing',
      };
    },
    async capture(metadata) {
      const next = nextInstallation();
      const name = 'explorer-' + metadata.id;
      const previous = build
        ? new Set((await snapshots(project, distDir).catch(() => [])).map((s) => s.name))
        : null;
      await new Promise<void>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          build
            ? [next.cli, 'build', '--analyze']
            : [next.cli, 'analyze', ...analyzerOptions, '--snapshot', name],
          {
            cwd: project,
            stdio: ['inherit', 'pipe', 'pipe'],
            env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
            ...(signal ? { signal } : {}),
          },
        );
        child.stdout.pipe(analyzerOutput()).pipe(process.stdout, { end: false });
        child.stderr.pipe(analyzerOutput()).pipe(process.stderr, { end: false });
        let spawnError: Error | undefined;
        child.once('error', (error) => {
          spawnError = error;
        });
        child.once('close', (code, termination) =>
          spawnError
            ? reject(spawnError)
            : code === 0
              ? resolve()
              : reject(
                  new Error(
                    'Next.js ' +
                      (build ? 'build --analyze' : 'analyze') +
                      ' failed (' +
                      (termination ?? code) +
                      ').',
                  ),
                ),
        );
      });
      const created = build
        ? (await snapshots(project, distDir)).filter((item) => !previous?.has(item.name))
        : [];
      if (build && created.length !== 1)
        throw new Error(
          'Cannot identify the analyzed production build. Check --dist-dir and avoid concurrent builds.',
        );
      const snapshot = build ? created[0] : { name, nextVersion: next.version };
      if (!snapshot)
        throw new Error(
          'The production build did not create a new analyzer snapshot in ' +
            distDir +
            '. Check --dist-dir.',
        );
      if (build) {
        const output = await inspectBuildOutput(project, distDir);
        if (!output.buildId || !output.staticFiles)
          throw new Error(
            'The analyzed build did not produce production output in ' +
              distDir +
              '. Check --dist-dir.',
          );
      }
      const result = await exportSnapshot({
        next,
        project,
        distDir,
        snapshot,
        measureFiles: build || !requireMatchingBuild,
        ...(signal ? { signal } : {}),
      });
      return {
        ...result,
        name:
          new Date(metadata.createdAt).toISOString() +
          ' · ' +
          (metadata.branch ?? 'local') +
          (metadata.dirty ? ' (working tree)' : ''),
      };
    },
  };
}
