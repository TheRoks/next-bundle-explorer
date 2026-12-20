import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Build } from '../ui/types.js';
import { parseGraph } from '../ui/model.js';

export interface Snapshot {
  name: string;
  nextVersion?: string;
  createdAt?: string;
  routeCount?: number;
}
export interface NextInstallation {
  version: string;
  cli: string;
}
interface ExportOptions {
  next: NextInstallation;
  project: string;
  distDir: string;
  snapshot: Snapshot;
  route?: string;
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
  const { version, bin } = require(manifest) as { version: string; bin: string | { next: string } };
  if (!/^16\.5\.\d+$/.test(version)) {
    throw new Error('Expected stable Next.js 16.5.x in the selected app; found ' + version + '.');
  }
  return { version, cli: resolve(dirname(manifest), typeof bin === 'string' ? bin : bin.next) };
}

export async function snapshots(project: string, distDir: string): Promise<Snapshot[]> {
  const history = resolve(project, distDir, 'diagnostics/analyze/history/history.json');
  let data: { snapshots?: Snapshot[] };
  try {
    data = JSON.parse(await readFile(history, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(
        'No analyzer snapshots found at ' +
          history +
          '. Run "pnpm exec next analyze --output --snapshot before" in the app first. Set --dist-dir for a custom distDir.',
      );
    }
    throw new Error(
      'Cannot read analyzer history: ' + (error instanceof Error ? error.message : String(error)),
    );
  }
  if (
    !Array.isArray(data.snapshots) ||
    !data.snapshots.length ||
    data.snapshots.some((item) => typeof item?.name !== 'string')
  ) {
    throw new Error('Analyzer history has no readable snapshots.');
  }
  return data.snapshots;
}

export function selectSnapshots(history: Snapshot[], names: string[]): Snapshot[] {
  const requested = names.length
    ? names
    : history
        .slice(0, 2)
        .reverse()
        .map((item) => item.name);
  if (new Set(requested).size !== requested.length)
    throw new Error('Snapshot names must be distinct.');
  return requested.map((name) => {
    const snapshot = history.find((item) => item.name === name);
    if (!snapshot)
      throw new Error(
        'Snapshot "' +
          name +
          '" was not found. Available: ' +
          history.map((item) => item.name).join(', '),
      );
    return snapshot;
  });
}

export async function exportSnapshot({
  next,
  project,
  distDir,
  snapshot,
  route,
}: ExportOptions): Promise<Build> {
  const args = [next.cli, 'analyze', 'export', '--dist-dir', distDir, '--snapshot', snapshot.name];
  if (route) args.push('--route', route);
  const child = spawn(process.execPath, args, {
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
  });
  const result = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolveResult, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolveResult({ code, signal }));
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
        records.push(JSON.parse(line));
      } catch {
        throw new Error(
          'Invalid analyzer JSONL at line ' + lineNumber + ' in "' + snapshot.name + '".',
        );
      }
    }
    const { code, signal } = await result;
    if (code !== 0)
      throw new Error(
        'Next.js export failed for "' +
          snapshot.name +
          '" (' +
          (signal ?? code) +
          '). ' +
          stderr.trim(),
      );
    const build = parseGraph(records);
    return { ...build, name: snapshot.name, nextVersion: snapshot.nextVersion ?? next.version };
  } catch (error) {
    child.kill();
    await result.catch(() => {});
    throw error;
  } finally {
    lines.close();
  }
}
