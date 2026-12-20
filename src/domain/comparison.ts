import type { Chunk, Comparison, Route } from './bundle.js';
import { assetKey, cleanPath, clientScripts } from './assets.js';
import { unique, uniqueIndex } from './collections.js';

export function identity(chunk: Chunk): string {
  if (chunk.key) return 'stable:' + chunk.key;
  const paths = unique(chunk.modules.map((m) => cleanPath(m.path))).toSorted();
  if (paths.length && !['unsupported', 'not_a_chunk', 'File only'].includes(chunk.coverage))
    return 'modules:' + paths.join('\n');
  return 'file:' + assetKey(chunk.file);
}

export function compare(before: Route | null | undefined, after: Route): Comparison[] {
  const left = clientScripts(before);
  const right = clientScripts(after);
  const leftFiles = new Map(left.map((chunk) => [assetKey(chunk.file), chunk]));
  const beforeKeys = uniqueIndex(left, identity);
  const afterKeys = uniqueIndex(right, identity);
  // Reserve exact filename matches before inferring matches by module identity.
  const used = new Set(
    right.flatMap((chunk) => {
      const match = leftFiles.get(assetKey(chunk.file));
      return match ? [match] : [];
    }),
  );
  const pairs: Comparison[] = right.map((target) => {
    const exact = leftFiles.get(assetKey(target.file));
    if (exact) return { target, baseline: exact, match: 'File path' };
    const key = identity(target);
    const candidate = afterKeys.get(key) ? beforeKeys.get(key) : null;
    if (candidate && !used.has(candidate)) {
      used.add(candidate);
      return {
        target,
        baseline: candidate,
        match: key.startsWith('stable:') ? 'Stable key' : 'Module set',
      };
    }
    return { target, baseline: null, match: '' };
  });
  for (const baseline of left)
    if (!used.has(baseline)) pairs.push({ baseline, target: null, match: '' });
  return pairs;
}
