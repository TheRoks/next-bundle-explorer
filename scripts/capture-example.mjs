import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = await mkdtemp(join(tmpdir(), 'bundle-example-'));
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', CI: 'true' };
let server;
let browser;
try {
  await cp(join(root, 'examples/smoke-app'), app, {
    recursive: true,
    filter: (path) => !/[/\\](node_modules|\.next|pnpm-lock\.yaml)([/\\]|$)/.test(path),
  });
  for (const args of [['install', '--ignore-workspace'], ['build']])
    execFileSync('pnpm', args, { cwd: app, env, stdio: 'inherit' });

  // Launch Next directly so cleanup terminates the server process.
  server = spawn(
    process.execPath,
    [join(app, 'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1'],
    {
      cwd: app,
      env: { ...env, PORT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Example startup timed out.')), 60000);
    let output = '';
    server.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[0]);
      }
    });
    server.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    server.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error('Example exited: ' + code));
    });
    server.stderr.on('data', (chunk) => process.stderr.write(chunk));
  });
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({
    viewport: { width: 1100, height: 900 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  assert.equal(await page.getByRole('heading', { name: 'Explore loading phases' }).count(), 1);
  assert.equal(await page.getByRole('region', { name: 'Example gallery' }).count(), 0);
  const before = await page.screenshot({ fullPage: true, animations: 'disabled' });
  await page.getByTestId('open-gallery').click();
  await page.getByRole('region', { name: 'Example gallery' }).waitFor();
  const after = await page.screenshot({ fullPage: true, animations: 'disabled' });
  const output = join(root, 'docs/images');
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'example-navigation.png'), before);
  await writeFile(join(output, 'example-interaction.png'), after);
  console.log('Captured example navigation and interaction screenshots.');
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  await rm(app, { recursive: true, force: true });
}
