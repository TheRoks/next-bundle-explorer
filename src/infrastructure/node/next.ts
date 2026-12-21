import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { compatibilityMessage, nextCompatibility } from '../../domain/next-compatibility.js';
import type { Build } from '../../domain/bundle.js';
import type { Snapshot, SnapshotSource } from '../../application/snapshots.js';
import { bytes, errorMessage, optionalString, parseJson, record } from '../formats/json.js';
import { parseGraph } from '../formats/turbopack/project.js';
import { measureEmittedFiles } from './emitted-files.js';

export interface NextInstallation {
  version: string;
  cli: string;
}
interface ExportOptions {
  next: NextInstallation;
  project: string;
  distDir: string;
  snapshot: Snapshot;
  route?: string | undefined;
  measureFiles?: boolean | undefined;
  signal?: AbortSignal | undefined;
}
export function resolveNext(project: string): NextInstallation {
  const require = createRequire(join(project, 'package.json'));
  let manifest;
  try {
    manifest = require.resolve('next/package.json');
  } catch {
    throw new Error(
      'Next.js was not found from ' + project + '. Run from a Next.js app or pass --project.',
    );
  }
  const data: unknown = require(manifest);
  const { version, bin } = record(data);
  const command = typeof bin === 'string' ? bin : record(bin).next;
  const compatibility = nextCompatibility(version);
  if (!compatibility.supported) throw new Error(compatibilityMessage(version));
  if (typeof command !== 'string')
    throw new Error('Next.js executable was not found in the installed package.');
  return { version: compatibility.version, cli: resolve(dirname(manifest), command) };
}

export async function snapshots(project: string, distDir: string): Promise<Snapshot[]> {
  const history = resolve(project, distDir, 'diagnostics/analyze/history/history.json');
  let data: unknown;
  try {
    data = parseJson(await readFile(history, 'utf8'));
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      throw new Error(
        'No analyzer snapshots found at ' +
          history +
          '. Run "pnpm exec next analyze --output --snapshot before" in the app first. Set --dist-dir for a custom distDir.',
        { cause: error },
      );
    }
    throw new Error('Cannot read analyzer history: ' + errorMessage(error), { cause: error });
  }
  const entries = record(data).snapshots;
  if (!Array.isArray(entries) || !entries.length)
    throw new Error('Analyzer history has no readable snapshots.');
  return entries.map((value) => {
    const item = record(value);
    const name = optionalString(item.name);
    if (!name) throw new Error('Analyzer history has an invalid snapshot name.');
    const nextVersion = optionalString(item.nextVersion);
    const createdAt = optionalString(item.createdAt);
    const routeCount = bytes(item.routeCount);
    return {
      name,
      ...(nextVersion ? { nextVersion } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(routeCount !== null ? { routeCount } : {}),
    };
  });
}

export function createSnapshotSource(project: string, distDir: string): SnapshotSource {
  const next = resolveNext(project);
  return {
    version: next.version,
    list: () => snapshots(project, distDir),
    export: (snapshot, route) => exportSnapshot({ next, project, distDir, snapshot, route }),
  };
}

export async function exportSnapshot({
  next,
  project,
  distDir,
  snapshot,
  route,
  measureFiles = true,
  signal,
}: ExportOptions): Promise<Build> {
  const args = [next.cli, 'analyze', 'export', '--dist-dir', distDir, '--snapshot', snapshot.name];
  if (route) args.push('--route', route);
  const child = spawn(process.execPath, args, {
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    ...(signal ? { signal } : {}),
  });
  const result = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolveResult, reject) => {
      child.once('error', reject);
      child.once('close', (code, termination) => resolveResult({ code, signal: termination }));
    },
  );
  // Attach a rejection handler immediately while the stdout stream is consumed.
  result.catch(() => {});
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-16000);
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const records: unknown[] = [];
  let lineNumber = 0;
  try {
    for await (const line of lines) {
      lineNumber++;
      if (!line.trim()) continue;
      try {
        records.push(parseJson(line));
      } catch {
        throw new Error(
          'Invalid analyzer JSONL at line ' + lineNumber + ' in "' + snapshot.name + '".',
        );
      }
    }
    const { code, signal: termination } = await result;
    if (code !== 0)
      throw new Error(
        'Next.js export failed for "' +
          snapshot.name +
          '" (' +
          (termination ?? code) +
          '). ' +
          stderr.trim(),
      );
    const build = parseGraph(records);
    // Analyze's _next directory contains the analyzer UI, not the application.
    // Only the latest snapshot may be matched against the app's local build output.
    const latest = (await snapshots(project, distDir).catch(() => []))[0];
    const measured =
      measureFiles && latest?.name === snapshot.name
        ? await measureEmittedFiles(build, resolve(project, distDir))
        : build;
    const stillLatest = (await snapshots(project, distDir).catch(() => []))[0];
    const resultBuild = stillLatest?.name === snapshot.name ? measured : build;
    return {
      ...resultBuild,
      name: snapshot.name,
      nextVersion: snapshot.nextVersion ?? next.version,
    };
  } catch (error) {
    child.kill();
    await result.catch(() => {});
    throw error;
  } finally {
    lines.close();
  }
}
