import { readFile, stat, writeFile } from 'node:fs/promises';
import type { CapturedBuild, HistoryStore } from '../../application/history.js';
import { decodeCapture } from '../formats/capture.js';
import { normalize } from '../formats/explorer.js';
import { parseJson, record } from '../formats/json.js';

const maxBytes = 180 * 1024 * 1024;

/** A versioned, local-only archive. Graphs may contain proprietary source paths. */
export function decodePortableCapture(input: unknown): CapturedBuild {
  const archive = record(input);
  if (archive.schemaVersion !== 1) throw new Error('Unsupported capture archive schema.');
  const metadata = decodeCapture(archive.metadata);
  const build = normalize(archive.build);
  if (!build.routes.length) throw new Error('Capture archive has no routes.');
  if (build.capture && build.capture.id !== metadata.id)
    throw new Error('Capture archive metadata does not match the build.');
  return { metadata, build: { ...build, capture: metadata } };
}

export async function exportCapture(
  history: HistoryStore,
  id: string,
  output: string,
): Promise<void> {
  const capture = await history.load(id);
  await writeFile(output, JSON.stringify({ schemaVersion: 1, ...capture }) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
}

export async function importCapture(history: HistoryStore, input: string): Promise<string> {
  const info = await stat(input);
  if (!info.isFile() || info.size > maxBytes)
    throw new Error('Capture archive must be a file below 180 MiB.');
  const capture = decodePortableCapture(parseJson(await readFile(input, 'utf8')));
  if ((await history.list()).some((entry) => entry.id === capture.metadata.id))
    throw new Error('Capture already exists: ' + capture.metadata.id);
  await history.save(capture);
  return capture.metadata.id;
}
