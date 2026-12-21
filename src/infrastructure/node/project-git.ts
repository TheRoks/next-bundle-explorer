import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

// Git exports these variables to hooks and subprocesses. They can redirect Git
// even when cwd points at another repository. Keep normal user Git configuration.
const repositoryVariables = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_COMMON_DIR',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_PREFIX',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_GRAFT_FILE',
  'GIT_SHALLOW_FILE',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_REPLACE_REF_BASE',
  'GIT_INTERNAL_SUPER_PREFIX',
] as const;

/** Run Git in the selected application without inheriting another repository's context. */
export async function projectGit(
  project: string,
  args: readonly string[],
  environment: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const env = { ...environment };
  for (const key of repositoryVariables) delete env[key];
  try {
    return (
      await exec('git', [...args], {
        cwd: project,
        env,
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024,
      })
    ).stdout.trim();
  } catch {
    return null;
  }
}
