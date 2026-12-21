import { execFile } from 'node:child_process';
import { appendFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/bin/next-bundle-explorer.js', import.meta.url));

/** Run the CLI without shell interpolation. The report is written even when a budget fails. */
export async function runAction(
  env,
  run = async (args) => {
    try {
      const childEnv = { ...env };
      if (args[0] !== 'capture') {
        delete childEnv.GH_TOKEN;
        delete childEnv.GITHUB_TOKEN;
      }
      const result = await exec(process.execPath, [cli, ...args], {
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024,
        env: childEnv,
      });
      return { code: 0, stdout: result.stdout };
    } catch (error) {
      if (typeof error.code !== 'number') throw error;
      return { code: error.code, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
    }
  },
) {
  const project = resolve(env.EXPLORER_PROJECT || '.');
  const budget = env.EXPLORER_BUDGET;
  const fail = env.EXPLORER_FAIL_ON_BUDGET ?? 'true';
  if (!budget || !['true', 'false'].includes(fail) || !env.RUNNER_TEMP || !env.GITHUB_OUTPUT)
    throw new Error('A budget, runner environment and valid fail-on-budget are required.');
  if (Boolean(env.EXPLORER_BASELINE_RUN) !== Boolean(env.EXPLORER_BASELINE_COMMIT))
    throw new Error('Provide both baseline-run and baseline-commit.');
  const checked = async (args) => {
    const result = await run([...args, '--project', project]);
    if (result.code !== 0)
      throw new Error(result.stderr || result.stdout || 'Explorer command failed.');
    return result.stdout;
  };
  let baseline;
  if (env.EXPLORER_BASELINE_RUN) {
    const output = await checked([
      'capture',
      'fetch',
      '--repo',
      env.GITHUB_REPOSITORY,
      '--run',
      env.EXPLORER_BASELINE_RUN,
      '--commit',
      env.EXPLORER_BASELINE_COMMIT,
      '--workflow',
      env.EXPLORER_BASELINE_WORKFLOW || 'bundle-baseline.yml',
      '--branch',
      env.EXPLORER_BASELINE_BRANCH || 'main',
    ]);
    baseline = output.match(/Imported baseline capture: ([a-f0-9-]+)/)?.[1];
    if (!baseline) throw new Error('Could not identify imported baseline.');
  }
  const output = await checked(['analyze', '--capture-only']);
  const capture = output.match(/Saved capture: ([a-f0-9-]+)/)?.[1];
  if (!capture) throw new Error('Could not identify current capture.');
  const common = [
    '--capture',
    capture,
    '--budget',
    budget,
    ...(baseline ? ['--baseline', baseline] : []),
  ];
  const result = await run(['report', ...common, '--json', '--project', project]);
  if (![0, 1, 2].includes(result.code)) throw new Error(result.stderr || 'Budget report failed.');
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw new Error(result.stderr || 'Invalid budget report.');
  }
  const status = result.code === 0 ? 'passed' : result.code === 1 ? 'exceeded' : 'unavailable';
  const reportPath = join(env.RUNNER_TEMP, 'bundle-report.md');
  const budgetPath = join(env.RUNNER_TEMP, 'bundle-budget-results.json');
  const summary = await checked(['summary', ...common, '--format', 'pr']);
  await writeFile(reportPath, summary, { mode: 0o600 });
  await writeFile(budgetPath, JSON.stringify(report), { mode: 0o600 });
  await appendFile(
    env.GITHUB_OUTPUT,
    'report-path=' + reportPath + '\nbudget-path=' + budgetPath + '\nstatus=' + status + '\n',
  );
  return { status, failed: fail === 'true' && result.code !== 0 };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const result = await runAction(process.env);
    console.log('Bundle budget: ' + result.status);
    if (result.failed) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
