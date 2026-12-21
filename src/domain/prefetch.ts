import { assetKey, isScript } from './assets.js';

/** Next.js and browser request headers can explicitly identify a prefetch. */
export function isPrefetchRequest(headers: Readonly<Record<string, string>>): boolean {
  const values = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
  return (
    ['next-router-prefetch', 'next-router-segment-prefetch', 'x-middleware-prefetch'].some(
      (name) => {
        const value = values.get(name)?.trim();
        return !!value && value !== '0' && value.toLowerCase() !== 'false';
      },
    ) ||
    ['purpose', 'sec-purpose', 'x-purpose'].some((name) =>
      /(?:^|[\s,;])prefetch(?:$|[\s,;])/i.test(values.get(name) ?? ''),
    )
  );
}

/** Extract client chunk references from a Next.js prefetched Flight response. */
export function flightScripts(body: string): string[] {
  return [
    ...new Set(
      [...body.matchAll(/static\/chunks\/[a-zA-Z0-9_./%()[\]@~-]+\.m?js\b/g)].map((match) =>
        assetKey(match[0]),
      ),
    ),
  ].filter(isScript);
}
