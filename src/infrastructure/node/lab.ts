import type { BrowserType } from 'playwright';
import { summarizeLab, type LabSample } from '../../domain/lab-metrics.js';
import { localTraceUrl } from './trace.js';

/** Collect bounded, local browser observations in isolated contexts. */
export async function runLab(url: URL, runs: number, waitMs: number, chromium: BrowserType) {
  localTraceUrl(url.href);
  if (!Number.isInteger(runs) || runs < 1 || runs > 10)
    throw new Error('Lab runs must be an integer from 1 to 10.');
  if (!Number.isInteger(waitMs) || waitMs < 0 || waitMs > 30000)
    throw new Error('Lab wait must be an integer from 0 to 30000 milliseconds.');
  const browser = await chromium.launch();
  const samples: LabSample[] = [];
  let blockedExternalRequests = 0;
  try {
    for (let index = 0; index < runs; index++) {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      try {
        await context.route('**/*', (route) => {
          if (new URL(route.request().url()).origin === url.origin) return route.continue();
          blockedExternalRequests++;
          return route.abort();
        });
        const page = await context.newPage();
        await page.addInitScript(() => {
          const metrics = {
            fcpMs: null as number | null,
            lcpMs: null as number | null,
            longTaskBlockingMs: null as number | null,
          };
          Object.assign(globalThis, { bundleExplorerLabMetrics: metrics });
          type Entry = {
            readonly name: string;
            readonly startTime: number;
            readonly duration: number;
          };
          type Observer = { observe(options: { type: string; buffered: boolean }): void };
          const BrowserObserver = (
            globalThis as unknown as {
              PerformanceObserver: {
                readonly supportedEntryTypes: readonly string[];
                new (callback: (list: { getEntries(): Entry[] }) => void): Observer;
              };
            }
          ).PerformanceObserver;
          const observe = (type: string, callback: (entry: Entry) => void) => {
            if (!BrowserObserver?.supportedEntryTypes.includes(type)) return false;
            const observer = new BrowserObserver((list) => list.getEntries().forEach(callback));
            observer.observe({ type, buffered: true });
            return true;
          };
          observe('paint', (entry) => {
            if (entry.name === 'first-contentful-paint') metrics.fcpMs = entry.startTime;
          });
          observe('largest-contentful-paint', (entry) => {
            metrics.lcpMs = entry.startTime;
          });
          if (
            observe('longtask', (entry) => {
              metrics.longTaskBlockingMs =
                (metrics.longTaskBlockingMs ?? 0) + Math.max(0, entry.duration - 50);
            })
          )
            metrics.longTaskBlockingMs = 0;
        });
        const response = await page.goto(url.href, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
        if (!response?.ok())
          throw new Error('The local page did not return a successful response.');
        await page.waitForTimeout(waitMs);
        const sample = await page.evaluate(
          () =>
            (globalThis as unknown as { bundleExplorerLabMetrics: LabSample })
              .bundleExplorerLabMetrics,
        );
        samples.push(sample);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  return {
    schemaVersion: 1,
    runs,
    observationMs: waitMs,
    blockedExternalRequests,
    policy: 'same-origin-only; service-workers blocked',
    samples,
    summary: summarizeLab(samples),
  };
}
