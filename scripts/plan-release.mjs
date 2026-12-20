import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFile, readFile } from 'node:fs/promises';
import { releaseMode, unpublishedMode } from './release-policy.mjs';

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const { name, version } = await readJson(new URL('../package.json', import.meta.url));
const requested = process.env.REQUESTED_VERSION ?? '';
const recovering = process.env.RECOVER_EXISTING === 'true';
const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const plan = await readJson(process.argv[2]);
assert.equal(name, 'next-bundle-explorer');
assert.ok(Array.isArray(plan.releases), 'Invalid Changesets status');
const before = process.env.BEFORE_COMMIT;
const previousVersion =
  before && !/^0+$/.test(before) && !recovering
    ? JSON.parse(execFileSync('git', ['show', `${before}:package.json`], { encoding: 'utf8' }))
        .version
    : undefined;
let mode = releaseMode({
  version,
  requested,
  recovering,
  source: process.env.SOURCE_COMMIT ?? '',
  head,
  ref: process.env.RELEASE_REF,
  pending: plan.releases.length,
  previousVersion,
});
if (mode === 'publish') {
  // Fail closed on registry errors; never treat an outage as absence.
  const versions = JSON.parse(
    execFileSync(
      'npm',
      [
        'view',
        name,
        'versions',
        '--json',
        '--prefer-online',
        '--fetch-retries=2',
        '--fetch-timeout=20000',
      ],
      { encoding: 'utf8' },
    ),
  );
  mode = unpublishedMode(version, versions, requested);
}
const result = `mode=${mode}\nversion=${version}\nsource-commit=${head}\n`;
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, result);
console.log(result.trim());
