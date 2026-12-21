import { execFile } from 'node:child_process';
import { lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { HistoryStore } from '../../application/history.js';
import { parseJson, record } from '../formats/json.js';
import { decodePortableCapture, importCapture } from './portable-capture.js';

const exec = promisify(execFile);
export interface BaselineArtifact {
  readonly repository: string;
  readonly run: string;
  readonly commit: string;
  readonly workflow: string;
  readonly branch: string;
  readonly artifact: string;
}
export type GhRunner = (args: readonly string[]) => Promise<string>;
const runGh: GhRunner = async (args) =>
  (await exec('gh', [...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })).stdout;

function apiFailure(error: unknown, stage: string): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/HTTP 401|HTTP 403|Resource not accessible|authentication|not logged/i.test(message))
    return new Error(
      'Cannot access baseline ' + stage + '. Grant actions: read and check GitHub authentication.',
      { cause: error },
    );
  if (/HTTP 404|not found/i.test(message))
    return new Error(
      'Baseline ' +
        stage +
        ' was not found or is inaccessible. Check the run, repository and actions: read permission.',
      { cause: error },
    );
  return new Error('Cannot retrieve baseline ' + stage + '. Check GitHub access and retry.', {
    cause: error,
  });
}

/** Import a baseline only from a successful push on the expected branch and workflow. */
export async function fetchBaseline(
  history: HistoryStore,
  options: BaselineArtifact,
  gh: GhRunner = runGh,
): Promise<string> {
  const { repository, run, commit, workflow, branch, artifact } = options;
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
    !/^[1-9]\d*$/.test(run) ||
    !/^[a-f0-9]{40}$/.test(commit) ||
    !/^[\w.-]+\.ya?ml$/.test(workflow) ||
    !branch ||
    !/^[\w.-]+$/.test(artifact)
  )
    throw new Error('Invalid baseline artifact identity.');
  const expected = 'workflow ' + workflow + ', branch ' + branch + ', commit ' + commit;
  let info;
  try {
    info = record(parseJson(await gh(['api', 'repos/' + repository + '/actions/runs/' + run])));
  } catch (error) {
    throw apiFailure(error, 'run (' + expected + ')');
  }
  if (
    info.event !== 'push' ||
    info.conclusion !== 'success' ||
    info.head_sha !== commit ||
    info.head_branch !== branch ||
    info.path !== '.github/workflows/' + workflow
  )
    throw new Error(
      'Baseline run must be a successful push for the expected commit, branch and workflow. Expected ' +
        expected +
        '.',
    );
  const directory = await mkdtemp(join(tmpdir(), 'explorer-baseline-'));
  try {
    let artifacts;
    try {
      const pages = parseJson(
        await gh([
          'api',
          '--paginate',
          '--slurp',
          'repos/' + repository + '/actions/runs/' + run + '/artifacts?per_page=100',
        ]),
      );
      if (!Array.isArray(pages)) throw new Error('Invalid artifact response.');
      artifacts = pages.flatMap((page) => {
        const entries = record(page).artifacts;
        return Array.isArray(entries) ? entries.map(record) : [];
      });
    } catch (error) {
      throw apiFailure(error, 'artifacts (' + expected + ')');
    }
    const matches = artifacts.filter((entry) => entry.name === artifact);
    if (!matches.length)
      throw new Error(
        'Baseline artifact ' +
          artifact +
          ' is missing for ' +
          expected +
          '. Run the baseline workflow for that commit and upload the artifact.',
      );
    if (matches.every((entry) => entry.expired === true))
      throw new Error(
        'Baseline artifact ' +
          artifact +
          ' expired for ' +
          expected +
          '. Re-run the baseline workflow.',
      );
    if (matches.filter((entry) => entry.expired === false).length !== 1)
      throw new Error(
        'Baseline artifact identity is ambiguous for ' + expected + '. Remove duplicate artifacts.',
      );
    try {
      await gh([
        'run',
        'download',
        run,
        '--repo',
        repository,
        '--name',
        artifact,
        '--dir',
        directory,
      ]);
    } catch (error) {
      throw apiFailure(error, 'download (' + expected + ')');
    }
    const file = join(directory, 'baseline.json');
    const fileInfo = await lstat(file);
    if (!fileInfo.isFile() || fileInfo.size > 180 * 1024 * 1024)
      throw new Error('Invalid baseline archive.');
    const capture = decodePortableCapture(parseJson(await readFile(file, 'utf8')));
    if (capture.metadata.commit !== commit || capture.metadata.dirty !== false)
      throw new Error('Baseline capture must record the expected clean commit.');
    return await importCapture(history, file);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export interface BaselineLookup {
  readonly repository: string;
  readonly commit: string;
  readonly workflow: string;
  readonly branch: string;
  readonly waitSeconds: number;
}

/** Find a successful push for the exact base SHA, waiting only within the given bound. */
export async function resolveBaselineRun(
  options: BaselineLookup,
  gh: GhRunner = runGh,
  clock = {
    now: Date.now,
    sleep: (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
  },
): Promise<string> {
  const { repository, commit, workflow, branch, waitSeconds } = options;
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
    !/^[a-f0-9]{40}$/.test(commit) ||
    !/^[\w.-]+\.ya?ml$/.test(workflow) ||
    !branch ||
    !Number.isSafeInteger(waitSeconds) ||
    waitSeconds < 0 ||
    waitSeconds > 300
  )
    throw new Error('Invalid baseline lookup. Wait must be between 0 and 300 seconds.');
  const deadline = clock.now() + waitSeconds * 1000;
  for (;;) {
    let response: Record<string, unknown>;
    try {
      response = record(
        parseJson(
          await gh([
            'api',
            '--method',
            'GET',
            'repos/' + repository + '/actions/workflows/' + workflow + '/runs',
            '-f',
            'event=push',
            '-f',
            'head_sha=' + commit,
            '-f',
            'per_page=100',
          ]),
        ),
      );
    } catch (error) {
      throw apiFailure(error, 'workflow lookup');
    }
    const runs = Array.isArray(response.workflow_runs) ? response.workflow_runs.map(record) : [];
    const matching = runs.filter(
      (run) =>
        run.event === 'push' &&
        run.head_sha === commit &&
        run.head_branch === branch &&
        run.path === '.github/workflows/' + workflow,
    );
    const success = matching.find(
      (run) => run.conclusion === 'success' && Number.isSafeInteger(run.id) && Number(run.id) > 0,
    );
    if (success) return String(success.id);
    const remaining = deadline - clock.now();
    if (remaining <= 0)
      throw new Error(
        'No successful baseline for ' +
          workflow +
          ' on ' +
          branch +
          ' at ' +
          commit +
          '. Wait for its push workflow, then rerun the PR workflow.',
      );
    await clock.sleep(Math.min(5000, remaining));
  }
}
