/** Metadata for a local capture. Values describe the capture, never the running server. */
export interface CaptureMetadata {
  readonly id: string;
  readonly app: string;
  readonly createdAt: string;
  readonly nextVersion: string;
  readonly branch: string | null;
  readonly commit: string | null;
  readonly dirty: boolean | null;
  readonly analyzerOptions: readonly string[];
  readonly configurationFingerprint: string;
  readonly configurationFiles?: readonly string[];
  /** Versioned comparison contract. Hashes contain file contents, never environment values. */
  readonly provenance?: {
    readonly version: 1;
    readonly analyzer: string;
    readonly configuration: string;
    readonly dependencies: string;
    readonly files?: Readonly<Record<string, string>>;
  };
  /** File measurements can be tied to the same Next build invocation or remain unverified. */
  readonly buildOutput?: 'same-command' | 'verified-existing' | 'unverified' | 'missing';
  readonly buildProfile?: string;
  readonly label?: string;
}

/** Normalize user-provided labels before a capture is started or stored. */
export function captureLabel(value: string): string {
  const label = value.trim();
  if (!label || label.length > 120 || /[\r\n\0]/.test(label))
    throw new Error('Label must contain 1 to 120 characters on one line.');
  return label;
}

/** Validate a human-readable build label without recording environment values. */
export function buildProfile(value: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value))
    throw new Error(
      'Build profile must be a short non-secret label using letters, numbers, dots, underscores or hyphens.',
    );
  return value;
}
