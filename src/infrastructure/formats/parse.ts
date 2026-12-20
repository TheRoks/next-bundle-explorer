import type { Build } from '../../domain/bundle.js';
import { isDiagnostics, parseDiagnostics } from './diagnostics.js';
import { normalize } from './explorer.js';
import { array, isRecord, parseJson, record } from './json.js';
import { parseGraph } from './turbopack/project.js';
import { parseWebpack } from './webpack.js';

interface FormatAdapter {
  accepts(input: unknown): boolean;
  decode(input: unknown): Build;
}
const graph: FormatAdapter = {
  accepts: (input) => Array.isArray(input) && record(input[0]).type === 'meta',
  decode: (input) => parseGraph(array(input)),
};
const formats: readonly FormatAdapter[] = [
  graph,
  { accepts: isDiagnostics, decode: parseDiagnostics },
  { accepts: (input) => isRecord(record(input).entrypoints), decode: parseWebpack },
  { accepts: (input) => Array.isArray(record(input).routes), decode: normalize },
];

export function parse(text: string): Build {
  const trimmed = text.trim().replace(/^\uFEFF/, '');
  if (!trimmed) throw new Error('Choose a file or paste bundle-analysis data.');
  let data: unknown;
  try {
    data = parseJson(trimmed);
  } catch {
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2)
      throw new Error('Invalid JSON. Check the pasted text or choose a supported export.');
    let records: unknown[];
    try {
      records = lines.map(parseJson);
    } catch {
      throw new Error('Invalid JSON or JSONL. Each JSONL line must be a complete record.');
    }
    if (!graph.accepts(records))
      throw new Error('Unrecognized JSONL. Import a Next.js analyzer graph v1 export.');
    return graph.decode(records);
  }
  const adapter = formats.find((format) => format.accepts(data));
  if (adapter) return adapter.decode(data);
  const clients = array(record(data).children).filter((child) => {
    const value = record(child);
    return (
      typeof value.name === 'string' &&
      /^(client|webpack-client)$/i.test(value.name) &&
      isRecord(value.entrypoints)
    );
  });
  if (clients.length === 1) return parseWebpack(clients[0]);
  throw new Error(
    'Unsupported format. Use Turbopack graph JSONL, route-bundle-stats.json, Webpack client stats JSON, or Explorer JSON.',
  );
}
