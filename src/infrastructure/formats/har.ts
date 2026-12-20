import { assetKey } from '../../domain/assets.js';
import { unique } from '../../domain/collections.js';
import { array, parseJson, record } from './json.js';

export function nonEmptyLines(text: string): string[] {
  return unique(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );
}

export function observedAssets(text: string): string[] {
  if (!text.trim().startsWith('{')) return nonEmptyLines(text).map(assetKey);
  let input: unknown;
  try {
    input = parseJson(text);
  } catch {
    throw new Error('The pasted HAR is invalid JSON.');
  }
  const log = record(record(input).log);
  if (!Array.isArray(log.entries))
    throw new Error('The pasted JSON is missing the HAR log.entries array.');
  return unique(
    array(log.entries).flatMap((value) => {
      const entry = record(value);
      const url = record(entry.request).url;
      const status = record(entry.response).status;
      return typeof url === 'string' &&
        typeof status === 'number' &&
        (status === 304 || (status >= 200 && status < 300))
        ? [assetKey(url)]
        : [];
    }),
  );
}
