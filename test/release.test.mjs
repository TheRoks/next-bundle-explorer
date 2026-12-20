import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseMode, unpublishedMode } from '../scripts/release-policy.mjs';

const defaults = {
  version: '0.3.1',
  requested: '',
  recovering: false,
  source: '',
  head: 'a'.repeat(40),
  ref: 'refs/heads/main',
  pending: 0,
  previousVersion: '0.3.1',
};
const mode = (overrides = {}) => releaseMode({ ...defaults, ...overrides });

test('release planning does nothing for ordinary commits and prepares a PR for changesets', () => {
  assert.equal(mode(), 'none');
  assert.equal(mode({ pending: 2 }), 'version');
  assert.equal(mode({ pending: 1, previousVersion: '0.3.0' }), 'version');
  assert.equal(mode({ previousVersion: undefined }), 'none');
});
test('only a new version or explicit retry plans publication', () => {
  assert.equal(mode({ previousVersion: '0.3.0' }), 'publish');
  assert.equal(mode({ requested: '0.3.1' }), 'publish');
  assert.throws(() => mode({ requested: '0.3.0' }), /match package.json/);
  assert.throws(() => mode({ requested: '0.3.1', pending: 1 }), /Merge the Changesets/);
  assert.throws(() => mode({ ref: 'refs/heads/feature', requested: '0.3.1' }), /main/);
});
test('recovery requires the exact source and version and cannot publish', () => {
  assert.equal(
    mode({ recovering: true, source: defaults.head, requested: defaults.version }),
    'recover',
  );
  assert.throws(
    () => mode({ recovering: true, source: 'b'.repeat(40), requested: defaults.version }),
    /original source/,
  );
  assert.throws(() => mode({ source: defaults.head }), /only used for recovery/);
  assert.throws(
    () => mode({ recovering: true, source: defaults.head, requested: '0.3.0' }),
    /original version/,
  );
});
test('published versions cannot be published again', () => {
  assert.equal(unpublishedMode('0.3.1', ['0.3.0'], ''), 'publish');
  assert.equal(unpublishedMode('0.3.1', ['0.3.1'], ''), 'none');
  assert.throws(() => unpublishedMode('0.3.1', ['0.3.1'], '0.3.1'), /already published/);
  assert.throws(() => unpublishedMode('0.3.1', null, ''), /Unexpected npm/);
});
