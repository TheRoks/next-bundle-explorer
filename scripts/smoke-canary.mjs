import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseGraph } from '../dist/src/infrastructure/formats/turbopack/project.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = await mkdtemp(join(tmpdir(), 'explorer-canary-'));
const env = { ...process.env, CI: 'true', NEXT_TELEMETRY_DISABLED: '1' };
try {
  await cp(join(root, 'examples/smoke-app'), app, {
    recursive: true,
    filter: (path) => !/[/\\](node_modules|\.next|pnpm-lock\.yaml)([/\\]|$)/.test(path),
  });
  const manifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8'));
  manifest.dependencies.next = 'canary';
  await writeFile(join(app, 'package.json'), JSON.stringify(manifest, null, 2));
  execFileSync('pnpm', ['install', '--ignore-workspace'], { cwd: app, env, stdio: 'inherit' });
  const version = JSON.parse(
    await readFile(join(app, 'node_modules/next/package.json'), 'utf8'),
  ).version;
  console.log('Checking Next.js ' + version);
  const cli = join(app, 'node_modules/next/dist/bin/next');
  execFileSync(process.execPath, [cli, 'analyze', '--output', '--snapshot', 'canary'], {
    cwd: app,
    env,
    stdio: 'inherit',
  });
  const jsonl = execFileSync(process.execPath, [cli, 'analyze', 'export', '--snapshot', 'canary'], {
    cwd: app,
    env,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
  const build = parseGraph(
    jsonl
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  );
  const home = build.routes.find((route) => route.path === '/');
  assert(home, 'Home route missing from canary graph.');
  assert(
    build.routes.some((route) => route.path === '/products/[id]'),
    'Dynamic route missing.',
  );
  assert(
    home.chunks.some((chunk) =>
      chunk.modules.some((module) => module.path.includes('Gallery') && module.lazy),
    ),
    'Canary graph no longer exposes the lazy gallery relationship.',
  );
  console.log('Canary graph parsing and route evidence passed for ' + version + '.');
} finally {
  await rm(app, { recursive: true, force: true });
}
