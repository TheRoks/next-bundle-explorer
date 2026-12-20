#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import {
  captureNetwork,
  localTraceUrl,
  resolveChromium,
} from '../src/infrastructure/node/trace.js';
import { createSnapshotSource } from '../src/infrastructure/node/next.js';
import { fileHistory } from '../src/infrastructure/node/history.js';
import { nativeCapture } from '../src/infrastructure/node/capture.js';
import { captureBuild, loadHistory, pinReference } from '../src/application/history.js';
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
  next-bundle-explorer [analyze|serve|list|history] [options]
  next-bundle-explorer reference [set [id]|clear] [options]
  next-bundle-explorer trace --url <local-url> --output <file> [--wait <ms>]

  analyze              Capture current source with Next.js, retain it and open the explorer
  serve                Open saved captures (or native snapshots if no captures exist)
  list                 List native Next.js snapshots
  history              List durable local captures (newest first)

Options:
  --project <dir>       Next.js application directory (default: cwd)
  --dist-dir <dir>      Analyzer output directory relative to app (default: .next)
  --snapshot <name>     Select a snapshot; repeat for comparison, oldest first
  --capture <id>        Select a durable capture; repeat, oldest first
  --capture-only        Capture without opening or serving the dashboard (analyze only)
  --route <path>        Export only this route, e.g. / or /insurance
  --diagnostics <file>  Merge route-bundle-stats.json with one selected snapshot
  --url <url>           Loopback page to trace with Playwright Chromium
  --output <file>       New trace file, relative to the project
  --wait <ms>           Observe after DOMContentLoaded (default: 2000, max: 30000)
  --port <number>       Loopback HTTP port (default: 0, choose a free port)
  --no-open             Print the URL without opening a browser
  --help, -h            Show this help
  --version, -v         Print package version

Run Next.js first: pnpm exec next analyze --output --snapshot before
With no selection, use saved captures, including the pinned reference and previous capture.
`;

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      project: { type: 'string', default: '.' },
      'dist-dir': { type: 'string', default: '.next' },
      snapshot: { type: 'string', multiple: true, default: [] },
      capture: { type: 'string', multiple: true, default: [] },
      'capture-only': { type: 'boolean' },
      route: { type: 'string' },
      diagnostics: { type: 'string' },
      url: { type: 'string' },
      output: { type: 'string' },
      wait: { type: 'string', default: '2000' },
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
  if (
    !['serve', 'list', 'analyze', 'history', 'reference', 'trace'].includes(command) ||
    (command !== 'reference' && positionals.length > 1)
  )
    throw new Error('Unknown command. Use --help.');
  const project = resolve(values.project);
  if (command === 'trace') {
    if (!values.url || !values.output || !/^\d+$/.test(values.wait))
      throw new Error('Trace requires --url, --output and a numeric --wait.');
    const url = localTraceUrl(values.url);
    const chromium = await resolveChromium(project);
    const trace = await captureNetwork(url, Number(values.wait), chromium);
    await writeFile(resolve(project, values.output), JSON.stringify(trace, null, 2) + '\n', {
      flag: 'wx',
    });
    console.log('Saved local script trace: ' + values.output);
    return;
  }
  const history = fileHistory(project);
  if (command === 'history') {
    const reference = await history.reference();
    for (const [index, item] of (await history.list()).entries()) {
      console.log(
        [
          item.id,
          item.createdAt,
          item.app,
          item.branch ?? 'local',
          item.commit?.slice(0, 8) ?? '',
          item.dirty === true ? 'working tree' : item.dirty === false ? 'clean' : 'unknown',
          index === 0 ? 'current' : '',
          reference === item.id ? 'reference' : '',
        ]
          .filter(Boolean)
          .join('\t'),
      );
    }
    return;
  }
  if (command === 'reference') {
    const action = positionals[1];
    if (!action) {
      console.log((await history.reference()) ?? 'No pinned reference');
      return;
    }
    if (action === 'set' && positionals.length <= 3) {
      console.log('Reference: ' + (await pinReference(history, positionals[2])));
      return;
    }
    if (action === 'clear' && positionals.length === 2) {
      await history.setReference(null);
      console.log('Reference cleared.');
      return;
    }
    throw new Error('Expected reference set [id] or reference clear.');
  }
  if (values.snapshot.length && values.capture.length)
    throw new Error('Select either native snapshots or saved captures, not both.');
  if (values['capture-only'] && command !== 'analyze')
    throw new Error('--capture-only requires analyze.');
  if (
    command === 'analyze' &&
    (values.snapshot.length || values.capture.length || values.diagnostics || values.route)
  )
    throw new Error(
      'Analyze captures the complete application. Use serve to select routes or existing snapshots.',
    );
  if (command === 'list') {
    const source = createSnapshotSource(project, values['dist-dir']);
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
  if (command === 'analyze') {
    console.log('Capturing current application with Next.js analyze…');
    const result = await captureBuild(nativeCapture(project, values['dist-dir']), history);
    console.log('Saved capture: ' + result.metadata.id);
    if (values['capture-only']) return;
  }
  const saved = values.snapshot.length ? [] : await loadHistory(history, values.capture);
  if (saved.length && values.diagnostics)
    throw new Error(
      '--diagnostics applies only to native snapshots. Select --snapshot explicitly.',
    );
  const diagnosticsFile = values.diagnostics;
  const source = saved.length ? undefined : createSnapshotSource(project, values['dist-dir']);
  const builds = source
    ? await loadBuilds(
        source,
        {
          names: values.snapshot,
          route: values.route,
          diagnostics: diagnosticsFile
            ? async () => parse(await readFile(resolve(project, diagnosticsFile), 'utf8'))
            : undefined,
        },
        (snapshot) =>
          console.log('Reading Next.js ' + source.version + ' snapshot: ' + snapshot.name),
      )
    : saved.map((build) =>
        values.route
          ? { ...build, routes: build.routes.filter((route) => route.path === values.route) }
          : build,
      );
  if (builds.some((build) => !build.routes.length))
    throw new Error('Selected route is not present in every selected build.');
  const reference = !values.capture.length && saved.length ? await history.reference() : null;
  const { server, url } = await startServer(builds, port, { reference });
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
