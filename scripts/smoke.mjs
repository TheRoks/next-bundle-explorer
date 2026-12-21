import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

const version = process.argv[2] ?? '16.5.3';
assert.match(version, /^16\.5\.\d+$/);
const root = fileURLToPath(new URL('../', import.meta.url));
const app = await mkdtemp(join(tmpdir(), 'next-bundle-explorer-'));
const env = { ...process.env, CI: 'true', NEXT_TELEMETRY_DISABLED: '1' };
let processHandle;
try {
  await cp(join(root, 'examples/smoke-app'), app, {
    recursive: true,
    filter: (path) => !/[/\\](node_modules|\.next|pnpm-lock\.yaml)([/\\]|$)/.test(path),
  });
  const manifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8'));
  manifest.dependencies.next = version;
  await writeFile(join(app, 'package.json'), JSON.stringify(manifest, null, 2));
  execFileSync('pnpm', ['install'], { cwd: app, env, stdio: 'inherit' });
  execFileSync('pnpm', ['exec', 'next', 'analyze', '--output', '--snapshot', 'fixture'], {
    cwd: app,
    env,
    stdio: 'inherit',
  });
  const cli = join(root, 'dist/bin/next-bundle-explorer.js');
  const list = execFileSync(process.execPath, [cli, 'list', '--project', app], {
    encoding: 'utf8',
  });
  assert.match(list, /fixture/);
  processHandle = spawn(
    process.execPath,
    [cli, '--project', app, '--snapshot', 'fixture', '--no-open'],
    { env },
  );
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('CLI startup timeout')), 60_000);
    let output = '';
    processHandle.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/Bundle Explorer: (http:\/\/127\.0\.0\.1:\d+\/)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
    processHandle.stderr.on('data', (chunk) => process.stderr.write(chunk));
    processHandle.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    processHandle.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error('CLI exited: ' + code));
    });
  });
  const [build] = await (await fetch(url + 'api/builds')).json();
  assert.equal(build.nextVersion, version);
  const home = build.routes.find((route) => route.path === '/');
  const insurance = build.routes.find((route) => route.path === '/insurance');
  const prefetch = build.routes.find((route) => route.path === '/prefetch');
  assert(home && insurance && prefetch);
  assert(
    home.chunks.some((chunk) => chunk.modules.some((m) => m.path.includes('Gallery') && m.lazy)),
    'The interaction-only gallery must retain dynamic-import evidence.',
  );
  assert(prefetch.chunks.some((chunk) => chunk.modules.some((m) => m.path.includes('LazyWidget'))));
  assert(
    home.chunks.some((chunk) => chunk.modules.some((m) => m.path.includes('LazyWidget') && m.lazy)),
  );
  assert(
    insurance.chunks.some((chunk) => chunk.modules.some((m) => m.path.includes('LazyWidget'))),
  );
  const product = build.routes.find((route) => route.path === '/products/[id]');
  const legacy = build.routes.find((route) => route.path === '/legacy');
  assert(product && legacy, 'Mixed App and Pages Router routes must be exported.');
  assert(
    product.chunks.some((chunk) =>
      chunk.modules.some((m) => m.path.includes('LazyWidget') && m.lazy),
    ),
    'Dynamic imports must retain lazy evidence on dynamic routes.',
  );
  assert(
    legacy.chunks.some((chunk) => chunk.modules.some((m) => m.path.includes('LazyWidget'))),
    'Pages Router modules must remain inspectable.',
  );
  assert.equal((await fetch(url)).status, 200);
  const captureOutput = execFileSync(
    process.execPath,
    [cli, 'analyze', '--project', app, '--capture-only'],
    { env, encoding: 'utf8' },
  );
  const captureId = captureOutput.match(/Saved capture: ([a-f0-9-]+)/)?.[1];
  assert.ok(captureId);
  const linkedOutput = execFileSync(
    process.execPath,
    [cli, 'analyze', '--project', app, '--build', '--require-matching-build', '--capture-only'],
    { env, encoding: 'utf8' },
  );
  const linkedId = linkedOutput.match(/Saved capture: ([a-f0-9-]+)/)?.[1];
  assert.ok(linkedId);
  const { fileHistory: linkedHistory } = await import('../dist/src/infrastructure/node/history.js');
  const linked = await linkedHistory(app).load(linkedId);
  assert.equal(linked.metadata.buildOutput, 'same-command');
  assert.ok(linked.build.routes.some((route) => route.chunks.some((chunk) => chunk.measured?.raw)));
  execFileSync(process.execPath, [cli, 'reference', 'set', captureId, '--project', app], { env });
  await rm(join(app, '.next'), { recursive: true, force: true });
  const history = execFileSync(process.execPath, [cli, 'history', '--project', app], {
    env,
    encoding: 'utf8',
  });
  assert.match(history, new RegExp(captureId));
  assert.match(history, /reference/);
  const { fileHistory } = await import('../dist/src/infrastructure/node/history.js');
  const saved = await fileHistory(app).load(captureId);
  assert.equal(saved.build.nextVersion, version);
  assert.ok(saved.build.routes.some((route) => route.path === '/insurance'));
  console.log(
    'Next.js ' + version + ': native capture, CLI export, lazy target and route checks passed.',
  );
} finally {
  if (processHandle && processHandle.exitCode === null) {
    const closed = once(processHandle, 'close');
    processHandle.kill();
    await closed;
  }
  await rm(app, { recursive: true, force: true });
}
