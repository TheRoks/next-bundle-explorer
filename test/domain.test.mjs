import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../dist/src/infrastructure/formats/explorer.js';
import { parse } from '../dist/src/infrastructure/formats/parse.js';
import { observedAssets } from '../dist/src/infrastructure/formats/har.js';
import { compare } from '../dist/src/domain/comparison.js';
import { findSuspects } from '../dist/src/domain/suspects.js';
import { applyEvidence, matchObservedAssets, EMPTY_EVIDENCE } from '../dist/src/domain/evidence.js';
import { ExplorerSession } from '../dist/src/application/session.js';
import {
  compareSelections,
  filterRows,
  summarize,
  paginate,
} from '../dist/src/application/read-model.js';
import { loadBuilds } from '../dist/src/application/snapshots.js';

const widget = 'src/components/Widget.tsx';
const file = 'static/chunks/widget.js';
const makeBuild = (name = 'fixture', size = 100) =>
  normalize({
    name,
    routes: [
      {
        path: '/',
        chunks: [{ file, phase: 'render', bytes: size, modules: [{ path: widget, lazy: true }] }],
      },
      { path: '/other', chunks: [{ file: 'static/chunks/other.js', phase: 'initial', bytes: 10 }] },
    ],
  });

test('rejects malformed routes and chunks at input boundaries', () => {
  assert.throws(() => normalize({ routes: [null] }), /path and a chunks array/);
  assert.throws(() => normalize({ routes: [{ path: '/', chunks: [null] }] }), /chunk filename/);
  assert.throws(
    () =>
      normalize({
        routes: [
          { path: '/', chunks: [] },
          { path: '/', chunks: [] },
        ],
      }),
    /unique/,
  );
  assert.throws(
    () =>
      parse(
        JSON.stringify([
          { type: 'meta', schema_version: 1 },
          { type: 'output', route: '/' },
        ]),
      ),
    /filename/,
  );
  assert.throws(
    () => parse(JSON.stringify([{ type: 'meta', schema_version: 1 }, null])),
    /unknown record type/,
  );
});

test('normalizes unknown values without unchecked casts or invented sizes', () => {
  const build = normalize({
    name: 42,
    nextVersion: '16.5.3',
    routes: [
      {
        path: '/',
        chunks: [{ file, phase: 'bogus', bytes: -1, gzipBytes: '3', modules: [null, 42, widget] }],
      },
    ],
  });
  const chunk = build.routes[0].chunks[0];
  assert.equal(build.name, '');
  assert.equal(build.nextVersion, '16.5.3');
  assert.equal(chunk.phase, 'unknown');
  assert.equal(chunk.sizes.raw, null);
  assert.equal(chunk.sizes.gzip, null);
  assert.equal(chunk.modules.length, 1);
});

test('reserves exact filename matches and refuses ambiguous module identities', () => {
  const route = makeBuild().routes[0];
  const duplicate = {
    ...route,
    chunks: [...route.chunks, { ...route.chunks[0], file: 'static/chunks/another.js' }],
  };
  const renamed = { ...route, chunks: [{ ...route.chunks[0], file: 'static/chunks/new.js' }] };
  assert.equal(compare(duplicate, renamed)[0].baseline, null);
  const target = {
    ...route,
    chunks: [{ ...route.chunks[0], file: 'static/chunks/new.js' }, route.chunks[0]],
  };
  const pairs = compare(route, target);
  assert.equal(pairs[0].baseline, null);
  assert.equal(pairs[1].match, 'File path');
});

test('blank evidence clears observations; HAR excludes failed requests and malformed entries', () => {
  const route = makeBuild().routes[0];
  assert.deepEqual(observedAssets('  \n\t'), []);
  const har = JSON.stringify({
    log: {
      entries: [
        null,
        {
          request: { url: 'https://example.test/_next/' + file + '?v=1' },
          response: { status: 200 },
        },
        { request: { url: 'https://example.test/missing.js' }, response: { status: 404 } },
        { request: { url: 'https://example.test/wrong.js' }, response: { status: '200' } },
      ],
    },
  });
  assert.deepEqual(observedAssets(har), [file]);
  assert.deepEqual(matchObservedAssets(route, ['widget.js']), [file]);
  const ambiguous = {
    ...route,
    chunks: [...route.chunks, { ...route.chunks[0], file: 'static/chunks/other/widget.js' }],
  };
  assert.throws(() => matchObservedAssets(ambiguous, ['widget.js']), /No request matched/);
  const annotated = applyEvidence(route, { ...EMPTY_EVIDENCE, observed: [file], absent: [widget] });
  assert.equal(findSuspects(annotated.chunks[0])[0].strength, 3);
  assert.equal(route.chunks[0].observed, false);
  const unknown = applyEvidence(route, {
    ...EMPTY_EVIDENCE,
    absent: [widget],
    overrides: { [widget]: null },
  });
  assert.equal(unknown.chunks[0].modules[0].rendered, null);
  assert.equal(applyEvidence(route, EMPTY_EVIDENCE), route);
});

test('session keeps annotations scoped to build and route, filters results, and swaps selection', () => {
  const session = new ExplorerSession([makeBuild('Before', 100), makeBuild('After', 200)]);
  session.setMode('compare');
  const initial = session.select();
  session.saveEvidence(initial.target, { ...EMPTY_EVIDENCE, observed: [file], absent: [widget] });
  let model = compareSelections(session.select(), 'raw');
  assert.equal(model.ranked[0].strength, 3);
  assert.equal(model.rows[0].delta, 100);
  assert.equal(model.rows[0].baselineHits[0].strength, 1);
  assert.equal(
    filterRows(model.rows, { search: 'Widget', sort: 'size', filter: 'suspect' }).length,
    1,
  );
  session.selectRoute('target', '/other');
  model = compareSelections(session.select(), 'raw');
  assert.equal(model.ranked.length, 0);
  session.swap();
  assert.equal(session.select().baseline.route.path, '/other');
  session.add(makeBuild('Imported'), '');
  assert.equal(session.select().target.build.name, 'Imported');
});

test('snapshot use case depends on an injected source; rejects diagnostics before export', async () => {
  let exported = 0;
  const source = {
    version: '16.5.3',
    list: async () => [{ name: 'new' }, { name: 'old' }],
    export: async (snapshot) => {
      exported++;
      return makeBuild(snapshot.name);
    },
  };
  await assert.rejects(
    loadBuilds(source, { names: [], diagnostics: async () => makeBuild() }),
    /exactly one/,
  );
  assert.equal(exported, 0);
  const builds = await loadBuilds(source, { names: [] });
  assert.deepEqual(
    builds.map((build) => build.name),
    ['old', 'new'],
  );
});

test('accepts webpack client stats and detects dynamic reasons', () => {
  const build = parse(
    JSON.stringify({
      entrypoints: { 'app/page': { chunks: [1] } },
      assets: [{ name: file, size: 12 }],
      chunks: [
        { id: 1, files: [file], initial: true, children: [2] },
        { id: 2, files: ['static/chunks/lazy.js'], initial: false },
      ],
      modules: [
        { name: widget, chunks: [1], reasons: [{ moduleName: 'registry', type: 'import()' }] },
      ],
    }),
  );
  assert.equal(build.routes[0].path, '/');
  assert.equal(build.routes[0].chunks[0].sizes.stat, 12);
  assert.equal(build.routes[0].chunks[0].modules[0].lazy, true);
  assert.equal(build.routes[0].chunks[1].phase, 'async');
});

test('summary suppresses incomparable deltas and pagination clamps requested pages', () => {
  const session = new ExplorerSession([makeBuild('Before', 100), makeBuild('After', 200)]);
  session.setMode('compare');
  const model = compareSelections(session.select(), 'raw');
  assert.equal(summarize(model, 'raw', 'all').delta, 100);
  assert.equal(summarize(model, 'gzip', 'all').delta, null);
  assert.deepEqual(paginate([1, 2, 3], 99, 2), { page: 1, pages: 2, items: [3], count: 3 });
});

test('inspect mode uses only the current build and comparison is explicit', () => {
  const session = new ExplorerSession([makeBuild('Before', 100), makeBuild('After', 200)]);
  assert.equal(session.state.mode, 'inspect');
  const current = compareSelections(session.select(), 'raw');
  assert.equal(current.baseline, null);
  assert.equal(current.rows[0].left, null);
  assert.equal(summarize(current, 'raw', 'all').delta, null);
  assert.equal(summarize(current, 'raw', 'all').added, 0);
  session.setMode('compare');
  assert.equal(summarize(compareSelections(session.select(), 'raw'), 'raw', 'all').delta, 100);
  session.add(makeBuild('Third', 300), '');
  assert.equal(session.select().baseline.build.name, 'Before');
  session.setMode('inspect');
  assert.equal(session.select().baseline, null);
  assert.equal(session.select().target.build.name, 'Third');
});

test('package attribution retains pnpm versions and counts per-output source parts once', async () => {
  const { packageIdentity, aggregateModules } =
    await import('../dist/src/domain/module-attribution.js');
  const path =
    '[project]/node_modules/.pnpm/@scope+chart@2.1.0_react@19.0.0/node_modules/@scope/chart/index.js';
  assert.equal(packageIdentity(path).name, '@scope/chart');
  assert.equal(packageIdentity(path).version, '2.1.0');
  assert.equal(packageIdentity('[project]/packages/widgets/src/index.ts').kind, 'workspace');
  assert.equal(packageIdentity('[project]/node_modules/react/index.js').version, null);
  const route = normalize({
    routes: [
      {
        path: '/',
        chunks: [
          {
            file: 'static/chunks/a.js',
            phase: 'initial',
            sizes: { attributed: 50 },
            modules: [
              { id: 'one', path, bytes: 50 },
              { id: 'two', path, bytes: 50 },
            ],
          },
          {
            file: 'static/chunks/b.js',
            phase: 'async',
            sizes: { attributed: 20 },
            modules: [{ path, bytes: 20 }],
          },
          {
            file: 'static/chunks/c.js',
            phase: 'async',
            modules: [{ path: path.replace('2.1.0', '3.0.0'), bytes: 40 }],
          },
        ],
      },
    ],
  }).routes[0];
  const groups = aggregateModules(route, 'package');
  assert.equal(groups.length, 2);
  assert.equal(groups[0].bytes, 70);
  assert.equal(groups[0].initialBytes, 50);
  assert.equal(groups[0].occurrences.length, 2);
  assert.equal(aggregateModules(route, 'module', 'initial')[0].bytes, 50);
});

test('route overview counts shared assets once per route and respects scope', async () => {
  const { routeOverview } = await import('../dist/src/domain/route-overview.js');
  const build = normalize({
    routes: [
      {
        path: '/',
        chunks: [
          { file: 'static/chunks/shared.js', bytes: 100, phase: 'initial' },
          { file: 'static/chunks/home.js', bytes: 50, phase: 'async' },
        ],
      },
      {
        path: '/other',
        chunks: [
          { file: '/_next/static/chunks/shared.js', bytes: 100, phase: 'initial' },
          { file: 'static/chunks/other.js', bytes: 25, phase: 'initial' },
        ],
      },
    ],
  });
  const all = routeOverview(build, 'raw', 'all');
  assert.equal(all[0].path, '/');
  assert.equal(all[0].sharedBytes, 100);
  assert.equal(all[0].sharedChunks, 1);
  assert.equal(routeOverview(build, 'raw', 'initial').find((x) => x.path === '/').bytes, 100);
});

test('treemap preserves area and omits unavailable sizes', async () => {
  const { layoutTreemap } = await import('../dist/src/domain/treemap.js');
  const tiles = layoutTreemap(
    [
      { name: 'large', bytes: 75 },
      { name: 'small', bytes: 25 },
      { name: 'unknown', bytes: null },
    ],
    100,
    40,
  );
  assert.equal(tiles.length, 2);
  assert.equal(tiles[0].width * tiles[0].height, 3000);
  assert.equal(tiles[1].width * tiles[1].height, 1000);
  assert.deepEqual(layoutTreemap([], 0, 40), []);
});

test('opportunities distinguish observed evidence from shared attribution', async () => {
  const { opportunities } = await import('../dist/src/domain/opportunities.js');
  const build = normalize({
    routes: ['/', '/other'].map((path) => ({
      path,
      chunks: [
        {
          file: 'static/chunks/a.js',
          phase: 'observed',
          observed: true,
          sizes: { attributed: 50 },
          modules: [
            { path: 'node_modules/chart/index.js', bytes: 40, lazy: true, rendered: false },
          ],
        },
      ],
    })),
  });
  const leads = opportunities(build);
  assert.equal(leads[0].kind, 'observed-eager');
  assert.deepEqual(leads[0].routes, ['/', '/other']);
  assert.equal(leads[1].kind, 'shared-dependency');
  assert.equal(leads[1].bytes, 40);
});

test('import chains follow known edges and terminate cycles and depth limits', async () => {
  const { importChains, locateModule } = await import('../dist/src/domain/import-chain.js');
  const route = normalize({
    routes: [
      {
        path: '/',
        chunks: [
          {
            file: 'static/chunks/a.js',
            modules: [
              { path: 'a', imports: [{ path: 'b', kind: 'async' }] },
              { path: 'b', imports: [{ path: 'c', kind: 'sync' }] },
              { path: 'c', imports: [{ path: 'b', kind: 'sync' }] },
            ],
          },
        ],
      },
    ],
  }).routes[0];
  const chains = importChains(route, 'a');
  assert.equal(chains[0].end, 'cycle');
  assert.deepEqual(
    chains[0].steps.map((x) => x.path),
    ['a', 'b', 'c', 'b'],
  );
  assert.equal(importChains(route, 'a', 2)[0].end, 'limit');
  assert.equal(locateModule(route, 'b').file, 'static/chunks/a.js');
  assert.deepEqual(importChains(route, 'missing'), []);
});

const makeComparisonRoute = (filename, modules) =>
  normalize({ routes: [{ path: '/', chunks: [{ file: filename, modules }] }] }).routes[0];

test('module comparison survives chunk renames and keeps unknown sizes unknown', async () => {
  const { compareAttribution } = await import('../dist/src/domain/attribution-comparison.js');
  const before = makeComparisonRoute('old.js', [
    { path: 'src/a.ts', bytes: 100 },
    { path: 'src/removed.ts', bytes: 50 },
    { path: 'src/unknown.ts' },
  ]);
  const after = makeComparisonRoute('new.js', [
    { path: 'src/a.ts', bytes: 70 },
    { path: 'src/added.ts', bytes: 20 },
    { path: 'src/unknown.ts', bytes: 10 },
  ]);
  const changes = compareAttribution(before, after, 'module', 'all');
  assert.equal(changes.find((x) => x.after?.name === 'src/a.ts').delta, -30);
  assert.equal(changes.find((x) => x.before?.name === 'src/removed.ts').delta, -50);
  assert.equal(changes.find((x) => x.after?.name === 'src/added.ts').delta, 20);
  assert.equal(changes.find((x) => x.after?.name === 'src/unknown.ts').delta, null);
});

test('opportunity ranking includes saved route observations without leaking to other routes', async () => {
  const { opportunities } = await import('../dist/src/domain/opportunities.js');
  const build = parse(
    JSON.stringify({
      name: 'Test',
      routes: ['/a', '/b'].map((path) => ({
        path,
        chunks: [
          {
            file: 'static/chunks/widget.js',
            phase: 'render',
            modules: [{ path: 'src/Widget.tsx', lazy: true, bytes: 100 }],
          },
          {
            file: 'static/chunks/other-widget.js',
            phase: 'render',
            modules: [{ path: 'src/Widget.tsx', lazy: true, bytes: 100 }],
          },
        ],
      })),
    }),
  );
  const evidence = new Map([
    [
      '/b',
      {
        patterns: '',
        observed: ['static/chunks/widget.js'],
        absent: ['src/Widget.tsx'],
        overrides: {},
      },
    ],
  ]);
  const [lead] = opportunities(build, 'all', evidence);
  assert.equal(lead.kind, 'observed-eager');
  assert.deepEqual(lead.routes, ['/b', '/a']);
  assert.equal(opportunities(build)[0].kind, 'lazy-candidate');
});

test('prefers customer pages, groups system routes and honors a configured default', async () => {
  const { preferredRoute, routeGroup } = await import('../dist/src/domain/route-selection.js');
  const routes = ['/_not-found', '/api/health', '/products/[id]', '/catalog', '/'].map((path) => ({
    path,
    chunks: [],
    total: null,
    note: '',
    unknownGroupCoverage: false,
  }));
  assert.equal(preferredRoute(routes).path, '/');
  assert.equal(preferredRoute(routes, '/products/[id]').path, '/products/[id]');
  assert.equal(preferredRoute(routes.filter((r) => r.path !== '/')).path, '/catalog');
  assert.equal(routeGroup('/_not-found'), 'Internal routes');
  assert.equal(routeGroup('/api/health'), 'API routes');
  assert.equal(routeGroup('/products/[id]'), 'Dynamic pages');
  const build = { name: 'Routes', format: 'test', routes };
  const session = new ExplorerSession([build], null, '/products/[id]');
  assert.equal(session.select().target.route.path, '/products/[id]');
  session.selectRoute('target', '/catalog');
  assert.equal(session.select().target.route.path, '/catalog');
});

test('explains capture differences and builds a shell-safe reopening command', async () => {
  const { captureDifferences, captureInvocation } =
    await import('../dist/src/domain/capture-details.js');
  const capture = {
    id: 'one',
    app: 'web',
    nextVersion: '16.5.3',
    analyzerOptions: ['--output'],
    configurationFingerprint: 'a',
    configurationFiles: ['app/package.json'],
  };
  const before = { ...makeBuild(), capture };
  const after = {
    ...makeBuild(),
    capture: {
      ...capture,
      id: 'two',
      nextVersion: '16.5.4',
      configurationFingerprint: 'b',
      configurationFiles: ['workspace/pnpm-lock.yaml'],
    },
  };
  assert.match(captureDifferences(before, after).join(' '), /Next.js versions differ/);
  assert.match(captureDifferences(before, after).join(' '), /Newly covered files/);
  assert.match(captureInvocation(after, before, "/it's"), /--capture 'one' --capture 'two'/);
  assert.ok(captureInvocation(after, before, "/it's").includes("'\\''"));
  assert.equal(captureInvocation(makeBuild(), null, '/'), null);
});

const regressionBuild = (entries) =>
  normalize({
    name: 'fixture',
    routes: entries.map(([path, bytes]) => ({
      path,
      chunks: [{ file: 'static/chunks/a.js', phase: 'initial', bytes }],
    })),
  });
test('route regressions rank comparable changes and identify new, removed and incompatible routes', async () => {
  const { routeRegressions } = await import('../dist/src/domain/route-regressions.js');
  const a = regressionBuild([
    ['/big', 100],
    ['/small', 100],
    ['/gone', 20],
    ['/missing', 10],
  ]);
  const b = regressionBuild([
    ['/big', 300],
    ['/small', 120],
    ['/new', 90],
    ['/missing', null],
  ]);
  const result = routeRegressions(a, b, 'raw', 'all');
  assert.equal(result.routes[0].path, '/big');
  assert.equal(result.routes[0].delta, 200);
  assert.equal(result.routes.find((r) => r.path === '/gone').status, 'removed');
  assert.equal(result.routes.find((r) => r.path === '/new').status, 'added');
  assert.equal(result.routes.find((r) => r.path === '/missing').delta, null);
  const conflict = routeRegressions(a, { ...b, format: 'different' }, 'raw', 'all');
  assert.equal(conflict.routes.find((r) => r.path === '/big').delta, null);
  assert.ok(conflict.warnings.includes('Analyzer formats differ.'));
});

test('explains partial and ambiguous evidence matches without promoting ambiguous names', async () => {
  const { explainAssetMatches } = await import('../dist/src/domain/evidence.js');
  const route = makeBuild().routes[0];
  const duplicate = { ...route.chunks[0], file: 'static/chunks/other/widget.js' };
  const report = explainAssetMatches({ ...route, chunks: [...route.chunks, duplicate] }, [
    file,
    'widget.js',
    'missing.js',
    file + '?cache=1',
  ]);
  assert.deepEqual([report.matched, report.unmatched, report.ambiguous], [1, 1, 1]);
  assert.equal(report.matches.find((item) => item.status === 'ambiguous').asset, null);
  assert.equal(report.matches.find((item) => item.status === 'ambiguous').candidates.length, 2);
});

const changeFixture = (items) =>
  normalize({
    name: 'changes',
    routes: [
      {
        path: '/',
        chunks: items.map(([filename, key, bytes]) => ({
          file: 'static/chunks/' + filename,
          key,
          bytes,
          phase: 'initial',
        })),
      },
    ],
  }).routes[0];

test('chunk change analysis separates additions, removals and ambiguous identities', async () => {
  const { chunkChangeKinds } = await import('../dist/src/domain/chunk-changes.js');
  const before = changeFixture([
    ['old.js', 'old', 100],
    ['dup1.js', 'duplicate', 10],
    ['dup2.js', 'duplicate', 20],
  ]);
  const after = changeFixture([
    ['new.js', 'new', 300],
    ['dup3.js', 'duplicate', 30],
  ]);
  const pairs = compare(before, after);
  const kinds = chunkChangeKinds(pairs, before, after);
  assert.equal(kinds[0], 'added');
  assert.equal(kinds[1], 'uncertain');
  assert.ok(kinds.includes('removed'));
  assert.ok(kinds.filter((kind) => kind === 'uncertain').length >= 2);
});

test('opens a comparison with a distinct pinned reference', () => {
  const base = {
    name: 'base',
    format: 'test',
    routes: [{ path: '/', chunks: [] }],
    capture: { id: 'base' },
  };
  const current = { ...base, name: 'current', capture: { id: 'current' } };
  const session = new ExplorerSession([base, current], 'base', null, true);
  assert.equal(session.state.mode, 'compare');
  assert.equal(session.select().baseline.build.name, 'base');
  assert.equal(session.select().target.build.name, 'current');
  assert.throws(() => new ExplorerSession([base], 'base', null, true), /distinct/);
});
