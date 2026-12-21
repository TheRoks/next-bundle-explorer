import { stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Build } from '../../domain/bundle.js';

async function exists(path: string, directory = false): Promise<boolean> {
  try {
    const info = await stat(path);
    return directory ? info.isDirectory() : info.isFile();
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT')
      return false;
    throw error;
  }
}

/** Check for the outputs used to recover missing analyzer sizes. */
export async function inspectBuildOutput(project: string, distDir: string) {
  const root = resolve(project, distDir);
  const [buildId, staticFiles] = await Promise.all([
    exists(join(root, 'BUILD_ID')),
    exists(join(root, 'static'), true),
  ]);
  return { buildId, staticFiles };
}

/** Count distinct client scripts still missing either locally measurable size. */
export function missingClientSizes(build: Build): number {
  const missing = new Set<string>();
  for (const route of build.routes)
    for (const chunk of route.chunks)
      if (chunk.client && (chunk.sizes.raw === null || chunk.sizes.gzip === null))
        missing.add(chunk.file);
  return missing.size;
}
