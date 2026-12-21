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
  const info = record(parseJson(await gh(['api', 'repos/' + repository + '/actions/runs/' + run])));
  if (
    info.event !== 'push' ||
    info.conclusion !== 'success' ||
    info.head_sha !== commit ||
    info.head_branch !== branch ||
    info.path !== '.github/workflows/' + workflow
  )
    throw new Error(
      'Baseline run must be a successful push for the expected commit, branch and workflow.',
    );
  const directory = await mkdtemp(join(tmpdir(), 'explorer-baseline-'));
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
