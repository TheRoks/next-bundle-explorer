import { provenanceFiles } from './provenance-details.js';
import type { Build } from './bundle.js';
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

/** Describe differences that can be established from recorded metadata. */
export function captureDifferences(reference: Build, current: Build): readonly string[] {
  const a = reference.capture;
  const b = current.capture;
  if (!a || !b) return ['Capture provenance is unavailable for one or both builds.'];
  const differences: string[] = [];
  if (a.buildProfile !== b.buildProfile)
    differences.push(
      'Build profiles differ: ' +
        (a.buildProfile ?? 'not recorded') +
        ' → ' +
        (b.buildProfile ?? 'not recorded') +
        '.',
    );
  const files = provenanceFiles(a, b);
  const changed = files.filter((file) => file.change === 'changed').map((file) => file.name);
  if (changed.length) differences.push('Changed recorded files: ' + changed.join(', ') + '.');
  if (files.some((file) => file.change === 'unchecked'))
    differences.push('Some file contents were not checked in both captures.');
  if (a.app !== b.app) differences.push('Application names differ.');
  if (a.nextVersion !== b.nextVersion) differences.push('Next.js versions differ.');
  if (JSON.stringify(a.analyzerOptions) !== JSON.stringify(b.analyzerOptions))
    differences.push('Analyzer options differ.');
  if (a.configurationFiles && b.configurationFiles) {
    const added = b.configurationFiles.filter((file) => !a.configurationFiles?.includes(file));
    const removed = a.configurationFiles.filter((file) => !b.configurationFiles?.includes(file));
    if (added.length) differences.push('Newly covered files: ' + added.join(', '));
    if (removed.length) differences.push('No longer covered: ' + removed.join(', '));
  }
  if (a.configurationFingerprint !== b.configurationFingerprint)
    differences.push(
      'Configuration fingerprints differ. File contents or capture settings may have changed.',
    );
  return differences;
}

/** Commands run from the application directory, where capture history is stored. */
export function captureInvocation(
  target: Build,
  reference: Build | null,
  route: string,
): string | null {
  if (!target.capture || (reference && !reference.capture)) return null;
  const ids =
    reference && reference.capture && reference.capture.id !== target.capture.id
      ? [reference.capture.id, target.capture.id]
      : [target.capture.id];
  return [
    'next-bundle-explorer serve',
    ...ids.map((id) => '--capture ' + quote(id)),
    '--default-route ' + quote(route),
  ].join(' ');
}
