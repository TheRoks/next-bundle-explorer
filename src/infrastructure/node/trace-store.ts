import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AttachedTrace } from '../../domain/trace.js';
import { validCaptureId } from '../formats/capture.js';
import { parseJson } from '../formats/json.js';
import { decodeAttachedTrace } from '../formats/trace.js';

function directory(project: string, id: string): string {
  if (!validCaptureId(id)) throw new Error('Invalid capture ID: ' + id);
  return join(project, '.bundle-explorer', 'captures', id, 'traces');
}

/** Attach a sanitized trace after the caller has verified the capture and route. */
export async function saveAttachedTrace(project: string, input: AttachedTrace): Promise<void> {
  const trace = decodeAttachedTrace(input);
  const folder = directory(project, trace.captureId);
  const name = createHash('sha256').update(trace.route).digest('hex') + '.json';
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = join(folder, '.tmp-' + randomUUID());
  try {
    await writeFile(temporary, JSON.stringify(trace), { flag: 'wx', mode: 0o600 });
    await rename(temporary, join(folder, name));
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function loadAttachedTraces(
  project: string,
  ids: readonly string[],
): Promise<AttachedTrace[]> {
  const traces: AttachedTrace[] = [];
  for (const id of new Set(ids)) {
    const folder = directory(project, id);
    let files: string[];
    try {
      files = await readdir(folder);
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT')
        continue;
      throw error;
    }
    for (const file of files.filter((name) => /^[0-9a-f]{64}\.json$/.test(name))) {
      const trace = decodeAttachedTrace(parseJson(await readFile(join(folder, file), 'utf8')));
      if (trace.captureId !== id) throw new Error('Attached trace capture ID mismatch.');
      traces.push(trace);
    }
  }
  return traces;
}
