import test from 'node:test';
import assert from 'node:assert/strict';
import { provenanceFiles } from '../dist/src/domain/provenance-details.js';
import { baselineCompatibility } from '../dist/src/domain/baseline-compatibility.js';
import { buildProfile } from '../dist/src/domain/capture.js';
import { decodeCapture } from '../dist/src/infrastructure/formats/capture.js';

const metadata = {
  id: '00000000-0000-0000-0000-000000000001',
  app: 'web',
  nextVersion: '16.5.0',
  createdAt: '2026-01-01T00:00:00Z',
  configurationFingerprint: 'a'.repeat(64),
  provenance: {
    version: 1,
    analyzer: 'b'.repeat(64),
    configuration: 'c'.repeat(64),
    dependencies: 'd'.repeat(64),
  },
};

test('file differences distinguish content changes, additions, removals and missing inventories', () => {
  const before = {
    ...metadata,
    provenance: {
      ...metadata.provenance,
      files: {
        'app/package.json': '1',
        'workspace/nx.json': '2',
        'git/nx.json': '3',
      },
    },
  };
  const after = {
    ...metadata,
    provenance: {
      ...metadata.provenance,
      files: {
        'app/package.json': '4',
        'git/nx.json': '3',
        'workspace/pnpm-lock.yaml': '5',
      },
    },
  };
  assert.deepEqual(
    provenanceFiles(before, after).map((file) => file.change),
    ['changed', 'unchanged', 'removed', 'added'],
  );
  assert(provenanceFiles(before, metadata).every((file) => file.change === 'unchecked'));
});

test('profile labels are explicit and incompatible profiles block comparison', () => {
  assert.equal(buildProfile('production-ci'), 'production-ci');
  assert.throws(() => buildProfile('secret=value'));
  const build = {
    name: 'web',
    format: 'graph',
    routes: [],
    capture: { ...metadata, buildProfile: 'production-ci' },
  };
  const other = { ...build, capture: { ...metadata, buildProfile: 'preview' } };
  assert.match(baselineCompatibility(build, other).issues.join(' '), /profiles differ/);
  const old = { ...build, capture: metadata };
  assert.equal(baselineCompatibility(build, old).compatible, true);
  assert.match(baselineCompatibility(build, old).warnings.join(' '), /only one/);
});

test('portable file inventories reject unexpected paths and invalid hashes', () => {
  const files = { 'app/package.json': 'e'.repeat(64) };
  assert.deepEqual(
    decodeCapture({ ...metadata, provenance: { ...metadata.provenance, files } }).provenance.files,
    files,
  );
  assert.throws(() =>
    decodeCapture({
      ...metadata,
      provenance: { ...metadata.provenance, files: { '../secret': 'e'.repeat(64) } },
    }),
  );
  assert.throws(() =>
    decodeCapture({
      ...metadata,
      provenance: { ...metadata.provenance, files: { 'app/package.json': 'bad' } },
    }),
  );
});
