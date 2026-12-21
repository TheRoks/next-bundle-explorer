import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGraph } from '../dist/src/infrastructure/formats/turbopack/project.js';
import { parse } from '../dist/src/infrastructure/formats/parse.js';
import { compare } from '../dist/src/domain/comparison.js';
import { findSuspects } from '../dist/src/domain/suspects.js';
import { routeTotals } from '../dist/src/domain/totals.js';
import { combine } from '../dist/src/domain/merge.js';

const file = '[client-fs]/_next/static/chunks/widget.js';
const server = 'widget [app-rsc]';
const proxy = 'widget [client reference proxy]';
const client = 'widget [app-client]';
const widgetPath = '[project]/components/Widget.tsx';
const module = (ident, path, sync = [], async = []) => ({
  type: 'module',
  ident,
  path,
  dependencies: { sync, async, traced: [] },
});
const route = (path, root) => ({
  type: 'route',
  route: path,
  entries: [{ module_ident: root }],
  coverage: { entries: 'exact', groups: 'exact' },
});
const output = (path) => ({
  type: 'output',
  route: path,
  filename: file,
  modules: [client],
  async_loaders: [],
  coverage: 'exact',
});
const group = (path) => ({ type: 'group', route: path, kind: 'render_dependent', outputs: [file] });
const part = (path) => ({
  type: 'part',
  route: path,
  filename: file,
  source_path: widgetPath,
  size: 1024,
  compressed_size: 400,
});
const records = [
  { type: 'meta', schema_version: 1, snapshot_name: 'fixture', selected_routes: 2 },
  module('home', '/page.tsx', [], [server]),
  module('insurance', '/insurance/page.tsx', [client]),
  module(server, widgetPath, [proxy]),
  module(proxy, widgetPath, [client]),
  module(client, widgetPath, [proxy]), // Cycle must terminate.
  ...[
    ['/', 'home'],
    ['/insurance', 'insurance'],
  ].flatMap(([path, root]) => [route(path, root), output(path), group(path), part(path)]),
];

test('maps lazy server variants to the browser module via actual edges and route reachability', () => {
  const { routes } = parseGraph(records);
  const home = routes[0].chunks[0];
  const insurance = routes[1].chunks[0];
  assert.equal(home.modules[0].lazy, true);
  assert.match(home.modules[0].lazyEvidence, /same-source variant/);
  assert(home.modules[0].imports.some((edge) => edge.path === '/page.tsx'));
  assert.equal(insurance.modules[0].lazy, null);
  assert.equal(findSuspects(insurance).length, 0);
  assert.equal(findSuspects(home)[0].strength, 1);
  assert.equal(findSuspects(home)[0].phase, 'render');
  assert.equal(findSuspects({ ...home, observed: true }, { [widgetPath]: false })[0].strength, 3);
  assert.equal(findSuspects({ ...home, observed: true }, { [widgetPath]: true }).length, 0);
  assert.equal(routeTotals(routes[0], 'compressed', 'all').size, 400);
});

test('rejects unknown schemas and incomplete route exports', () => {
  assert.throws(
    () => parseGraph([{ ...records[0], schema_version: 2 }, ...records.slice(1)]),
    /graph v1/,
  );
  assert.throws(
    () => parseGraph([{ ...records[0], selected_routes: 3 }, ...records.slice(1)]),
    /route count/,
  );
});

test('matches hashed chunks and merges exact route diagnostic paths', () => {
  const build = parseGraph(records);
  const diagnostic = parse(
    JSON.stringify([
      {
        route: '/',
        firstLoadUncompressedJsBytes: 1200,
        firstLoadChunkPaths: ['.next/static/chunks/widget.js'],
      },
    ]),
  );
  const merged = combine([build, diagnostic]);
  assert.equal(merged.routes[0].chunks[0].phase, 'initial');
  assert.equal(routeTotals(merged.routes[0], 'raw').size, 1200);
  const changed = structuredClone(merged.routes[0]);
  changed.chunks[0].file = 'static/chunks/widget-newhash.js';
  assert.equal(compare(merged.routes[0], changed)[0].match, 'Module set');
  assert.equal(findSuspects(merged.routes[0].chunks[0], { [widgetPath]: false })[0].strength, 2);
});

test('does not classify a disconnected module with the same source path as lazy', () => {
  const disconnected = structuredClone(records);
  disconnected.find((record) => record.ident === proxy).dependencies.sync = [];
  const home = parseGraph(disconnected).routes[0].chunks[0];
  assert.equal(home.modules[0].lazy, null);
});

test('identifies client boundaries only for reachable proxies with emitted client variants', () => {
  const { routes } = parseGraph(records);
  assert.deepEqual(routes[0].boundaries, [{ path: widgetPath, importers: ['/page.tsx'] }]);
  assert.deepEqual(routes[1].boundaries, []);
  const disconnected = structuredClone(records);
  disconnected.find((record) => record.ident === proxy).dependencies.sync = [];
  assert.deepEqual(parseGraph(disconnected).routes[0].boundaries, []);
  const incomplete = structuredClone(records);
  incomplete.find((record) => record.type === 'route' && record.route === '/').coverage.entries =
    'unknown';
  assert.equal(parseGraph(incomplete).routes[0].boundaries, undefined);
});

test('route totals distinguish zero, missing, partial and incompatible bases', async () => {
  const { comparableTotals } = await import('../dist/src/domain/totals.js');
  const fixtureRoute = parse(
    JSON.stringify({
      name: 'coverage',
      routes: [
        {
          path: '/',
          chunks: [
            { file: 'a.js', phase: 'initial', sizes: { attributed: 0 } },
            { file: 'b.js', phase: 'initial', sizes: {} },
          ],
        },
      ],
    }),
  ).routes[0];
  const partial = routeTotals(fixtureRoute, 'attributed', 'all');
  assert.equal(partial.size, 0);
  assert.equal(partial.missing, 1);
  assert.equal(partial.exact, false);
  assert.equal(comparableTotals(partial, partial), false);
  const zero = routeTotals(
    { ...fixtureRoute, chunks: [fixtureRoute.chunks[0]] },
    'attributed',
    'all',
  );
  assert.equal(zero.size, 0);
  assert.equal(zero.exact, true);
  assert.equal(routeTotals(fixtureRoute, 'gzip', 'all').size, null);
  const diagnostics = routeTotals({ ...fixtureRoute, total: 10 }, 'raw', 'initial');
  const build = routeTotals(fixtureRoute, 'attributed', 'initial');
  assert.equal(comparableTotals(diagnostics, build), false);
});
