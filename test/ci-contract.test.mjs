import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCiBudget, validateCiBudget } from '../scripts/ci-contract.mjs';
import { commentFromBudget } from '../scripts/post-pr-comment.mjs';

const report = {
  schemaVersion: 1,
  results: [
    {
      routeId: 'B001',
      rule: { route: '/' },
      checks: [{ kind: 'increase', status: 'exceeded', actual: 20, limit: 10 }],
    },
  ],
};

test('CI artifacts carry a validated producer and reject version skew', () => {
  const artifact = createCiBudget(report, '0.7.1');
  assert.equal(validateCiBudget(artifact, '0.7.1'), artifact);
  assert.match(
    commentFromBudget(artifact, 'https://example.com', false, '0.7.1'),
    /Budget exceeded/,
  );
  assert.throws(() => commentFromBudget(artifact, '', false, '0.7.0'), /version mismatch/);
  assert.throws(() => validateCiBudget({ ...artifact, schemaVersion: 2 }), /schema version/);
  assert.throws(() => validateCiBudget({ ...artifact, ciContract: { version: 2 } }), /CI contract/);
  assert.throws(() => validateCiBudget(report), /CI contract/);
  assert.throws(
    () =>
      createCiBudget(
        {
          ...report,
          results: [
            {
              ...report.results[0],
              checks: [{ kind: 'increase', status: 'pass', actual: '10', limit: 20 }],
            },
          ],
        },
        '0.7.1',
      ),
    /Invalid budget check/,
  );
});

test('published schema declares the same contract versions', async () => {
  const schema = JSON.parse(
    await readFile(new URL('../schemas/ci-budget-v1.schema.json', import.meta.url)),
  );
  assert.equal(schema.properties.schemaVersion.const, 1);
  assert.equal(schema.properties.ciContract.properties.version.const, 1);
});
