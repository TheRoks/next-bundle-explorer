#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { createSnapshotSource } from '../src/infrastructure/node/next.js';
import { loadBuilds } from '../src/application/snapshots.js';
import { startServer } from '../src/infrastructure/node/server.js';
import { openBrowser } from '../src/infrastructure/node/browser.js';
import { parse } from '../src/infrastructure/formats/parse.js';
import { errorMessage, parseJson, record } from '../src/infrastructure/formats/json.js';

const version = record(
  parseJson(await readFile(new URL('../../package.json', import.meta.url), 'utf8')),
).version;
const help = `Next.js Bundle Explorer ${version}

Usage:
  next-bundle-explorer [serve|list] [options]

Options:
  --project <dir>       Next.js application directory (default: cwd)
  --dist-dir <dir>      Analyzer output directory relative to app (default: .next)
  --snapshot <name>     Select a snapshot; repeat for comparison, oldest first
  --route <path>        Export only this route, e.g. / or /insurance
  --diagnostics <file>  Merge route-bundle-stats.json with one selected snapshot
  --port <number>       Loopback HTTP port (default: 0, choose a free port)
  --no-open             Print the URL without opening a browser
  --help, -h            Show this help
  --version, -v         Print package version

Run Next.js first: pnpm exec next analyze --output --snapshot before
With no snapshot selection, serve the two most recent saved snapshots.
`;

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      project: { type: 'string', default: '.' },
      'dist-dir': { type: 'string', default: '.next' },
      snapshot: { type: 'string', multiple: true, default: [] },
      route: { type: 'string' },
      diagnostics: { type: 'string' },
      port: { type: 'string', default: '0' },
      'no-open': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
    allowPositionals: true,
  });
  if (values.help) return console.log(help);
  if (values.version) return console.log(version);
  const command = positionals[0] ?? 'serve';
  if (!['serve', 'list'].includes(command) || positionals.length > 1)
    throw new Error('Unknown command. Use --help.');
  const project = resolve(values.project);
  const source = createSnapshotSource(project, values['dist-dir']);
  if (command === 'list') {
    for (const item of await source.list())
      console.log(
        [
          item.name,
          item.nextVersion,
          item.createdAt,
          item.routeCount == null ? '' : item.routeCount + ' routes',
        ]
          .filter(Boolean)
          .join('\t'),
      );
    return;
  }
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || !Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('Port must be an integer from 0 to 65535.');
  if (values.route && !values.route.startsWith('/')) throw new Error('Route must start with /.');
  const diagnosticsFile = values.diagnostics;
  const builds = await loadBuilds(
    source,
    {
      names: values.snapshot,
      route: values.route,
      diagnostics: diagnosticsFile
        ? async () => parse(await readFile(resolve(project, diagnosticsFile), 'utf8'))
        : undefined,
    },
    (snapshot) => console.log('Reading Next.js ' + source.version + ' snapshot: ' + snapshot.name),
  );
  const { server, url } = await startServer(builds, port);
  console.log('Bundle Explorer: ' + url + '\nPress Ctrl+C to stop.');
  if (!values['no-open']) openBrowser(url);
  const stop = () => {
    server.close();
    server.closeAllConnections();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((error: unknown) => {
  console.error('Bundle Explorer: ' + errorMessage(error));
  process.exitCode = 1;
});
