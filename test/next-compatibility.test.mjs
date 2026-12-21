import test from 'node:test';
import assert from 'node:assert/strict';
import { nextCompatibility, compatibilityMessage } from '../dist/src/domain/next-compatibility.js';

test('version validation distinguishes stable, prerelease, unsupported and invalid versions', () => {
  assert.deepEqual(nextCompatibility('16.5.3'), { supported: true, version: '16.5.3' });
  assert.equal(nextCompatibility('16.6.0-canary.27').reason, 'prerelease');
  assert.equal(nextCompatibility('16.6.0').reason, 'range');
  assert.equal(nextCompatibility(undefined).reason, 'invalid');
  assert.match(compatibilityMessage('16.6.0'), /16\.5\.x.*16\.6\.0/);
});
