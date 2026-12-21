import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { BrowserType, Request, chromium as Chromium } from 'playwright';
import type { ScriptTiming, TraceProvenance } from '../../domain/trace.js';
import { assetKey } from '../../domain/assets.js';
import { flightScripts, isPrefetchRequest } from '../../domain/prefetch.js';

export interface TraceEntry {
  readonly request: { readonly url: string };
  readonly response: { readonly status: number };
  readonly _bundleExplorerPhase?: 'prefetch' | 'interaction';
  readonly _initiator?: { readonly type: 'parser' };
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
  interaction?: { readonly click: string; readonly waitMs: number },
): Promise<{ log: { entries: TraceEntry[] }; provenance: TraceProvenance }> {
  if (!Number.isInteger(waitMs) || waitMs < 0 || waitMs > 30000)
    throw new Error('Trace wait must be an integer from 0 to 30000 milliseconds.');
  if (
    interaction &&
    (!interaction.click.trim() ||
      !Number.isInteger(interaction.waitMs) ||
      interaction.waitMs < 0 ||
      interaction.waitMs > 30000)
  )
    throw new Error(
      'Interaction requires a nonempty click selector and a wait from 0 to 30000 ms.',
    );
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
    let stage: 'initial' | 'interaction' = 'initial';
    const stages = new WeakMap<object, 'initial' | 'interaction'>();
    page.on('request', (request) => stages.set(request, stage));
    const scripts: {
      entry: TraceEntry;
      request: Request;
      explicit: boolean;
      parser: boolean;
      initiator: ScriptTiming['initiator'];
      stage: 'initial' | 'interaction';
    }[] = [];
    const prefetched = new Set<string>();
    const pending: Promise<void>[] = [];
    const session = await context.newCDPSession(page);
    await session.send('Network.enable');
    const initiators = new Map<string, string>();
    session.on('Network.requestWillBeSent', (event) => {
      if (event.type === 'Script') initiators.set(event.request.url, event.initiator.type);
    });
    page.on('response', (response) => {
      const request = response.request();
      const headers = request.headers();
      if (isPrefetchRequest(headers) && response.ok()) {
        // Flight bodies can identify chunk requests whose own headers lack prefetch markers.
        pending.push(
          response
            .text()
            .then((body) => {
              if (body.length <= 2 * 1024 * 1024)
                for (const path of flightScripts(body)) prefetched.add(path);
            })
            .catch(() => undefined),
        );
      }
      if (request.resourceType() !== 'script') return;
      const asset = new URL(response.url());
      if (asset.origin !== url.origin) return;
      asset.search = '';
      asset.hash = '';
      scripts.push({
        entry: { request: { url: asset.pathname }, response: { status: response.status() } },
        request,
        explicit: isPrefetchRequest(headers),
        parser: initiators.get(response.url()) === 'parser',
        initiator:
          initiators.get(response.url()) === 'parser'
            ? 'parser'
            : initiators.get(response.url()) === 'script'
              ? 'script'
              : 'other',
        stage: stages.get(request) ?? 'initial',
      });
    });
    const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!response || !response.ok())
      throw new Error('The local page did not return a successful response.');
    await page.waitForTimeout(waitMs);
    if (interaction) {
      stage = 'interaction';
      try {
        await page.locator(interaction.click).click({ timeout: 10000 });
      } catch {
        throw new Error(
          'The requested interaction could not be completed. Check the --click selector.',
        );
      }
      await page.waitForTimeout(interaction.waitMs);
    }
    await Promise.all(pending);
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);
    const entries = scripts.map(({ entry, explicit, parser, stage: requestStage }): TraceEntry => {
      if (
        explicit ||
        (requestStage === 'initial' && !parser && prefetched.has(assetKey(entry.request.url)))
      )
        return { ...entry, _bundleExplorerPhase: 'prefetch' };
      if (requestStage === 'interaction') return { ...entry, _bundleExplorerPhase: 'interaction' };
      return parser ? { ...entry, _initiator: { type: 'parser' } } : entry;
    });
    // Playwright reports encoded response body sizes for completed requests. Missing
    // sizes remain unknown and are never converted to zero.
    const sizes = await Promise.all(
      scripts.map(async ({ request }, index) => {
        const entry = entries[index];
        const phase: 'initial' | 'prefetch' | 'interaction' =
          entry?.['_bundleExplorerPhase'] ?? 'initial';
        if (
          !entry ||
          !(
            entry.response.status === 304 ||
            (entry.response.status >= 200 && entry.response.status < 300)
          )
        )
          return null;
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const size = await Promise.race([
            request
              .sizes()
              .then((result) => result.responseBodySize)
              .catch(() => null),
            new Promise<null>((done) => {
              timer = setTimeout(() => done(null), 1500);
            }),
          ]);
          return {
            phase,
            size: size !== null && Number.isSafeInteger(size) && size >= 0 ? size : null,
          };
        } finally {
          if (timer) clearTimeout(timer);
        }
      }),
    );
    const scriptBodyBytes: Record<'initial' | 'prefetch' | 'interaction', number | null> = {
      initial: 0,
      prefetch: 0,
      interaction: interaction ? 0 : null,
    };
    for (const result of sizes) {
      if (!result) continue;
      const previous = scriptBodyBytes[result.phase];
      scriptBodyBytes[result.phase] =
        previous === null || result.size === null ? null : previous + result.size;
    }
    const requests: ScriptTiming[] = [];
    for (const [index, script] of scripts.slice(0, 2000).entries()) {
      const timing = script.request.timing();
      const entry = entries[index];
      const start = timing.startTime - timeOrigin;
      if (!entry || !Number.isFinite(start) || start < -1) continue;
      const duration = timing.responseEnd;
      requests.push({
        asset: assetKey(entry.request.url),
        phase: entry['_bundleExplorerPhase'] ?? 'initial',
        startMs: Math.max(0, Math.round(start * 10) / 10),
        durationMs:
          Number.isFinite(duration) && duration >= 0 ? Math.round(duration * 10) / 10 : null,
        bodyBytes: sizes[index]?.size ?? null,
        initiator: script.initiator,
      });
    }
    await context.close();
    return {
      log: { entries },
      provenance: {
        captureId: null,
        route: url.pathname,
        observationMs: waitMs,
        blockedExternalRequests,
        scriptBodyBytes,
        requests,
        ...(scripts.length > 2000 ? { requestsTruncated: true } : {}),
        policy: 'same-origin-only; service-workers blocked',
        ...(interaction
          ? { interaction: { action: 'click' as const, observationMs: interaction.waitMs } }
          : {}),
      },
    };
  } finally {
    await browser.close();
  }
}
