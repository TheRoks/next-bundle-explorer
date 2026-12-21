import type { Build } from './bundle.js';

export interface BaselineCompatibility {
  readonly compatible: boolean;
  readonly issues: readonly string[];
}

/** Compare recorded provenance before applying a regression budget. */
export function baselineCompatibility(target: Build, baseline: Build): BaselineCompatibility {
  const issues: string[] = [];
  if (target.format !== baseline.format) issues.push('Analyzer formats differ.');
  const targetVersion = target.capture?.nextVersion ?? target.nextVersion;
  const baselineVersion = baseline.capture?.nextVersion ?? baseline.nextVersion;
  if (!targetVersion || !baselineVersion) issues.push('Next.js version is unknown.');
  else if (targetVersion !== baselineVersion) issues.push('Next.js versions differ.');
  if (!target.capture || !baseline.capture) issues.push('Capture provenance is unavailable.');
  else {
    if (target.capture.app !== baseline.capture.app) issues.push('Application names differ.');
    if (target.capture.configurationFingerprint !== baseline.capture.configurationFingerprint)
      issues.push('Capture configuration fingerprints differ.');
  }
  return { compatible: issues.length === 0, issues };
}
