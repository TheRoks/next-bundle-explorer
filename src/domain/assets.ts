import type { Chunk, Phase, Route } from './bundle.js';

export function cleanPath(value: string): string {
  return value.replaceAll('\\', '/').replace(/\?.*$/, '');
}
export function assetKey(value: string): string {
  const name = cleanPath(value);
  const position = name.lastIndexOf('static/chunks/');
  return position < 0 ? name.replace(/^\.\//, '') : name.slice(position);
}
export function filename(path: string): string {
  return path.split('/').at(-1) ?? path;
}
export function moduleLabel(path: string): string {
  return (filename(cleanPath(path)) || path).replace(/\.(?:[cm]?[jt]sx?|css)$/, '');
}
export function isScript(value: string): boolean {
  return /\.(?:m?js|cjs)$/i.test(cleanPath(value));
}
export function clientScripts(route?: Route | null): readonly Chunk[] {
  return route?.chunks.filter((chunk) => chunk.client && isScript(chunk.file)) ?? [];
}
export function phaseOf(chunk: Chunk): Phase {
  return chunk.observed ? 'observed' : chunk.phase;
}
export function firstLoad(chunk: Chunk): boolean {
  return ['observed', 'initial', 'bootstrap'].includes(phaseOf(chunk));
}
