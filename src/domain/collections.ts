/** Collection operations used for graph traversal and unambiguous identity matching. */
export function unique<T>(items: Iterable<T>): T[] {
  return [...new Set(items)];
}

export function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const value = create();
  map.set(key, value);
  return value;
}

export function traverse<T>(roots: Iterable<T>, neighbors: (node: T) => Iterable<T>): Set<T> {
  const seen = new Set<T>();
  const pending = [...roots];
  for (const node of pending) {
    if (seen.has(node)) continue;
    seen.add(node);
    for (const neighbor of neighbors(node)) if (!seen.has(neighbor)) pending.push(neighbor);
  }
  return seen;
}

export function uniqueIndex<T, K>(items: Iterable<T>, keyOf: (item: T) => K): Map<K, T | null> {
  const index = new Map<K, T | null>();
  for (const item of items) {
    const key = keyOf(item);
    index.set(key, index.has(key) ? null : item);
  }
  return index;
}
