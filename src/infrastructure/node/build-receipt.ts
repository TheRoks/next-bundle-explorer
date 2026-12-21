import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { CaptureSource } from '../../application/history.js';
import { record, parseJson } from '../formats/json.js';
import { configurationCoverage } from './configuration.js';
import { nativeCapture } from './capture.js';
import { exportSnapshot, resolveNext, snapshots } from './next.js';
import { projectGit } from './project-git.js';

interface BuildReceipt {
  readonly schemaVersion: 1;
  readonly commit: string;
  readonly nextVersion: string;
  readonly snapshot: string;
  readonly profile: string | null;
  readonly completedAt: string;
  readonly configuration: string;
  readonly outputDigest: string;
}

const safeSnapshot = (name: string) =>
  /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,150}$/.test(name) && !name.includes('..');
const receiptPath = (project: string) => join(project, '.bundle-explorer', 'build-receipt.json');

async function cleanCommit(project: string): Promise<string> {
  const [commit, status] = await Promise.all([
    projectGit(project, ['rev-parse', 'HEAD']),
    projectGit(project, ['status', '--porcelain', '--untracked-files=normal']),
  ]);
  if (!commit || !/^[a-f0-9]{40}$/.test(commit) || status === null || status !== '')
    throw new Error(
      'Verified builds require a clean Git checkout. Commit or ignore generated output and retry.',
    );
  return commit;
}

/** Hash names and contents without following symlinks outside the build output. */
async function treeDigest(
  root: string,
  hash: ReturnType<typeof createHash>,
  prefix = '',
): Promise<void> {
  const entries = (await readdir(join(root, prefix), { withFileTypes: true })).toSorted((a, b) =>
    a.name.localeCompare(b.name, 'en'),
  );
  for (const entry of entries) {
    const name = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) await treeDigest(root, hash, name);
    else if (entry.isFile()) {
      hash.update(name + '\0');
      for await (const part of createReadStream(join(root, name))) hash.update(part);
      hash.update('\0');
    } else throw new Error('Build output contains an unsupported file type: ' + name);
  }
}

async function outputDigest(project: string, dist: string, snapshot: string): Promise<string> {
  if (!safeSnapshot(snapshot)) throw new Error('Invalid analyzer snapshot name.');
  const root = resolve(project, dist);
  const hash = createHash('sha256');
  hash.update('BUILD_ID\0').update(await readFile(join(root, 'BUILD_ID')));
  hash.update('\0static\0');
  await treeDigest(join(root, 'static'), hash);
  hash.update('\0snapshot\0');
  await treeDigest(join(root, 'diagnostics/analyze/history', 'snapshot-' + snapshot), hash);
  return hash.digest('hex');
}

async function configuration(project: string, dist: string, version: string): Promise<string> {
  const root = await projectGit(project, ['rev-parse', '--show-toplevel']);
  return (await configurationCoverage(project, root, ['build', '--analyze', dist], version))
    .fingerprint;
}

/** Run the production build once and write a receipt for its exact outputs. */
export async function runVerifiedBuild(
  project: string,
  dist: string,
  profile?: string,
): Promise<BuildReceipt> {
  if (profile !== undefined && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(profile))
    throw new Error(
      'Build profile must be a short non-secret label using letters, numbers, dots, underscores or hyphens.',
    );
  const directory = join(project, '.bundle-explorer');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, '.gitignore'), '*\n', { flag: 'wx', mode: 0o600 }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error;
    },
  );
  const commit = await cleanCommit(project);
  const next = resolveNext(project);
  const config = await configuration(project, dist, next.version);
  const previous = new Set(
    (await snapshots(project, dist).catch(() => [])).map((item) => item.name),
  );
  // Invalidate any previous receipt before starting a new build.
  await rm(receiptPath(project), { force: true });
  await new Promise<void>((resolveBuild, reject) => {
    const child = spawn(process.execPath, [next.cli, 'build', '--analyze'], {
      cwd: project,
      stdio: 'inherit',
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    });
    child.once('error', reject);
    child.once('close', (code) =>
      code === 0
        ? resolveBuild()
        : reject(new Error('Analyzed production build failed (' + code + ').')),
    );
  });
  if (
    (await cleanCommit(project)) !== commit ||
    (await configuration(project, dist, next.version)) !== config
  )
    throw new Error('Source or configuration changed during the build. Run build run again.');
  const created = (await snapshots(project, dist)).filter((item) => !previous.has(item.name));
  const snapshot = created[0];
  if (
    created.length !== 1 ||
    !snapshot ||
    (snapshot.nextVersion && snapshot.nextVersion !== next.version)
  )
    throw new Error(
      'Cannot identify the new analyzer snapshot. Check --dist-dir and concurrent builds.',
    );
  const receipt: BuildReceipt = {
    schemaVersion: 1,
    commit,
    nextVersion: next.version,
    snapshot: snapshot.name,
    profile: profile ?? null,
    completedAt: new Date().toISOString(),
    configuration: config,
    outputDigest: await outputDigest(project, dist, snapshot.name),
  };
  const temporary = receiptPath(project) + '.tmp';
  await writeFile(temporary, JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 });
  await rename(temporary, receiptPath(project));
  return receipt;
}

/** Recheck source identity and every output before and after exporting the graph. */
export async function verifyBuild(project: string, dist: string): Promise<BuildReceipt> {
  let value: Record<string, unknown>;
  try {
    value = record(parseJson(await readFile(receiptPath(project), 'utf8')));
  } catch {
    throw new Error(
      'No readable build receipt. Run next-bundle-explorer build run after committing source.',
    );
  }
  if (
    value.schemaVersion !== 1 ||
    typeof value.commit !== 'string' ||
    typeof value.nextVersion !== 'string' ||
    typeof value.snapshot !== 'string' ||
    !safeSnapshot(value.snapshot) ||
    typeof value.configuration !== 'string' ||
    typeof value.outputDigest !== 'string' ||
    typeof value.completedAt !== 'string' ||
    !(value.profile === null || typeof value.profile === 'string')
  )
    throw new Error('Invalid build receipt. Run build run again.');
  const next = resolveNext(project);
  const [commit, config, list] = await Promise.all([
    cleanCommit(project),
    configuration(project, dist, next.version),
    snapshots(project, dist),
  ]);
  if (
    commit !== value.commit ||
    next.version !== value.nextVersion ||
    config !== value.configuration ||
    list[0]?.name !== value.snapshot
  )
    throw new Error(
      'Build receipt does not match the current checkout or analyzer snapshot. Run build run again.',
    );
  let digest: string;
  try {
    digest = await outputDigest(project, dist, value.snapshot);
  } catch {
    throw new Error('Build output is missing or unreadable. Run build run again.');
  }
  if (digest !== value.outputDigest)
    throw new Error('Build output changed after sealing. Run build run again.');
  return value as unknown as BuildReceipt;
}

export function verifiedCapture(project: string, dist: string): CaptureSource {
  const base = nativeCapture(project, dist, true, true);
  let receipt: BuildReceipt | undefined;
  return {
    async metadata() {
      receipt = await verifyBuild(project, dist);
      return {
        ...(await base.metadata()),
        buildOutput: 'verified-existing' as const,
        ...(receipt.profile ? { buildProfile: receipt.profile } : {}),
      };
    },
    async capture(metadata) {
      if (!receipt) throw new Error('Verify build receipt before capture.');
      const current = await verifyBuild(project, dist);
      if (current.outputDigest !== receipt.outputDigest || current.commit !== receipt.commit)
        throw new Error('Build receipt changed during capture.');
      const next = resolveNext(project);
      const item = (await snapshots(project, dist)).find(
        (entry) => entry.name === current.snapshot,
      );
      if (!item) throw new Error('Sealed snapshot is missing.');
      const build = await exportSnapshot({
        next,
        project,
        distDir: dist,
        snapshot: item,
        measureFiles: true,
      });
      const after = await verifyBuild(project, dist);
      if (after.outputDigest !== current.outputDigest || after.commit !== current.commit)
        throw new Error('Build output changed during capture.');
      return {
        ...build,
        name: new Date(metadata.createdAt).toISOString() + ' · ' + (metadata.branch ?? 'local'),
      };
    },
  };
}
