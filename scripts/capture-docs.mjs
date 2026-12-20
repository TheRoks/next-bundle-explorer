import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { parse } from '../dist/src/infrastructure/formats/parse.js';
import { startServer } from '../dist/src/infrastructure/node/server.js';

const root = new URL('../', import.meta.url);
const examples = new URL('docs/examples/', root);
const images = new URL('docs/images/', root);
const builds = await Promise.all(
  ['before.json', 'after.json'].map(async (name) =>
    parse(await readFile(new URL(name, examples), 'utf8')),
  ),
);
await mkdir(images, { recursive: true });
const { server, url } = await startServer(builds, 0);
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1080 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const screenshot = async (name, locator) => {
    await page.evaluate(() => document.fonts.ready);
    const options = { path: fileURLToPath(new URL(name + '.png', images)), animations: 'disabled' };
    if (locator) await locator.screenshot(options);
    else await page.screenshot({ ...options, fullPage: true });
  };

  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#target-route')?.options.length === 2);
  await page.locator('#compare-mode').click();
  await page.locator('#baseline-route').selectOption('/products');
  await page.locator('#target-route').selectOption('/products');
  await page.locator('#scope').selectOption('all');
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
  await page
    .locator('#absent')
    .fill('src/components/ProductGallery.tsx\nsrc/components/PriceHistoryChart.tsx');
  await screenshot('route-evidence', page.locator('#evidence-dialog'));
  await page.getByRole('button', { name: 'Apply evidence' }).click();
  assert.match(await page.locator('#stats').innerText(), /56\.0 KiB/);
  assert.match(await page.locator('#suspect-list').innerText(), /Observed eager/);
  await screenshot('dashboard');

  await page.locator('#show-suspects').click();
  await page.locator('#explorer').scrollIntoViewIfNeeded();
  await screenshot('suspect-filter', page.locator('#explorer'));

  await page
    .getByRole('button', { name: /gallery-c92a\.js/ })
    .first()
    .click();
  const module = page
    .locator('.detail-module')
    .filter({ hasText: 'src/components/ProductGallery.tsx' });
  await module.locator('summary').click();
  assert.match(await page.locator('#detail').innerText(), /src\/components\/registry.ts/);
  // Capture the content and its original drawer padding, omitting unused vertical space.
  const drawer = await page.locator('#detail-dialog').boundingBox();
  const detail = await page.locator('#detail').boundingBox();
  assert.ok(drawer && detail);
  await page.screenshot({
    path: fileURLToPath(new URL('chunk-inspector.png', images)),
    animations: 'disabled',
    clip: { ...drawer, height: Math.min(drawer.height, detail.height + 42) },
  });
  await page.locator('#detail-dialog [data-close]').click();
  await page.locator('#open-import').click();
  await page.locator('#build-name').fill('Imported comparison');
  await page.locator('#files').setInputFiles(fileURLToPath(new URL('after.json', examples)));
  await screenshot('import-build', page.locator('#import-dialog'));

  assert.deepEqual(errors, []);
  console.log('Captured five documentation screenshots from synthetic data.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
