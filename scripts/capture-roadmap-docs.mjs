import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve as resolvePath } from 'node:path';
import { chromium } from 'playwright';
import { parse } from '../dist/src/infrastructure/formats/parse.js';
import { startServer } from '../dist/src/infrastructure/node/server.js';

const output = resolvePath(process.env.DOCS_SCREENSHOT_DIR || 'docs/images');
const ids = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const builds = await Promise.all(
  ['before.json', 'after.json'].map(async (name, index) => {
    const build = parse(
      await readFile(new URL('../docs/examples/' + name, import.meta.url), 'utf8'),
    );
    build.capture = {
      id: ids[index],
      app: 'Example shop',
      createdAt: '2026-01-0' + (index + 1) + 'T12:00:00Z',
      nextVersion: '16.5.3',
      branch: 'main',
      commit: 'abc123' + index,
      dirty: false,
      analyzerOptions: [],
      configurationFingerprint: 'a'.repeat(64),
    };
    const route = build.routes.find((item) => item.path === '/products');
    route.boundaries = [
      { path: 'src/components/ProductGallery.tsx', importers: ['app/products/page.tsx'] },
    ];
    if (index) {
      route.boundaries.push({
        path: 'src/components/PriceHistoryChart.tsx',
        importers: ['src/components/ProductGallery.tsx'],
      });
      route.chunks.push({
        ...route.chunks[0],
        file: 'static/chunks/library-versions.js',
        modules: ['1.0.0', '2.0.0'].map((version) => ({
          path: 'node_modules/.pnpm/example-lib@' + version + '/node_modules/example-lib/index.js',
          size: 1024,
          imports: [{ path: 'src/components/ProductGallery.tsx', kind: 'import' }],
          id: version,
          lazy: null,
          rendered: null,
          component: '',
          lazyEvidence: '',
        })),
      });
    }
    return build;
  }),
);
const trace = {
  schemaVersion: 1,
  captureId: ids[1],
  route: '/products',
  observationMs: 2000,
  blockedExternalRequests: 0,
  policy: 'same-origin-only; service-workers blocked',
  assets: [
    'static/chunks/runtime-a29f.js',
    'static/chunks/framework-b910.js',
    'static/chunks/products-77ce.js',
  ],
  interactionAssets: ['static/chunks/search-74ab.js'],
  requests: [
    {
      asset: 'static/chunks/runtime-a29f.js',
      phase: 'initial',
      startMs: 15,
      durationMs: 30,
      bodyBytes: 16384,
      initiator: 'parser',
    },
    {
      asset: 'static/chunks/framework-b910.js',
      phase: 'initial',
      startMs: 28,
      durationMs: 90,
      bodyBytes: 66560,
      initiator: 'parser',
    },
    {
      asset: 'static/chunks/products-77ce.js',
      phase: 'initial',
      startMs: 60,
      durationMs: 35,
      bodyBytes: 12288,
      initiator: 'script',
    },
    {
      asset: 'static/chunks/search-74ab.js',
      phase: 'interaction',
      startMs: 600,
      durationMs: 40,
      bodyBytes: 13312,
      initiator: 'script',
    },
  ],
};
const { server, url } = await startServer(builds, 0, { attachedTraces: [trace] });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#target-route')?.options.length === 2);
  await page.locator('#compare-mode').click();
  await page.locator('#baseline-route').selectOption('/products');
  await page.locator('#target-route').selectOption('/products');
  await mkdir(output, { recursive: true });
  const capture = async (name, locator) => {
    await locator.screenshot({ path: resolvePath(output, name + '.png'), animations: 'disabled' });
  };
  await capture('guided-investigation', page.locator('.next-action'));
  await page.locator('#open-command').click();
  await page.locator('#command-query').fill('Gallery');
  await capture('command-search', page.locator('#command-dialog'));
  await page.keyboard.press('Escape');
  await page.locator('[data-data-view=waterfall]').click();
  await capture('timed-waterfall', page.locator('#waterfall-view'));
  await page.locator('[data-data-view=versions]').click();
  await capture('duplicate-dependencies', page.locator('#versions-view'));
  await page.locator('[data-data-view=boundaries]').click();
  await capture('boundary-comparison', page.locator('#boundaries-view'));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
