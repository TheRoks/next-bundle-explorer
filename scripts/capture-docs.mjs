import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve as resolvePath, sep } from 'node:path';
import { chromium } from 'playwright';
import { parse } from '../dist/src/infrastructure/formats/parse.js';
import { routeTrend } from '../dist/src/domain/route-trend.js';
import { startServer } from '../dist/src/infrastructure/node/server.js';

const root = new URL('../', import.meta.url);
const examples = new URL('docs/examples/', root);
const images = process.env.DOCS_SCREENSHOT_DIR
  ? pathToFileURL(resolvePath(process.env.DOCS_SCREENSHOT_DIR) + sep)
  : new URL('docs/images/', root);
const builds = await Promise.all(
  ['before.json', 'after.json'].map(async (name) =>
    parse(await readFile(new URL(name, examples), 'utf8')),
  ),
);
const captures = new Map();
const history = Array.from({ length: 6 }, (_value, index) => {
  const build = structuredClone(builds[index % builds.length]);
  build.capture = {
    id: 'example-' + index,
    app: 'example',
    createdAt: '2026-01-0' + (index + 1) + 'T12:00:00Z',
    nextVersion: '16.5.3',
    branch: 'main',
    commit: 'abc123' + index,
    dirty: false,
    analyzerOptions: [],
    configurationFingerprint: 'a'.repeat(64),
  };
  return build;
});
const { server, url } = await startServer(builds, 0, {
  loadTrend: async (route, metric, scope) => routeTrend(history, route, metric, scope),
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1080 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requested = process.env.DOCS_SCREENSHOT_ONLY?.split(',');
  const screenshot = async (name, locator) => {
    if (requested && !requested.includes(name)) return;
    await page.evaluate(() => document.fonts.ready);
    const options = { animations: 'disabled' };
    captures.set(
      name,
      locator
        ? await locator.screenshot(options)
        : await page.screenshot({ ...options, fullPage: true }),
    );
  };

  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#target-route')?.options.length === 2);
  await page.locator('#compare-mode').click();
  await page.locator('#baseline-route').selectOption('/products');
  await page.locator('#target-route').selectOption('/products');
  await page.locator('#scope').selectOption('all');
  await screenshot('route-comparison', page.locator('#routes-view'));
  await page.locator('#evidence').click();
  await page.locator('#patterns').fill('ProductGallery, PriceHistoryChart');
  await page
    .locator('#observed')
    .fill(
      [
        'static/chunks/runtime-a29f.js',
        'static/chunks/framework-b910.js',
        'static/chunks/products-77ce.js',
        'static/chunks/gallery-c92a.js',
      ].join('\n'),
    );
  await page.locator('#interaction').fill('static/chunks/search-74ab.js');
  await page
    .locator('#absent')
    .fill('src/components/ProductGallery.tsx\nsrc/components/PriceHistoryChart.tsx');
  await screenshot('route-evidence', page.locator('#evidence-dialog'));
  await page.getByRole('button', { name: 'Apply evidence' }).click();
  assert.match(await page.locator('#stats').innerText(), /56\.0 KiB/);
  assert.match(await page.locator('#suspect-list').innerText(), /Observed eager/);
  await page.locator('[data-data-view=chunks]').click();
  await page.locator('[data-filter=all]').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot('dashboard');
  await screenshot('investigation-overview', page.locator('.overview'));
  if (await page.locator('[data-data-view=waterfall]').count()) {
    await page.locator('[data-data-view=waterfall]').click();
    await screenshot('load-waterfall', page.locator('#waterfall-view'));
  }

  if (await page.locator('[data-data-view=heatmap]').count()) {
    await page.locator('[data-data-view=heatmap]').click();
    await screenshot('diff-heatmap', page.locator('#heatmap-view'));
  }
  if (await page.locator('[data-data-view=treemap]').count()) {
    await page.locator('[data-data-view=treemap]').click();
    await screenshot('treemap-exploration', page.locator('#treemap-view'));
  }
  if (await page.locator('[data-data-view=trend]').count()) {
    await page.locator('[data-data-view=trend]').click();
    await page.locator('.trend-chart').waitFor();
    await screenshot('size-history', page.locator('#trend-view'));
  }
  if (await page.locator('[data-data-view=landscape]').count()) {
    await page.locator('[data-data-view=landscape]').click();
    await page.locator('#landscape-list .landscape-item').first().waitFor();
    await page.waitForFunction(
      () => !document.getElementById('landscape-status')?.textContent?.includes('Loading 3D'),
    );
    assert.match(await page.locator('#landscape-status').innerText(), /Height represents/);
    await screenshot('package-landscape', page.locator('#landscape-view'));
  }
  await page.locator('#show-suspects').click();
  await screenshot('suspect-filter', page.locator('#explorer'));
  await page
    .getByRole('button', { name: /gallery-c92a\.js/ })
    .first()
    .click();
  const module = page
    .locator('.detail-module')
    .filter({ hasText: 'src/components/ProductGallery.tsx' });
  if (!(await module.evaluate((element) => element.open)))
    await module.locator(':scope > summary').click();
  const chain = module.locator('.import-chain');
  if (await chain.count()) await chain.locator('summary').first().click();
  assert.match(await page.locator('#detail').innerText(), /src\/components\/registry.ts/);
  await screenshot('chunk-inspector', page.locator('#detail-dialog'));
  await screenshot('persistent-inspector', page.locator('#detail-dialog'));
  await page.locator('#detail-dialog [data-close]').click();
  await page.locator('[data-filter=interaction]').click();
  assert.match(await page.locator('#rows').innerText(), /After interaction/);
  await screenshot('interaction-chunks', page.locator('#explorer'));
  await page.locator('#open-import').click();
  await page.locator('#build-name').fill('Imported comparison');
  await page.locator('#files').setInputFiles(fileURLToPath(new URL('after.json', examples)));
  await screenshot('import-build', page.locator('#import-dialog'));

  assert.deepEqual(errors, []);
  await mkdir(images, { recursive: true });
  for (const [name, content] of captures) await writeFile(new URL(name + '.png', images), content);
  console.log('Captured ' + captures.size + ' documentation screenshots from synthetic data.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
