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
  readonly label?: string;
}
