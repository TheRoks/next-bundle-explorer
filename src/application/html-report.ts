import type { Build, Metric, Scope } from '../domain/bundle.js';
import type { BudgetReport } from '../domain/budget.js';
import type { RoutePair } from '../domain/route-pairs.js';
import { routeRegressions } from '../domain/route-regressions.js';
import { routeCoverage } from '../domain/route-coverage.js';

interface HtmlOptions {
  readonly metric: Metric;
  readonly scope: Scope;
  readonly includeRoutes?: boolean;
  readonly budgets?: BudgetReport;
  readonly routePairs?: readonly RoutePair[];
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char] ?? char,
  );
}

function bytes(value: number | null): string {
  return value === null ? 'Unavailable' : value.toLocaleString('en-US') + ' B';
}

/** Self-contained, script-free artifact. Route names require explicit opt-in. */
export function htmlReport(current: Build, reference: Build | null, options: HtmlOptions): string {
  const paths = [
    ...new Set([...current.routes, ...(reference?.routes ?? [])].map((r) => r.path)),
  ].toSorted();
  const ids = new Map(paths.map((path, i) => [path, 'R' + String(i + 1).padStart(3, '0')]));
  const name = (path: string) =>
    escapeHtml(
      (ids.get(path) ?? 'Unknown') +
        (options.includeRoutes ? ' · ' + (path.split(/[?#]/, 1)[0] ?? '').slice(0, 160) : ''),
    );
  const coverage = routeCoverage(current, options.metric, options.scope);
  const changes = reference
    ? routeRegressions(reference, current, options.metric, options.scope, options.routePairs)
    : null;
  const rows =
    changes?.routes
      .map(
        (r) =>
          '<details><summary><strong>' +
          name(r.path) +
          '</strong> · ' +
          escapeHtml(r.status) +
          ' · ' +
          (r.delta === null ? 'No comparable delta' : (r.delta > 0 ? '+' : '') + bytes(r.delta)) +
          '</summary><p>Reference ' +
          bytes(r.reference?.size ?? null) +
          ' · Current ' +
          bytes(r.current?.size ?? null) +
          '</p><p>' +
          escapeHtml(r.unavailable ?? 'Comparable or single build') +
          '</p></details>',
      )
      .join('') ?? '<p>No reference selected.</p>';
  const checks = options.budgets?.results
    .flatMap((r) =>
      r.checks.map(
        (c) =>
          '<li><strong>' +
          name(r.rule.route) +
          '</strong> · ' +
          escapeHtml(c.kind) +
          ' · ' +
          escapeHtml(c.status) +
          ' · ' +
          bytes(c.actual) +
          ' / ' +
          bytes(c.limit) +
          '</li>',
      ),
    )
    .join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bundle analysis report</title>
<style>
:root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}
body{max-width:900px;margin:0 auto;padding:clamp(16px,4vw,48px)}
header{border-bottom:3px solid #7966d9;padding-bottom:16px}
h1,h2{line-height:1.2} section{margin:28px 0}
details,li{border:1px solid #8886;border-radius:8px;padding:12px;margin:8px 0}
summary{cursor:pointer}summary:focus-visible{outline:2px solid #7966d9;outline-offset:4px}
ul{list-style:none;padding:0}.muted{opacity:.75}
</style></head><body><header><p class="muted">Next Bundle Explorer</p><h1>Bundle analysis report</h1>
<p>${escapeHtml(options.metric)} · ${escapeHtml(options.scope)} scope</p></header>
<section><h2>Page coverage</h2><p>${coverage.complete} complete · ${coverage.partial} partial · ${coverage.unavailable} unavailable</p>
<p class="muted">${coverage.api} API · ${coverage.internal} internal · ${coverage.metadata} metadata</p></section>
<section><h2>Route changes</h2>${changes?.warnings.map((w) => '<p>' + escapeHtml(w) + '</p>').join('') ?? ''}${rows}</section>
<section><h2>Budget checks</h2>${checks ? '<ul>' + checks + '</ul>' : '<p>No budget checks supplied.</p>'}</section>
<footer class="muted">Route names are ${options.includeRoutes ? 'included by request' : 'redacted'}. Source paths are excluded.</footer>
</body></html>`;
}
