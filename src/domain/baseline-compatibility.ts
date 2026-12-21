import type { Build } from './bundle.js';

export interface BaselineCompatibility {
  readonly compatible: boolean;
  readonly issues: readonly string[];
  readonly warnings: readonly string[];
}

/** Compare measurement semantics separately from changes to recorded inputs. */
export function baselineCompatibility(
  target: Build,
  baseline: Build,
  strict = false,
): BaselineCompatibility {
  const issues: string[] = [];
  const warnings: string[] = [];
  if (target.format !== baseline.format) issues.push('Analyzer formats differ.');
  const targetVersion = target.capture?.nextVersion ?? target.nextVersion;
  const baselineVersion = baseline.capture?.nextVersion ?? baseline.nextVersion;
  if (!targetVersion || !baselineVersion) issues.push('Next.js version is unknown.');
  else if (targetVersion !== baselineVersion) issues.push('Next.js versions differ.');
  if (!target.capture || !baseline.capture) issues.push('Capture provenance is unavailable.');
  else {
    const a = target.capture,
      b = baseline.capture;
    if (a.app !== b.app) issues.push('Application names differ.');
    if (a.buildProfile && b.buildProfile && a.buildProfile !== b.buildProfile)
      issues.push('Declared build profiles differ.');
    else if (Boolean(a.buildProfile) !== Boolean(b.buildProfile))
      warnings.push('Build profile was recorded for only one capture.');
    if (a.provenance && b.provenance && a.provenance.version === b.provenance.version) {
      if (a.provenance.analyzer !== b.provenance.analyzer) issues.push('Analyzer options differ.');
      if (a.provenance.configuration !== b.provenance.configuration)
        warnings.push('Build configuration changed. Review its effect on measurements.');
      if (a.provenance.dependencies !== b.provenance.dependencies)
        warnings.push('Dependency or workspace manifests changed. Review the dependency changes.');
    } else if (a.configurationFingerprint !== b.configurationFingerprint) {
      issues.push(
        'Legacy capture fingerprints differ. Capture both builds again for selective comparison.',
      );
    }
  }
  if (strict) issues.push(...warnings);
  return { compatible: issues.length === 0, issues, warnings };
}
