import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import type { Build, Chunk } from '../../domain/bundle.js';

/** Resolve only Next client assets inside the analyzer's emitted asset directory. */
export function emittedAssetPath(root: string, file: string): string | null {
  const match =
    /^(?:\[client-fs\]\/_next\/|\/_next\/|_next\/)?(static\/(?:[^/]+\/)*[^/]+\.m?js)$/.exec(file);
  const asset = match?.[1];
  if (
    !asset ||
    asset.split('/').some((part) => part === '.' || part === '..' || /[\\%?#\0]/.test(part))
  )
    return null;
  return resolve(root, asset);
}

async function measure(root: string, file: string): Promise<{ raw: number; gzip: number } | null> {
  const path = emittedAssetPath(root, file);
  if (!path) return null;
  try {
    const [base, target] = await Promise.all([realpath(root), realpath(path)]);
    const rel = relative(base, target);
    if (!rel.startsWith('static' + sep) || isAbsolute(rel)) return null;
    const info = await stat(target);
    if (!info.isFile() || info.size > 128 * 1024 * 1024) return null;
    let gzip = 0;
    await pipeline(
      createReadStream(target),
      createGzip(),
      new Writable({
        write(chunk: Buffer, _encoding, callback) {
          gzip += chunk.length;
          callback();
        },
      }),
    );
    return { raw: info.size, gzip };
  } catch {
    // Missing or inaccessible files remain unknown.
    return null;
  }
}

/** Fill missing output sizes without altering analyzer-provided values or attribution. */
export async function measureEmittedFiles(build: Build, root: string): Promise<Build> {
  const pending = new Set<string>();
  for (const route of build.routes)
    for (const chunk of route.chunks) {
      if (!chunk.client || (chunk.sizes.raw !== null && chunk.sizes.gzip !== null)) continue;
      pending.add(chunk.file);
    }
  const measurements = new Map<string, { raw: number; gzip: number }>();
  const files = [...pending];
  let index = 0;
  async function worker() {
    for (;;) {
      const file = files[index++];
      if (!file) return;
      const result = await measure(root, file);
      if (result) measurements.set(file, result);
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, files.length) }, worker));
  return {
    ...build,
    routes: build.routes.map((route) => ({
      ...route,
      chunks: route.chunks.map((chunk): Chunk => {
        const result = measurements.get(chunk.file);
        if (!result) return chunk;
        const raw = chunk.sizes.raw === null;
        const gzip = chunk.sizes.gzip === null;
        return {
          ...chunk,
          sizes: {
            ...chunk.sizes,
            raw: chunk.sizes.raw ?? result.raw,
            gzip: chunk.sizes.gzip ?? result.gzip,
          },
          measured: {
            ...chunk.measured,
            ...(raw ? { raw: 'emitted-file' as const } : {}),
            ...(gzip ? { gzip: 'emitted-file' as const } : {}),
          },
        };
      }),
    })),
  };
}
