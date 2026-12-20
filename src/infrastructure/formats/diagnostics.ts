import { DIAGNOSTICS_FORMAT, type Build } from '../../domain/bundle.js';
import { unique } from '../../domain/collections.js';
import { normalize } from './explorer.js';
import { array, isRecord, record, strings } from './json.js';

export function isDiagnostics(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (row) =>
        isRecord(row) && typeof row.route === 'string' && Array.isArray(row.firstLoadChunkPaths),
    )
  );
}
export function parseDiagnostics(input: unknown): Build {
  return normalize({
    format: DIAGNOSTICS_FORMAT,
    routes: array(input).map((value) => {
      const row = record(value);
      return {
        path: row.route,
        firstLoadUncompressedJsBytes: row.firstLoadUncompressedJsBytes,
        chunks: unique(strings(row.firstLoadChunkPaths)).map((file) => ({
          file,
          phase: 'initial',
          coverage: 'File only',
        })),
      };
    }),
  });
}
