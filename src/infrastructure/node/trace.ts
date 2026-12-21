import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { BrowserType, chromium as Chromium } from 'playwright';
import type { TraceProvenance } from '../../domain/trace.js';

export interface TraceEntry {
  readonly request: { readonly url: string };
  readonly response: { readonly status: number };
}

export function localTraceUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Trace URL must be an absolute loopback HTTP URL.');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password
  )
    throw new Error('Trace URL must be an absolute loopback HTTP URL without credentials.');
  return url;
}

/** Resolve the browser driver from the consuming application or the CLI installation. */
export async function resolveChromium(project: string): Promise<typeof Chromium> {
  const localRequire = createRequire(join(project, 'package.json'));
  const cliRequire = createRequire(import.meta.url);
  let driver: unknown;
  for (const resolver of [localRequire, cliRequire]) {
    try {
      driver = resolver('playwright') as unknown;
      break;
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'MODULE_NOT_FOUND')
        throw error;
    }
  }
  if (!driver || typeof driver !== 'object' || !('chromium' in driver))
    throw new Error('Install playwright and its Chromium browser to record a trace.');
  return driver.chromium as typeof Chromium;
}

/** Record same-origin script responses without storing headers, query strings or bodies. */
export async function captureNetwork(
  url: URL,
  waitMs: number,
  chromium: BrowserType,
  executablePath?: string,
): Promise<{ log: { entries: TraceEntry[] }; provenance: TraceProvenance }> {
  if (!Number.isInteger(waitMs) || waitMs < 0 || waitMs > 30000)
    throw new Error('Trace wait must be an integer from 0 to 30000 milliseconds.');
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    let blockedExternalRequests = 0;
    await context.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === url.origin) return route.continue();
      blockedExternalRequests++;
      return route.abort();
    });
    const page = await context.newPage();
    const entries: TraceEntry[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() !== 'script') return;
      const asset = new URL(response.url());
      if (asset.origin !== url.origin) return;
      asset.search = '';
      asset.hash = '';
      entries.push({ request: { url: asset.pathname }, response: { status: response.status() } });
    });
    const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response || !response.ok())
      throw new Error('The local page did not return a successful response.');
    await page.waitForTimeout(waitMs);
    await context.close();
    return {
      log: { entries },
      provenance: {
        captureId: null,
        route: url.pathname,
        observationMs: waitMs,
        blockedExternalRequests,
        policy: 'same-origin-only; service-workers blocked',
      },
    };
  } finally {
    await browser.close();
  }
}
