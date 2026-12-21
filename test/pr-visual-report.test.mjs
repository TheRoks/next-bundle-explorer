import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { renderVisualReport, validatePull, validateTarget } from '../scripts/pr-visual-report.mjs';

const repo = 'owner/repo';
const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const pull = {
  number: 12,
  state: 'open',
  base: { ref: 'main', sha: base, repo: { full_name: repo } },
  head: { sha: head, repo: { full_name: repo } },
};

test('visual publication rejects stale, forked and invalid pull requests', () => {
  validateTarget(repo, '12', head);
  validatePull(pull, repo, '12', head, base);
  assert.throws(() => validateTarget(repo, '../12', head));
  assert.throws(() => validatePull({ ...pull, state: 'closed' }, repo, '12', head, base));
  assert.throws(() => validatePull(pull, repo, '12', 'c'.repeat(40), base));
  assert.throws(() => validatePull(pull, repo, '12', head, 'c'.repeat(40)));
  assert.throws(() =>
    validatePull(
      { ...pull, head: { ...pull.head, repo: { full_name: 'fork/repo' } } },
      repo,
      '12',
      head,
      base,
    ),
  );
});

test('visual report embeds only the expected local PNG files', async () => {
  const directory = fileURLToPath(new URL('../docs/images/', import.meta.url));
  const html = await renderVisualReport(directory, repo, '12', head);
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /Synthetic example data/);
  assert.match(html, new RegExp(head));
  assert.doesNotMatch(html, /<script|https?:\/\//);
  await assert.rejects(renderVisualReport('/no-such-directory', repo, '12', head));
});
