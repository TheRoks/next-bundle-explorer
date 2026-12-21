import { spawn } from 'node:child_process';
import { mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, normalize, relative, sep } from 'node:path';
import { captureBuild, type CapturedBuild } from '../../application/history.js';
import { buildProfile } from '../../domain/capture.js';
import { nativeCapture } from './capture.js';
import { workspaceRoot } from './configuration.js';
import { fileHistory } from './history.js';
import { projectGit } from './project-git.js';

export interface BranchComparisonOptions {
  readonly project: string;
  readonly ref: string;
  readonly dist: string;
  readonly profile?: string;
  readonly allowScripts?: boolean;
  readonly signal?: AbortSignal;
}

export interface BranchComparison {
  readonly reference: CapturedBuild;
  readonly current: CapturedBuild;
}

export interface InstallPlan {
  readonly command: 'pnpm' | 'npm';
  readonly args: readonly string[];
}

async function exists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT')
      return false;
    throw error;
  }
}

/** Install exactly the locked dependencies. Lifecycle scripts require explicit opt-in. */
export async function installPlan(root: string, allowScripts = false): Promise<InstallPlan> {
  const pnpm = await exists(join(root, 'pnpm-lock.yaml'));
  const npm = await exists(join(root, 'package-lock.json'));
  if (pnpm && npm)
    throw new Error(
      'Both pnpm and npm lockfiles exist at the workspace root. Resolve the ambiguity first.',
    );
  const scriptOptions = allowScripts ? [] : ['--ignore-scripts'];
  if (pnpm) return { command: 'pnpm', args: ['install', '--frozen-lockfile', ...scriptOptions] };
  if (npm) return { command: 'npm', args: ['ci', ...scriptOptions] };
  throw new Error(
    'No supported lockfile at the workspace root. Branch comparison requires pnpm-lock.yaml or package-lock.json.',
  );
}

async function install(root: string, allowScripts: boolean, signal?: AbortSignal): Promise<void> {
  const plan = await installPlan(root, allowScripts);
  console.log(
    'Installing reference dependencies with ' + plan.command + ' ' + plan.args.join(' ') + '…',
  );
  await new Promise<void>((resolve, reject) => {
    // Windows requires a shell for the fixed, trusted .cmd executable and arguments.
    const windows = process.platform === 'win32';
    const child = spawn(windows ? plan.command + '.cmd' : plan.command, [...plan.args], {
      cwd: root,
      stdio: 'inherit',
      shell: windows,
      ...(signal ? { signal } : {}),
    });
    let failure: Error | undefined;
    child.once('error', (error) => {
      failure = error;
    });
    child.once('close', (code, termination) => {
      if (failure) reject(failure);
      else if (code !== 0)
        reject(
          new Error('Reference dependency installation failed (' + (termination ?? code) + ').'),
        );
      else resolve();
    });
  });
}

function contained(root: string, path: string): string {
  const rel = relative(root, path);
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel))
    throw new Error('The selected project or workspace is outside the Git worktree.');
  return rel;
}

export interface ComparisonServices {
  readonly install: typeof install;
  readonly capture: typeof captureBuildAt;
}

async function captureBuildAt(
  project: string,
  options: BranchComparisonOptions,
  label: string,
): Promise<CapturedBuild> {
  return captureBuild(
    nativeCapture(project, options.dist, true, true, options.profile, options.signal),
    fileHistory(project),
    label,
  );
}

/** Build a detached checkout without changing the user's current branch or files. */
export async function compareBranches(
  options: BranchComparisonOptions,
  services: ComparisonServices = { install, capture: captureBuildAt },
): Promise<BranchComparison> {
  if (!options.ref.trim() || /[\0\r\n]/.test(options.ref))
    throw new Error('Provide a valid Git reference with --ref.');
  const dist = normalize(options.dist);
  if (isAbsolute(dist) || dist === '..' || dist.startsWith('..' + sep) || dist === '.')
    throw new Error('--dist-dir must be a directory inside the application for branch comparison.');
  if (options.profile !== undefined) buildProfile(options.profile);
  options.signal?.throwIfAborted();
  const project = await realpath(options.project);
  const rootValue = await projectGit(project, ['rev-parse', '--show-toplevel']);
  if (!rootValue)
    throw new Error('Branch comparison requires a Git checkout containing --project.');
  const root = await realpath(rootValue);
  const appPath = contained(root, project);
  const commit = await projectGit(root, [
    'rev-parse',
    '--verify',
    '--end-of-options',
    options.ref + '^{commit}',
  ]);
  if (!commit || !/^[a-f0-9]{40,64}$/.test(commit))
    throw new Error('Cannot resolve --ref to a local commit. Fetch the reference first if needed.');
  const temporary = await realpath(await mkdtemp(join(tmpdir(), 'next-bundle-explorer-')));
  const checkout = join(temporary, 'checkout');
  let registered = false;
  let reference: CapturedBuild | undefined;
  let failure: unknown;
  try {
    options.signal?.throwIfAborted();
    const added = await projectGit(root, ['worktree', 'add', '--detach', checkout, commit]);
    if (added === null) {
      const listing = await projectGit(root, ['worktree', 'list', '--porcelain', '-z']);
      registered = Boolean(listing?.split('\0').includes('worktree ' + checkout));
      throw new Error('Could not create the detached reference worktree.');
    }
    registered = true;
    const referenceProject = await realpath(join(checkout, appPath));
    contained(checkout, referenceProject);
    const workspace = await realpath(await workspaceRoot(referenceProject, checkout));
    contained(checkout, workspace);
    options.signal?.throwIfAborted();
    await services.install(workspace, options.allowScripts ?? false, options.signal);
    options.signal?.throwIfAborted();
    console.log('Capturing reference commit ' + commit.slice(0, 12) + '…');
    reference = await services.capture(
      referenceProject,
      options,
      'Reference ' + commit.slice(0, 12),
    );
    const [actual, status] = await Promise.all([
      projectGit(checkout, ['rev-parse', 'HEAD']),
      projectGit(checkout, ['status', '--porcelain', '--untracked-files=no']),
    ]);
    if (actual !== commit || status !== '')
      throw new Error(
        'The reference checkout changed during capture. Check build scripts and tracked files.',
      );
  } catch (error) {
    failure = error;
  } finally {
    if (registered) {
      const removed = await projectGit(root, ['worktree', 'remove', '--force', checkout]);
      if (removed === null) {
        const cleanup = new Error(
          'Could not remove temporary worktree ' +
            checkout +
            '. Remove it with git worktree remove --force.',
        );
        failure = failure
          ? new AggregateError([failure, cleanup], String(failure) + ' ' + cleanup.message)
          : cleanup;
      } else registered = false;
    }
    if (!registered) await rm(temporary, { recursive: true, force: true });
  }
  if (failure) throw failure;
  if (!reference) throw new Error('Reference capture was not produced.');
  options.signal?.throwIfAborted();
  console.log('Capturing the current working tree…');
  const current = await services.capture(project, options, 'Working tree');
  options.signal?.throwIfAborted();
  await fileHistory(project).save(reference);
  return { reference, current };
}
