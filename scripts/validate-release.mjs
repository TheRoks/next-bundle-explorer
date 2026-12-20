import { readFile, appendFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

// Release policy intentionally accepts stable SemVer or conventional prerelease versions.
const { name, version } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8'),
);
const ref = process.env.RELEASE_REF;
const requested = process.env.REQUESTED_VERSION;
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$/;
assert.equal(name, 'next-bundle-explorer');
assert.match(version, semver, 'Expected a stable version or alpha/beta/rc with numeric sequence');
if (ref?.startsWith('refs/tags/')) {
  assert.equal(ref, `refs/tags/v${version}`, 'Release tag must match package.json');
} else {
  assert.equal(ref, 'refs/heads/main', 'Manual releases must run from main');
  assert.equal(requested, version, 'Requested version must match package.json');
}
const changelog = await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const heading = changelog.split('\n').find((line) => line.startsWith(`## ${version}`));
assert.ok(
  heading && (heading === `## ${version}` || heading.startsWith(`## ${version} — `)),
  'Add a matching changelog heading',
);
assert.ok(!heading.includes('Unreleased'), 'Finalize the changelog before publishing');
const distTag = version.includes('-') ? 'next' : 'latest';
const values = `version=${version}\ndist-tag=${distTag}\n`;
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, values);
console.log(values.trim());
