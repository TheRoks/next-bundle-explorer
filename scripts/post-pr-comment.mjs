import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { producerVersion, validateCiBudget } from './ci-contract.mjs';

const exec = promisify(execFile);
const gh = async (args) => (await exec('gh', args, { maxBuffer: 8 * 1024 * 1024 })).stdout;
const marker = '<!-- next-bundle-explorer:report -->';

/** Render only bounded numeric fields from an untrusted budget artifact. */
export function commentFromBudget(value, runUrl, discloseRoutes = false, expectedProducer) {
  validateCiBudget(value, expectedProducer);
  if (!value || !Array.isArray(value.results) || value.results.length > 500)
    throw new Error('Invalid budget results.');
  const rows = [];
  let failed = 0,
    unavailable = 0;
  for (const result of value.results) {
    if (!result || !Array.isArray(result.checks) || result.checks.length > 2)
      throw new Error('Invalid budget checks.');
    const id = /^B[0-9]{3,6}$/.test(result.routeId ?? '') ? result.routeId : null;
    if (!id) throw new Error('Invalid route identifier.');
    const route = result.rule?.route;
    const label =
      id +
      (discloseRoutes && typeof route === 'string' && /^\/[a-zA-Z0-9/._()[\]-]{0,159}$/.test(route)
        ? ' \x60' + route + '\x60'
        : '');
    for (const check of result.checks) {
      if (
        !check ||
        !['absolute', 'increase'].includes(check.kind) ||
        !['pass', 'exceeded', 'unavailable'].includes(check.status) ||
        !Number.isSafeInteger(check.limit) ||
        check.limit < 0 ||
        (check.actual !== null && !Number.isSafeInteger(check.actual))
      )
        throw new Error('Invalid budget check.');
      if (check.status === 'exceeded') failed++;
      if (check.status === 'unavailable') unavailable++;
      rows.push(
        '| ' +
          label +
          ' | ' +
          check.kind +
          ' | ' +
          (check.actual ?? 'unknown') +
          ' | ' +
          check.limit +
          ' | ' +
          check.status +
          ' |',
      );
    }
  }
  if (!rows.length) throw new Error('No budget checks.');
  return [
    marker,
    '## Next.js bundle analysis',
    '',
    failed ? '**Budget exceeded**' : unavailable ? '**Checks unavailable**' : '**Budgets passed**',
    '',
    '<details><summary>Budget checks in bytes</summary>',
    '',
    '| Route | Check | Actual | Limit | Result |',
    '| --- | --- | ---: | ---: | --- |',
    ...rows,
    '',
    '</details>',
    '',
    '[Workflow run](' + runUrl + ')',
    '',
  ].join('\n');
}

async function main() {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const run = event.workflow_run;
  const repo = process.env.GITHUB_REPOSITORY;
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') ||
    !run ||
    run.event !== 'pull_request' ||
    run.path !== '.github/workflows/bundle-pr.yml' ||
    !['success', 'failure'].includes(run.conclusion) ||
    !/^[a-f0-9]{40}$/.test(run.head_sha) ||
    !Number.isSafeInteger(run.id) ||
    !Array.isArray(run.pull_requests) ||
    run.pull_requests.length !== 1
  )
    throw new Error('Unexpected originating workflow run.');
  const number = run.pull_requests[0].number;
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('Invalid PR number.');
  const pull = JSON.parse(await gh(['api', 'repos/' + repo + '/pulls/' + number]));
  if (pull.state !== 'open' || pull.head.sha !== run.head_sha || pull.base.repo.full_name !== repo)
    throw new Error('PR changed or is not in this repository.');
  const body = commentFromBudget(
    JSON.parse(await readFile(process.argv[2], 'utf8')),
    'https://github.com/' + repo + '/actions/runs/' + run.id,
    process.env.EXPLORER_DISCLOSE_ROUTES === 'true',
    await producerVersion(),
  );
  const comments = JSON.parse(
    await gh([
      'api',
      '--paginate',
      '--slurp',
      'repos/' + repo + '/issues/' + number + '/comments?per_page=100',
    ]),
  ).flat();
  const existing = comments.find(
    (comment) =>
      comment.user?.login === 'github-actions[bot]' &&
      typeof comment.body === 'string' &&
      comment.body.startsWith(marker),
  );
  // gh reads the body from a local file to avoid shell interpolation.
  const { writeFile, rm } = await import('node:fs/promises');
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'explorer-comment-'));
  try {
    const file = join(dir, 'body.md');
    await writeFile(file, body, { mode: 0o600 });
    const endpoint = existing
      ? 'repos/' + repo + '/issues/comments/' + existing.id
      : 'repos/' + repo + '/issues/' + number + '/comments';
    await gh(['api', '--method', existing ? 'PATCH' : 'POST', endpoint, '-F', 'body=@' + file]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
