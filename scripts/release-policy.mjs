import assert from 'node:assert/strict';

/**
 * Plan a release without mutating the repository or registry.
 * @param {{version: string, requested: string, recovering: boolean, source: string,
 *   head: string, ref: string | undefined, pending: number, previousVersion?: string}} input
 * @returns {'none' | 'version' | 'publish' | 'recover'}
 */
export function releaseMode(input) {
  const { version, requested, recovering, source, head, ref, pending, previousVersion } = input;
  assert.equal(ref, 'refs/heads/main', 'Release automation must run from main');
  if (recovering) {
    assert.match(source, /^[0-9a-f]{40}$/);
    assert.equal(head, source, 'Recovery must use the original source commit');
    assert.equal(requested, version, 'Recovery must specify the original version');
    return 'recover';
  }
  assert.equal(source, '', 'source_commit is only used for recovery');
  if (requested) {
    assert.equal(requested, version, 'Requested version must match package.json');
    assert.equal(pending, 0, 'Merge the Changesets release PR before publishing');
    return 'publish';
  }
  if (pending) return 'version';
  if (previousVersion && previousVersion !== version) return 'publish';
  return 'none';
}

/** Reject a repeat manual publication; an automatic duplicate is a no-op. */
export function unpublishedMode(version, versions, requested) {
  assert.ok(
    Array.isArray(versions) && versions.every((entry) => typeof entry === 'string'),
    'Unexpected npm registry response',
  );
  if (!versions.includes(version)) return 'publish';
  if (requested)
    throw new Error('Version already published. Use recovery with the original commit.');
  return 'none';
}
