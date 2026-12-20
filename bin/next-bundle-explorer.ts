#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { resolveNext, snapshots, selectSnapshots, exportSnapshot } from '../src/analyzer.js';
import { openBrowser, startServer } from '../src/server.js';
import { combine, parse } from '../ui/model.js';

const version = JSON.parse(
  await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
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
  const next = resolveNext(project);
  const history = await snapshots(project, values['dist-dir']);
  if (command === 'list') {
    for (const item of history)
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
  const selected = selectSnapshots(history, values.snapshot);
  if (values.diagnostics && selected.length !== 1)
    throw new Error('--diagnostics requires exactly one selected snapshot from the same build.');
  const builds = [];
  for (const snapshot of selected) {
    console.log('Reading Next.js ' + next.version + ' snapshot: ' + snapshot.name);
    let build = await exportSnapshot({
      next,
      project,
      distDir: values['dist-dir'],
      snapshot,
      route: values.route,
    });
    if (values.diagnostics) {
      const diagnostic = parse(await readFile(resolve(project, values.diagnostics), 'utf8'));
      if (diagnostic.format !== 'Next.js route diagnostics')
        throw new Error('--diagnostics must be Next.js route-bundle-stats.json.');
      build = combine([build, diagnostic], build.name);
      if (values.route) build.routes = build.routes.filter((route) => route.path === values.route);
    }
    builds.push(build);
  }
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

main().catch((error) => {
  console.error('Bundle Explorer: ' + error.message);
  process.exitCode = 1;
});
