import { execFile } from 'node:child_process';
import { appendFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createCiBudget, producerVersion } from './ci-contract.mjs';

const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../dist/bin/next-bundle-explorer.js', import.meta.url));

const policy = (value, fallback) => {
  const selected = value || fallback;
  if (!['true', 'false'].includes(selected))
    throw new Error('Budget policy must be true or false.');
  return selected === 'true';
};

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
  const defaultFail = env.EXPLORER_FAIL_ON_BUDGET || 'true';
  const failExceeded = policy(env.EXPLORER_FAIL_ON_EXCEEDED, defaultFail);
  const failUnavailable = policy(env.EXPLORER_FAIL_ON_UNAVAILABLE, defaultFail);
  if (!budget || !env.RUNNER_TEMP || !env.GITHUB_OUTPUT)
    throw new Error('A budget and runner environment are required.');
  if (env.EXPLORER_BASELINE_RUN && !env.EXPLORER_BASELINE_COMMIT)
    throw new Error('Provide baseline-commit with baseline-run.');
  if (
    !/^\d+$/.test(env.EXPLORER_BASELINE_WAIT || '0') ||
    Number(env.EXPLORER_BASELINE_WAIT || 0) > 300
  )
    throw new Error('baseline-wait must be between 0 and 300 seconds.');
  const checked = async (args) => {
    const result = await run([...args, '--project', project]);
    if (result.code !== 0)
      throw new Error(result.stderr || result.stdout || 'Explorer command failed.');
    return result.stdout;
  };
  let baseline;
  if (env.EXPLORER_BASELINE_COMMIT) {
    try {
      const output = await checked([
        'capture',
        'fetch',
        '--repo',
        env.GITHUB_REPOSITORY,
        ...(env.EXPLORER_BASELINE_RUN
          ? ['--run', env.EXPLORER_BASELINE_RUN]
          : ['--baseline-wait', env.EXPLORER_BASELINE_WAIT || '0']),
        '--commit',
        env.EXPLORER_BASELINE_COMMIT,
        '--workflow',
        env.EXPLORER_BASELINE_WORKFLOW || 'bundle-baseline.yml',
        '--branch',
        env.EXPLORER_BASELINE_BRANCH || 'main',
      ]);
      baseline = output.match(/Imported baseline capture: ([a-f0-9-]+)/)?.[1];
      if (!baseline) throw new Error('Could not identify imported baseline.');
    } catch (error) {
      const message =
        'Baseline unavailable. Absolute checks will still run. Rerun this PR workflow after the exact base baseline completes. ' +
        (error instanceof Error ? error.message : String(error));
      console.warn(message);
      if (env.GITHUB_STEP_SUMMARY)
        await appendFile(
          env.GITHUB_STEP_SUMMARY,
          '### Baseline unavailable\n\n' + message.replace(/[\r\n]+/g, ' ') + '\n\n',
        );
    }
  }
  const build = policy(env.EXPLORER_BUILD, 'false');
  const fromBuild = policy(env.EXPLORER_FROM_BUILD, 'false');
  if (build && fromBuild) throw new Error('Choose build or from-build, not both.');
  const output = await checked([
    'analyze',
    '--capture-only',
    ...(build ? ['--build', '--require-matching-build'] : []),
    ...(fromBuild ? ['--from-build', '--require-matching-build'] : []),
  ]);
  const capture = output.match(/Saved capture: ([a-f0-9-]+)/)?.[1];
  if (!capture) throw new Error('Could not identify current capture.');
  const common = [
    '--capture',
    capture,
    '--budget',
    budget,
    ...(baseline ? ['--baseline', baseline] : ['--no-reference']),
  ];
  const result = await run(['report', ...common, '--json', '--project', project]);
  if (![0, 1, 2].includes(result.code)) throw new Error(result.stderr || 'Budget report failed.');
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw new Error(result.stderr || 'Invalid budget report.');
  }
  const counts = { passed: 0, exceeded: 0, unavailable: 0 };
  if (!Array.isArray(report.results)) throw new Error('Invalid budget results.');
  for (const entry of report.results) {
    if (!Array.isArray(entry.checks)) throw new Error('Invalid budget checks.');
    for (const check of entry.checks) {
      if (!['pass', 'exceeded', 'unavailable'].includes(check.status))
        throw new Error('Invalid budget check status.');
      counts[check.status === 'pass' ? 'passed' : check.status]++;
    }
  }
  if (!counts.passed && !counts.exceeded && !counts.unavailable) counts.unavailable++;
  const status =
    counts.exceeded && counts.unavailable
      ? 'mixed'
      : counts.exceeded
        ? 'exceeded'
        : counts.unavailable
          ? 'unavailable'
          : 'passed';

  const reportPath = join(env.RUNNER_TEMP, 'bundle-report.md');
  const budgetPath = join(env.RUNNER_TEMP, 'bundle-budget-results.json');
  const summary = await checked(['summary', ...common, '--format', 'pr']);
  await writeFile(reportPath, summary, { mode: 0o600 });
  const artifact = createCiBudget(report, await producerVersion());
  await writeFile(budgetPath, JSON.stringify(artifact), { mode: 0o600 });
  await appendFile(
    env.GITHUB_OUTPUT,
    'report-path=' +
      reportPath +
      '\nbudget-path=' +
      budgetPath +
      '\nstatus=' +
      status +
      '\npassed-count=' +
      counts.passed +
      '\nexceeded-count=' +
      counts.exceeded +
      '\nunavailable-count=' +
      counts.unavailable +
      '\n',
  );
  if (env.GITHUB_STEP_SUMMARY)
    await appendFile(
      env.GITHUB_STEP_SUMMARY,
      '### Bundle budget checks\n\n' +
        'Passed: ' +
        counts.passed +
        ' · Exceeded: ' +
        counts.exceeded +
        ' · Unavailable: ' +
        counts.unavailable +
        '\n\n',
    );
  return {
    status,
    failed: Boolean((failExceeded && counts.exceeded) || (failUnavailable && counts.unavailable)),
  };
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
