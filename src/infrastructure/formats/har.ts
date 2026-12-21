import { assetKey, isScript } from '../../domain/assets.js';
import { unique } from '../../domain/collections.js';
import { flightScripts, isPrefetchRequest } from '../../domain/prefetch.js';
import { array, parseJson, record } from './json.js';

export function nonEmptyLines(text: string): string[] {
  return unique(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );
}

export interface NetworkAssets {
  readonly initial: readonly string[];
  /** Explicit prefetches or scripts associated with a prefetched Flight response. */
  readonly prefetch: readonly string[];
  readonly interaction: readonly string[];
}

/** Import only successful requests. Keep prefetch evidence separate from initial requests. */
export function networkAssets(text: string): NetworkAssets {
  if (!text.trim().startsWith('{'))
    return { initial: nonEmptyLines(text).map(assetKey), prefetch: [], interaction: [] };
  let input: unknown;
  try {
    input = parseJson(text);
  } catch {
    throw new Error('The pasted HAR is invalid JSON.');
  }
  const log = record(record(input).log);
  if (!Array.isArray(log.entries))
    throw new Error('The pasted JSON is missing the HAR log.entries array.');
  const prefetchReferences = new Set<string>();
  const entries = array(log.entries).flatMap((value) => {
    const entry = record(value);
    const request = record(entry.request);
    const response = record(entry.response);
    if (
      typeof request.url !== 'string' ||
      typeof response.status !== 'number' ||
      !(response.status === 304 || (response.status >= 200 && response.status < 300))
    )
      return [];
    const headers: Record<string, string> = {};
    for (const header of array(request.headers)) {
      const item = record(header);
      if (typeof item.name === 'string' && typeof item.value === 'string')
        headers[item.name] = item.value;
    }
    const explicit = entry['_bundleExplorerPhase'] === 'prefetch' || isPrefetchRequest(headers);
    const content = record(response.content);
    if (explicit && typeof content.text === 'string' && content.encoding !== 'base64')
      for (const path of flightScripts(content.text)) prefetchReferences.add(path);
    return [
      {
        key: assetKey(request.url).replace(/#.*$/, ''),
        explicit,
        parser: record(entry['_initiator']).type === 'parser',
        phase: entry['_bundleExplorerPhase'],
      },
    ];
  });
  const initial: string[] = [];
  const prefetch: string[] = [];
  const interaction: string[] = [];
  for (const entry of entries) {
    if (!isScript(entry.key)) continue;
    if (
      entry.explicit ||
      (entry.phase !== 'interaction' && !entry.parser && prefetchReferences.has(entry.key))
    )
      prefetch.push(entry.key);
    else if (entry.phase === 'interaction') interaction.push(entry.key);
    else initial.push(entry.key);
  }
  // An independently observed initial request takes precedence over a later prefetch.
  const seen = new Set(initial);
  const background = new Set(prefetch);
  return {
    initial: unique(initial),
    prefetch: unique(prefetch).filter((key) => !seen.has(key)),
    interaction: unique(interaction).filter((key) => !seen.has(key) && !background.has(key)),
  };
}

export function observedAssets(text: string): string[] {
  return [...networkAssets(text).initial];
}
