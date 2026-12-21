import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveNext } from './next.js';
import { verifiedCapture } from './build-receipt.js';
import { fileHistory } from './history.js';
import { captureNetwork, resolveChromium } from './trace.js';
import { saveAttachedTrace } from './trace-store.js';
import { scenarioFingerprint } from './trace-scenario.js';
import type { TraceScenario } from '../../domain/trace-scenario.js';
import { matchesTraceRoute } from '../../domain/trace.js';
import { networkAssets } from '../formats/har.js';

async function availablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (!address || typeof address === 'string') throw new Error('Cannot allocate a loopback port.');
  return address.port;
}

/** Start only on loopback and always terminate the child after the observation. */
export async function withLocalServer<T>(
  cli: string,
  project: string,
  path: string,
  action: (url: URL) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  const port = await availablePort();
  const url = new URL(path, 'http://127.0.0.1:' + port);
  const child = spawn(
    process.execPath,
    [cli, 'start', '--hostname', '127.0.0.1', '--port', String(port)],
    {
      cwd: project,
      stdio: 'inherit',
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    },
  );
  let stopped = false;
  let error: Error | undefined;
  child.once('error', (failure) => {
    error = failure;
  });
  const closed = new Promise<void>((resolve) =>
    child.once('close', () => {
      stopped = true;
      resolve();
    }),
  );
  try {
    const deadline = Date.now() + 60000;
    let ready = false;
    while (Date.now() < deadline) {
      if (stopped || error) break;
      signal?.throwIfAborted();
      try {
        const response = await fetch(url, {
          redirect: 'manual',
          signal: AbortSignal.timeout(1000),
        });
        await response.body?.cancel();
        if (response.status < 500) {
          ready = true;
          break;
        }
      } catch {
        /* Wait for the production server to listen. */
      }
      await delay(200, undefined, signal ? { signal } : {});
    }
    if (!ready)
      throw new Error('Production server did not become ready. Check the build and server output.');
    signal?.throwIfAborted();
    return await action(url);
  } finally {
    if (!stopped) child.kill('SIGTERM');
    const timer = setTimeout(() => {
      if (!stopped) child.kill('SIGKILL');
    }, 5000);
    timer.unref();
    await closed;
    clearTimeout(timer);
  }
}

/** Verify the current sealed output against the saved graph before collecting evidence. */
export async function runManagedTrace(
  project: string,
  dist: string,
  captureId: string,
  name: string,
  scenario: TraceScenario,
  signal?: AbortSignal,
): Promise<void> {
  if (!matchesTraceRoute(scenario.route, scenario.path))
    throw new Error('Scenario path does not match its route.');
  const saved = await fileHistory(project).load(captureId);
  if (!saved.build.routes.some((route) => route.path === scenario.route))
    throw new Error('Scenario route is not present in the selected capture.');
  if (saved.metadata.buildOutput !== 'verified-existing')
    throw new Error(
      'Managed tracing requires a capture made with analyze --from-build. Run build run, then analyze --from-build --capture-only.',
    );
  const source = verifiedCapture(project, dist);
  const metadata = await source.metadata();
  if (
    metadata.commit !== saved.metadata.commit ||
    metadata.nextVersion !== saved.metadata.nextVersion ||
    metadata.configurationFingerprint !== saved.metadata.configurationFingerprint
  )
    throw new Error('The selected capture does not match the current verified build.');
  const graph = await source.capture(metadata);
  if (JSON.stringify(graph.routes) !== JSON.stringify(saved.build.routes))
    throw new Error('The selected capture graph differs from the verified build.');
  const chromium = await resolveChromium(project);
  const next = resolveNext(project);
  const trace = await withLocalServer(
    next.cli,
    project,
    scenario.path,
    (url) =>
      captureNetwork(
        url,
        scenario.wait ?? 2000,
        chromium,
        undefined,
        scenario.click ? { click: scenario.click, waitMs: scenario.afterWait ?? 2000 } : undefined,
      ),
    signal,
  );
  signal?.throwIfAborted();
  const assets = networkAssets(JSON.stringify(trace));
  await saveAttachedTrace(project, {
    ...trace.provenance,
    schemaVersion: 1,
    captureId,
    route: scenario.route,
    scenario: { name, fingerprint: scenarioFingerprint(scenario) },
    assets: [...assets.initial],
    prefetchAssets: [...assets.prefetch],
    ...(trace.provenance.interaction ? { interactionAssets: [...assets.interaction] } : {}),
  });
  if (trace.provenance.blockedExternalRequests)
    console.warn('External requests were blocked. This trace may be unrepresentative.');
}
