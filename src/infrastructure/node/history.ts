import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CapturedBuild, HistoryStore } from '../../application/history.js';
import type { CaptureMetadata } from '../../domain/capture.js';
import { decodeCapture, validCaptureId } from '../formats/capture.js';
import { normalize } from '../formats/explorer.js';
import { parseJson, record } from '../formats/json.js';

function missing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

/** Immutable capture directories are published by atomic rename; references use atomic replacement. */
export function fileHistory(project: string): HistoryStore {
  const root = join(project, '.bundle-explorer');
  const captures = join(root, 'captures');
  const referenceFile = join(root, 'reference.json');
  const directory = (id: string) => {
    if (!validCaptureId(id)) throw new Error('Invalid capture ID: ' + id);
    return join(captures, id);
  };
  async function ensure() {
    await mkdir(captures, { recursive: true, mode: 0o700 });
    // Keep saved graphs out of version control without changing the app's .gitignore.
    await writeFile(join(root, '.gitignore'), '*\n', { flag: 'wx', mode: 0o600 }).catch((error) => {
      if (
        typeof error !== 'object' ||
        error === null ||
        !('code' in error) ||
        error.code !== 'EEXIST'
      )
        throw error;
    });
  }
  const loadMetadata = async (id: string): Promise<CaptureMetadata> => {
    const metadata = decodeCapture(
      parseJson(await readFile(join(directory(id), 'metadata.json'), 'utf8')),
    );
    if (metadata.id !== id) throw new Error('Capture ID mismatch: ' + id);
    try {
      const label = parseJson(await readFile(join(directory(id), 'label.json'), 'utf8'));
      if (label === null) {
        const { label: _label, ...unlabelled } = metadata;
        return unlabelled;
      }
      if (typeof label !== 'string' || !label.trim() || label.length > 120)
        throw new Error('Invalid capture label: ' + id);
      return { ...metadata, label };
    } catch (error) {
      if (missing(error)) return metadata;
      throw error;
    }
  };
  const scan = async () => {
    let names: string[];
    try {
      names = await readdir(captures);
    } catch (error) {
      if (missing(error)) return { entries: [], issues: [] };
      throw error;
    }
    const entries = [];
    const issues: { id: string; reason: string }[] = [];
    for (const id of names.filter(validCaptureId)) {
      try {
        entries.push(await loadMetadata(id));
      } catch (error) {
        issues.push({ id, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    return {
      entries: entries.toSorted(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id),
      ),
      issues,
    };
  };
  return {
    async list() {
      return (await scan()).entries;
    },
    async issues() {
      return (await scan()).issues;
    },
    async setLabel(id, label) {
      await loadMetadata(id);
      if (label !== null && (!label.trim() || label.length > 120))
        throw new Error('Label must contain 1 to 120 characters.');
      const file = join(directory(id), 'label.json');
      const temporary = join(directory(id), '.label-' + randomUUID());
      try {
        await writeFile(temporary, JSON.stringify(label?.trim() ?? null), {
          flag: 'wx',
          mode: 0o600,
        });
        await rename(temporary, file);
      } finally {
        await rm(temporary, { force: true });
      }
    },
    async remove(id) {
      if ((await this.reference()) === id) throw new Error('Cannot remove the pinned reference.');
      if ((await loadMetadata(id)).label) throw new Error('Cannot remove a labelled capture.');
      await rm(directory(id), { recursive: true });
    },
    async load(id) {
      try {
        const metadata = await loadMetadata(id);
        const data = record(parseJson(await readFile(join(directory(id), 'build.json'), 'utf8')));
        if (data.schemaVersion !== 1) throw new Error('Unsupported saved capture schema.');
        const build = normalize(data.build);
        return { metadata, build: { ...build, capture: metadata } };
      } catch (error) {
        if (missing(error)) throw new Error('Saved capture not found: ' + id, { cause: error });
        throw error;
      }
    },
    async save(capture: CapturedBuild) {
      const destination = directory(capture.metadata.id);
      await ensure();
      const temporary = join(captures, '.tmp-' + randomUUID());
      await mkdir(temporary, { mode: 0o700 });
      try {
        await writeFile(join(temporary, 'metadata.json'), JSON.stringify(capture.metadata), {
          flag: 'wx',
          mode: 0o600,
        });
        await writeFile(
          join(temporary, 'build.json'),
          JSON.stringify({ schemaVersion: 1, build: capture.build }),
          { flag: 'wx', mode: 0o600 },
        );
        await rename(temporary, destination);
      } finally {
        await rm(temporary, { recursive: true, force: true });
      }
    },
    async reference() {
      try {
        const value = parseJson(await readFile(referenceFile, 'utf8'));
        if (value === null || (typeof value === 'string' && validCaptureId(value))) return value;
        throw new Error('Invalid reference file.');
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    async setReference(id) {
      if (id !== null) await loadMetadata(id);
      await ensure();
      const temporary = join(root, '.reference-' + randomUUID());
      try {
        await writeFile(temporary, JSON.stringify(id), { flag: 'wx', mode: 0o600 });
        await rename(temporary, referenceFile);
      } finally {
        await rm(temporary, { force: true });
      }
    },
  };
}
