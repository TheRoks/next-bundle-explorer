import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { parse } from '../dist/src/infrastructure/formats/parse.js';
import { startServer } from '../dist/src/infrastructure/node/server.js';

const widget = 'src/components/Widget.tsx';
const createBuild = (name, bytes) =>
  parse(
    JSON.stringify({
      name,
      routes: [
        {
          path: '/',
          chunks: [
            {
              file: 'static/chunks/widget.js',
              bytes,
              phase: 'render',
              modules: [
                {
                  path: widget,
                  bytes: 8000,
                  lazy: true,
                  imports: [{ path: 'src/registry.ts', kind: 'async' }],
                },
              ],
            },
            { file: 'static/chunks/runtime.js', bytes: 1000, phase: 'bootstrap' },
          ],
        },
        {
          path: '/insurance',
          chunks: [{ file: 'static/chunks/insurance.js', bytes: 2000, phase: 'initial' }],
        },
      ],
    }),
  );

test('dashboard compares, filters, inspects, records evidence and imports data', async (t) => {
  const { server, url } = await startServer(
    [createBuild('Before', 12000), createBuild('After', 24000)],
    0,
  );
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() =>
    document.getElementById('row-count')?.textContent?.includes('2 of 2'),
  );
  await page.locator('[data-data-view=opportunities]').click();
  assert.match(await page.locator('#opportunities-list').innerText(), /Verify initial requests/);
  await page.locator('[data-opportunity]').first().click();
  assert.equal(await page.locator('#attribution').isVisible(), true);
  await page.locator('[data-data-view=treemap]').click();
  await page.locator('#treemap-legend [data-tree-index]').first().click();
  assert.equal(await page.locator('#treemap-back').isVisible(), true);
  await page.locator('#treemap-back').click();
  await page.locator('[data-data-view=routes]').click();
  assert.match(await page.locator('#routes-rows').innerText(), /insurance/);
  await page.locator('#routes-rows [data-route="/insurance"]').first().click();
  assert.equal(await page.locator('#target-route').inputValue(), '/insurance');
  await page.locator('#target-route').selectOption('/');
  await page.locator('#attribution').waitFor();
  await page.locator('[data-data-view=modules]').click();
  assert.match(await page.locator('#attribution-rows').innerText(), /Widget/);
  await page.locator('[data-data-view=chunks]').click();
  await page.locator('#row-count').waitFor();
  await page.waitForFunction(() =>
    document.getElementById('row-count').textContent.includes('2 of 2'),
  );
  assert.match(await page.locator('#stats').innerText(), /Initial JS candidates/);
  assert.equal(await page.locator('#reference-controls').isVisible(), false);
  assert.doesNotMatch(await page.locator('#rows').innerText(), /Added|Removed/);
  await page.locator('#compare-mode').click();
  assert.equal(await page.locator('#reference-controls').isVisible(), true);
  assert.match(await page.locator('#stats').innerText(), /Reference/);
  await page.locator('[data-data-view=modules]').click();
  assert.equal(await page.locator('#attribution th.compare-column').isVisible(), true);
  await page.locator('[data-data-view=chunks]').click();
  assert.match(await page.locator('#stats').innerText(), /11.7 KiB/);
  await page.locator('#search').fill('Widget');
  assert.match(await page.locator('#row-count').textContent(), /1 of 2/);
  await page.locator('#rows .chunk-link').click();
  assert.match(await page.locator('#detail-dialog').innerText(), /Widget/);
  await page.locator('#detail-modules summary').first().click();
  assert.match(await page.locator('#detail-modules').innerText(), /src\/registry.ts/);
  await page.locator('.import-chain summary').first().click();
  await page.locator('.import-chain .chain-path').first().waitFor();
  assert.match(await page.locator('.import-chain').first().innerText(), /src\/registry.ts/);
  await page.locator('#detail-dialog [data-close]').click();
  await page.locator('#search').fill('');
  await page.locator('#evidence').click();
  await page.locator('#observed').fill('static/chunks/widget.js');
  await page.locator('#absent').fill(widget);
  await page.locator('#evidence-form button[type=submit]').click();
  assert.match(await page.locator('#suspect-list').innerText(), /Observed eager/);
  await page.locator('[data-data-view=opportunities]').click();
  assert.match(await page.locator('#opportunities-list').innerText(), /Observed eager/);
  await page.locator('[data-data-view=chunks]').click();
  await page.locator('#evidence').click();
  await page.locator('#observed').fill('');
  await page.locator('#absent').fill('');
  await page.locator('#evidence-form button[type=submit]').click();
  assert.doesNotMatch(await page.locator('#suspect-list').innerText(), /Observed eager/);
  await page.locator('#evidence').click();
  await page.locator('#observed').fill('static/chunks/widget.js');
  await page.locator('#absent').fill(widget);
  await page.locator('#evidence-form button[type=submit]').click();
  await page.locator('#show-suspects').click();
  assert.match(await page.locator('#row-count').textContent(), /1 of 2/);
  await page.locator('#target-route').selectOption('/insurance');
  assert.equal(await page.locator('#suspect-list .suspect-row').count(), 0);
  await page.locator('#swap').click();
  assert.equal(await page.locator('#baseline-route').inputValue(), '/insurance');
  await page.locator('#open-import').click();
  await page.locator('#paste').fill(
    JSON.stringify({
      name: 'Imported',
      routes: [
        { path: '/', chunks: [{ file: 'static/chunks/new.js', bytes: 4096, phase: 'initial' }] },
      ],
    }),
  );
  await page.locator('#submit-import').click();
  await page.waitForFunction(() =>
    document.querySelector('#target-build').selectedOptions[0].textContent.includes('Imported'),
  );
  assert.match(await page.locator('#rows').innerText(), /new.js/);
  await page.locator('#open-import').click();
  await page.locator('#files').setInputFiles({
    name: 'compressed.json.gz',
    mimeType: 'application/gzip',
    buffer: gzipSync(
      JSON.stringify({
        name: 'Compressed',
        routes: [
          {
            path: '/',
            chunks: [{ file: 'static/chunks/compressed.js', phase: 'initial', bytes: 1024 }],
          },
        ],
      }),
    ),
  });
  await page.locator('#submit-import').click();
  await page.waitForFunction(() =>
    document.querySelector('#target-build').selectedOptions[0].textContent.includes('Compressed'),
  );
  assert.match(await page.locator('#rows').innerText(), /compressed.js/);
  await page.locator('#inspect-mode').click();
  assert.equal(await page.locator('#reference-controls').isVisible(), false);
  assert.doesNotMatch(await page.locator('#rows').innerText(), /Added|Removed/);
  assert.deepEqual(errors, []);
});

test('dependency version view opens an affected route', async (t) => {
  const build = parse(
    JSON.stringify({
      name: 'Versions',
      routes: [
        {
          path: '/',
          chunks: [
            {
              file: 'static/chunks/a.js',
              phase: 'initial',
              modules: ['1.0.0', '2.0.0'].map((version) => ({
                path: 'node_modules/.pnpm/lib@' + version + '/node_modules/lib/index.js',
                bytes: 100,
              })),
            },
          ],
        },
      ],
    }),
  );
  const { server, url } = await startServer([build], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForFunction(() =>
    document.getElementById('context')?.textContent?.includes('LOCAL SNAPSHOTS'),
  );
  await page.locator('[data-data-view=versions]').click();
  assert.match(await page.locator('#versions-list').innerText(), /1.0.0[\s\S]*2.0.0/);
  await page.locator('[data-version-package]').first().click();
  assert.equal(await page.locator('#attribution').isVisible(), true);
  assert.match(await page.locator('#attribution-rows').innerText(), /lib/);
});

test('source links use the configured root for project modules', async (t) => {
  const build = parse(
    JSON.stringify({
      name: 'Source',
      routes: [
        {
          path: '/',
          chunks: [
            {
              file: 'static/chunks/a.js',
              phase: 'initial',
              modules: [
                { path: '[project]/src/My Widget.tsx', bytes: 100 },
                { path: '[runtime]/generated', bytes: 20 },
              ],
            },
          ],
        },
      ],
    }),
  );
  const { server, url } = await startServer([build], 0, { sourceRoot: '/work/app' });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForFunction(() =>
    document.getElementById('context')?.textContent?.includes('LOCAL SNAPSHOTS'),
  );
  await page.locator('[data-data-view=chunks]').click();
  await page.locator('#rows .chunk-link').first().click();
  assert.equal(await page.locator('#detail-modules a[href^="vscode:"]').count(), 1);
  assert.equal(
    await page.locator('#detail-modules a[href^="vscode:"]').getAttribute('href'),
    'vscode://file/work/app/src/My%20Widget.tsx',
  );
});

test('theme and filters survive a reload on the same origin', async (t) => {
  const { server, url } = await startServer([createBuild('Preferences', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForFunction(() =>
    document.getElementById('context')?.textContent?.includes('LOCAL SNAPSHOTS'),
  );
  await page.locator('#theme').selectOption('dark');
  await page.locator('#scope').selectOption('initial');
  await page.locator('[data-data-view=chunks]').click();
  await page.locator('#search').fill('Widget');
  await page.reload();
  await page.waitForFunction(() =>
    document.getElementById('context')?.textContent?.includes('LOCAL SNAPSHOTS'),
  );
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  assert.equal(await page.locator('#theme').inputValue(), 'dark');
  assert.equal(await page.locator('#scope').inputValue(), 'initial');
  assert.equal(await page.locator('#search').inputValue(), 'Widget');
  await page.locator('#theme').selectOption('light');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
});

test('client boundaries link to the matching chunk', async (t) => {
  const build = parse(
    JSON.stringify({
      name: 'Boundary',
      routes: [
        {
          path: '/',
          boundaries: [{ path: 'src/Widget.tsx', importers: ['src/page.tsx'] }],
          chunks: [
            {
              file: 'static/chunks/a.js',
              phase: 'initial',
              modules: [{ path: 'src/Widget.tsx', bytes: 100 }],
            },
          ],
        },
      ],
    }),
  );
  const { server, url } = await startServer([build], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForFunction(() =>
    document.getElementById('context')?.textContent?.includes('LOCAL SNAPSHOTS'),
  );
  await page.locator('[data-data-view=boundaries]').click();
  assert.match(await page.locator('#boundaries-list').innerText(), /src\/page.tsx/);
  await page.locator('[data-boundary]').click();
  assert.equal(await page.locator('#detail-dialog').isVisible(), true);
});

test('dashboard reflows at 320 CSS pixels and restores treemap keyboard focus', async (t) => {
  const { server, url } = await startServer([createBuild('Narrow', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 900 } });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#target-route')?.options.length > 0);
  const assertReflow = async () => {
    const { width, scrollWidth } = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.ok(scrollWidth <= width, `Page width ${scrollWidth} exceeds viewport ${width}`);
  };
  await assertReflow();
  await page.locator('#compare-mode').click();
  await assertReflow();
  await page.locator('[data-data-view=treemap]').click();
  const source = page.locator('#treemap-legend [data-tree-index]').first();
  await source.focus();
  await page.keyboard.press('Enter');
  assert.equal(
    await page.locator('#treemap-back').evaluate((e) => e === document.activeElement),
    true,
  );
  await page.keyboard.press('Enter');
  assert.equal(await source.evaluate((e) => e === document.activeElement), true);
  await assertReflow();
  await page.locator('[data-data-view=chunks]').click();
  await assertReflow();
});

test('opens the configured route and groups internal and API routes', async (t) => {
  const build = parse(
    JSON.stringify({
      name: 'Routes',
      routes: ['/_not-found', '/api/health', '/products/[id]', '/catalog'].map((path) => ({
        path,
        chunks: [],
      })),
    }),
  );
  const { server, url } = await startServer([build], 0, { defaultRoute: '/products/[id]' });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#target-route')?.options.length > 0);
  assert.equal(await page.locator('#target-route').inputValue(), '/products/[id]');
  assert.deepEqual(
    await page
      .locator('#target-route optgroup')
      .evaluateAll((groups) => groups.map((group) => group.label)),
    ['Pages', 'Dynamic pages', 'API routes', 'Internal routes'],
  );
});

test('chart has a ranked keyboard list with phase and flag status', async (t) => {
  const { server, url } = await startServer([createBuild('Chart', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('.chart-list summary').click();
  const item = page.locator('.chart-list li button').first();
  assert.match(await item.innerText(), /Render-dependent.*Flagged/);
  await item.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#detail-dialog').isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await item.evaluate((element) => element === document.activeElement), true);
  await page.locator('[data-data-view=chunks]').click();
  assert.equal(await page.locator('#rows tr').first().locator('button').count(), 1);
});

test('shows selected capture identity and configuration differences', async (t) => {
  const capture = {
    id: '00000000-0000-4000-8000-000000000001',
    app: 'web',
    nextVersion: '16.5.3',
    branch: 'main',
    commit: 'abc123',
    dirty: false,
    createdAt: '2026-01-01T00:00:00Z',
    analyzerOptions: ['--output'],
    configurationFingerprint: 'a'.repeat(64),
    configurationFiles: ['workspace/pnpm-lock.yaml'],
  };
  const first = { ...createBuild('Before', 12000), capture };
  const second = {
    ...createBuild('After', 24000),
    capture: {
      ...capture,
      id: '00000000-0000-4000-8000-000000000002',
      configurationFingerprint: 'b'.repeat(64),
    },
  };
  const { server, url } = await startServer([first, second], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('#compare-mode').click();
  await page.locator('#capture-details > summary').click();
  assert.match(await page.locator('#capture-details-content').innerText(), /fingerprints differ/);
  assert.match(
    await page.locator('#capture-details-content').innerText(),
    /workspace\/pnpm-lock.yaml/,
  );
  assert.match(
    await page.locator('.capture-command').inputValue(),
    /--capture '00000000-0000-4000-8000-000000000001'.*--capture '00000000-0000-4000-8000-000000000002'/,
  );
});

test('investigation navigation leads with routes and a contextual action', async (t) => {
  const { server, url } = await startServer([createBuild('Investigation', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('#routes-view').waitFor();
  assert.equal(await page.locator('[data-data-view=routes]').getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('#next-action-description').innerText(), /Unverified/);
  await page.locator('#next-action').click();
  assert.equal(await page.locator('#evidence-dialog').isVisible(), true);
  await page.keyboard.press('Escape');
  await page.locator('[data-data-view=opportunities]').click();
  assert.match(await page.locator('#opportunities-list').innerText(), /Unverified/);
});

test('comparison opens on ranked route changes and drills into the matching route', async (t) => {
  const { server, url } = await startServer(
    [createBuild('Before', 12000), createBuild('After', 24000)],
    0,
  );
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('#compare-mode').click();
  assert.match(await page.locator('#routes-rows tr').first().innerText(), /\+11\.7 KiB/);
  assert.match(await page.locator('#routes-warning').innerText(), /provenance/);
  await page.locator('#routes-rows [data-route="/"]').click();
  assert.equal(await page.locator('[data-data-view=modules]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#baseline-route').inputValue(), '/');
});

test('evidence preview reports unmatched requests and exports only sanitized matches', async (t) => {
  const { server, url } = await startServer([createBuild('Evidence', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ acceptDownloads: true });
  await page.goto(url);
  await page.locator('#evidence').click();
  await page
    .locator('#observed')
    .fill('static/chunks/widget.js\nhttps://private.example/missing.js?token=secret');
  assert.match(await page.locator('#evidence-match-preview').innerText(), /1 matched.*1 unmatched/);
  await page.locator('#evidence-form button[type=submit]').click();
  assert.match(await page.locator('#evidence-summary').innerText(), /1 matched.*1 unmatched/);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export-evidence').click();
  const download = await downloadPromise;
  const { readFile } = await import('node:fs/promises');
  const data = await readFile(await download.path(), 'utf8');
  assert.match(data, /static\/chunks\/widget.js/);
  assert.doesNotMatch(data, /private.example|secret|missing.js/);
});

test('chunk comparison exposes added and removed filters and sizes', async (t) => {
  const before = parse(
    JSON.stringify({
      name: 'Before',
      routes: [
        {
          path: '/',
          chunks: [{ file: 'static/chunks/old.js', key: 'old', bytes: 100, phase: 'initial' }],
        },
      ],
    }),
  );
  const after = parse(
    JSON.stringify({
      name: 'After',
      routes: [
        {
          path: '/',
          chunks: [{ file: 'static/chunks/new.js', key: 'new', bytes: 500, phase: 'initial' }],
        },
      ],
    }),
  );
  const { server, url } = await startServer([before, after], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('#compare-mode').click();
  await page.locator('[data-data-view=chunks]').click();
  assert.match(
    await page.locator('#chunk-change-summary').innerText(),
    /1 added · 500 B.*1 removed · 100 B/,
  );
  await page.locator('[data-filter=added]').click();
  assert.match(await page.locator('#rows').innerText(), /new.js/);
  assert.doesNotMatch(await page.locator('#rows').innerText(), /old.js/);
  await page.locator('[data-filter=removed]').click();
  assert.match(await page.locator('#rows').innerText(), /old.js/);
});

test('dashboard filters post-interaction chunks without marking them initially observed', async (t) => {
  const { server, url } = await startServer([createBuild('Interaction', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('#evidence').click();
  await page.locator('#interaction').fill('static/chunks/widget.js');
  await page.locator('#evidence-form button[type=submit]').click();
  await page.locator('[data-data-view=chunks]').click();
  await page.locator('[data-filter=interaction]').click();
  assert.match(await page.locator('#rows').innerText(), /widget.js[\s\S]*After interaction/);
  assert.doesNotMatch(await page.locator('#suspect-list').innerText(), /Observed eager/);
  await page.locator('#rows .chunk-link').click();
  assert.match(await page.locator('#detail-dialog').innerText(), /Requested after interaction/);
});

test('loads only selected graphs and fetches another build when selected', async (t) => {
  const { server, url } = await startServer(
    [createBuild('First', 1000), createBuild('Middle', 2000), createBuild('Latest', 3000)],
    0,
  );
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const requests = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/builds/')) requests.push(request.url());
  });
  await page.goto(url);
  await page.locator('#target-build').waitFor();
  assert.equal(
    requests.some((requestedUrl) => requestedUrl.endsWith('snapshot-1')),
    false,
  );
  await page.locator('#target-build').selectOption('snapshot-1');
  await page.waitForFunction(
    () => document.getElementById('load-status')?.textContent === 'Build loaded.',
  );
  assert.equal(requests.filter((requestedUrl) => requestedUrl.endsWith('snapshot-1')).length, 1);
  assert.equal(await page.locator('#target-build').inputValue(), 'snapshot-1');
});

test('chunk inspector stays open while another chunk is selected', async (t) => {
  const { server, url } = await startServer([createBuild('Inspector', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('[data-data-view=chunks]').click();
  const first = page.locator('#rows [data-row]').first();
  await first.click();
  assert.equal(await page.locator('#detail-dialog').isVisible(), true);
  assert.equal(
    await page.locator('#detail-dialog').evaluate((element) => element.matches(':modal')),
    false,
  );
  await page.locator('#detail-dialog').press('Escape');
  assert.equal(await page.locator('#detail-dialog').isVisible(), false);
});

test('3D landscape loads on demand and keeps a keyboard-accessible fallback', async (t) => {
  const { server, url } = await startServer([createBuild('Landscape', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const sceneRequests = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/landscape-scene.js')) sceneRequests.push(request.url());
  });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
      return getContext.call(this, type, ...args);
    };
  });
  await page.goto(url);
  await page.locator('#target-route').waitFor();
  assert.equal(sceneRequests.length, 0);
  await page.locator('[data-data-view=landscape]').click();
  await page.waitForFunction(() =>
    document.getElementById('landscape-status')?.textContent?.includes('unavailable'),
  );
  assert.equal(sceneRequests.length, 1);
  const item = page.locator('#landscape-list .landscape-item').first();
  await item.focus();
  await item.press('Enter');
  assert.equal(
    await page.locator('[data-data-view=packages]').getAttribute('aria-pressed'),
    'true',
  );
  assert.equal(await page.locator('#landscape-view').isVisible(), false);
});

test('landscape controls rotate and reset an available scene', async (t) => {
  const { server, url } = await startServer([createBuild('Landscape', 12000)], 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('[data-data-view=landscape]').click();
  await page.locator('#landscape-controls').waitFor();
  await page.getByRole('button', { name: 'Rotate landscape left' }).click();
  await page.getByRole('button', { name: 'Rotate landscape right' }).click();
  await page.getByRole('button', { name: 'Reset view' }).click();
  assert.equal(await page.locator('#landscape-canvas canvas').count(), 1);
  await page.locator('[data-data-view=routes]').click();
  assert.equal(await page.locator('#landscape-canvas canvas').count(), 0);
});

test('compares attached scenario observations separately from build estimates', async (t) => {
  const first = createBuild('Before', 12000);
  const second = createBuild('After', 24000);
  const metadata = {
    app: 'web',
    nextVersion: '16.5.3',
    createdAt: '2026-01-01T00:00:00Z',
    configurationFingerprint: 'a'.repeat(64),
  };
  first.capture = { ...metadata, id: '00000000-0000-4000-8000-000000000001' };
  second.capture = { ...metadata, id: '00000000-0000-4000-8000-000000000002' };
  const common = {
    schemaVersion: 1,
    route: '/',
    observationMs: 2000,
    blockedExternalRequests: 0,
    policy: 'same-origin-only; service-workers blocked',
    scenario: { name: 'home', fingerprint: 'b'.repeat(64) },
    assets: ['static/chunks/app.js'],
    prefetchAssets: [],
    interaction: { action: 'click', observationMs: 1000 },
  };
  const { server, url } = await startServer([first, second], 0, {
    attachedTraces: [
      {
        ...common,
        captureId: first.capture.id,
        interactionAssets: [],
        scriptBodyBytes: { initial: 100, prefetch: 0, interaction: 0 },
      },
      {
        ...common,
        captureId: second.capture.id,
        interactionAssets: ['static/chunks/lazy.js'],
        scriptBodyBytes: { initial: 120, prefetch: 0, interaction: 30 },
      },
    ],
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator('#compare-mode').click();
  assert.match(
    await page.locator('#trace-comparison').innerText(),
    /encoded script response bodies only/,
  );
  const interaction = page.locator('#trace-comparison details').filter({ hasText: 'interaction' });
  await interaction.locator('summary').click();
  assert.match(await interaction.innerText(), /lazy.js/);
  assert.match(await page.locator('#trace-comparison').innerText(), /Build estimates/);
});

test('local links load captures outside the initial pair', async (t) => {
  const builds = ['first', 'second', 'third'].map((name, index) => ({
    ...createBuild(name, 1000 + index),
    capture: {
      id: '00000000-0000-4000-8000-00000000000' + (index + 1),
      app: 'test',
      createdAt: '2026-01-01T00:00:00Z',
      nextVersion: '16.5.3',
      branch: null,
      commit: null,
      dirty: false,
      analyzerOptions: [],
      configurationFingerprint: 'a'.repeat(64),
    },
  }));
  const { server, url } = await startServer(builds, 0);
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const query = new URLSearchParams({
    target: builds[1].capture.id,
    reference: builds[2].capture.id,
    route: '/',
    referenceRoute: '/',
    metric: 'raw',
    scope: 'all',
    view: 'modules',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url + '?' + query);
  try {
    await page.waitForFunction(
      () => document.querySelector('#target-build')?.value === 'snapshot-1',
      undefined,
      { timeout: 5000 },
    );
  } catch (error) {
    throw new Error(
      'Link did not load. Context: ' +
        (await page.locator('#context').innerText()) +
        ' · Status: ' +
        (await page.locator('#load-status').innerText()) +
        ' · Errors: ' +
        errors.join(', '),
      { cause: error },
    );
  }
  assert.equal(await page.locator('#baseline-build').inputValue(), 'snapshot-2');
  assert.equal(await page.locator('#attribution').isVisible(), true);
});
