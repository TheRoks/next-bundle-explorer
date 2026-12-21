export type NextCompatibility =
  | { readonly supported: true; readonly version: string }
  | { readonly supported: false; readonly reason: 'invalid' | 'prerelease' | 'range' };

/** The supported contract is stable Next.js 16.5.x. */
export function nextCompatibility(value: unknown): NextCompatibility {
  if (typeof value !== 'string') return { supported: false, reason: 'invalid' };
  const match = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(value);
  if (!match) return { supported: false, reason: 'invalid' };
  if (match[4]) return { supported: false, reason: 'prerelease' };
  if (match[1] !== '16' || match[2] !== '5') return { supported: false, reason: 'range' };
  return { supported: true, version: value };
}

export function compatibilityMessage(value: unknown): string {
  const result = nextCompatibility(value);
  if (result.supported) return 'Next.js ' + result.version + ' is supported.';
  const reason =
    result.reason === 'prerelease'
      ? 'Prerelease builds are experimental.'
      : result.reason === 'invalid'
        ? 'The installed version could not be read.'
        : 'This version is outside the tested range.';
  return (
    'Expected stable Next.js 16.5.x; found ' +
    String(value) +
    '. ' +
    reason +
    ' Check the compatibility guide before upgrading the explorer.'
  );
}
