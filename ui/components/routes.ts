import { routeOverview } from '../../src/domain/route-overview.js';
import type { RoutePair } from '../../src/domain/route-pairs.js';
import type { AttachedTrace } from '../../src/domain/trace.js';
import { renderTraceComparison } from './trace-comparison.js';
import { regressionInvestigation } from '../../src/domain/shared-regressions.js';
import { routeRegressions } from '../../src/domain/route-regressions.js';
import type { Current, State } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape, fmt, metricLabels, signed, signClass } from '../presentation.js';

export function renderRoutes(
  current: Current,
  state: State,
  query: string,
  traces: readonly AttachedTrace[] = [],
  pairs: readonly RoutePair[] = [],
): void {
  renderTraceComparison(current, traces);
  const match = (path: string) => path.toLowerCase().includes(query.trim().toLowerCase());
  const head = $('routes-head');
  if (current.baseline) {
    const overview = routeRegressions(
      current.baseline.build,
      current.target.build,
      state.metric,
      state.scope,
      pairs,
    );
    const investigation = regressionInvestigation(
      current.baseline.build,
      current.target.build,
      state.metric,
      state.scope,
      pairs,
    );
    const summary = $('routes-investigation');
    summary.hidden = false;
    const largest = investigation.largestRoute;
    summary.innerHTML =
      '<h3>Regression starting point</h3>' +
      (largest
        ? '<p>Largest comparable page increase <button class="chunk-link" data-route="' +
          escape(largest.path) +
          '">' +
          escape(largest.path) +
          '</button> <strong>' +
          signed(largest.delta) +
          '</strong></p>'
        : '<p>No positive change among comparable page routes.</p>') +
      (investigation.routeContributors.length
        ? '<p>Largest route · matched output increases</p><ul>' +
          investigation.routeContributors
            .map(
              (chunk) =>
                '<li><code>' +
                escape(chunk.afterFile) +
                '</code> <strong>' +
                signed(chunk.delta) +
                '</strong></li>',
            )
            .join('') +
          '</ul>'
        : '') +
      (investigation.shared.length
        ? '<p>Shared output increases across comparable pages</p><ul>' +
          investigation.shared
            .slice(0, 5)
            .map(
              (chunk) =>
                '<li><code>' +
                escape(chunk.afterFile) +
                '</code> <strong>' +
                signed(chunk.delta) +
                '</strong> · ' +
                chunk.routes.length +
                ' routes</li>',
            )
            .join('') +
          '</ul>'
        : '<p>No shared, matched chunk increase could be established.</p>') +
      '<p class="attribution-note">Chunk changes are measured per output. Route totals overlap and must not be added.</p>';
    const routes = overview.routes.filter((route) => match(route.path));
    $('routes-caption').textContent =
      metricLabels[state.metric] +
      ' · ' +
      routes.length +
      ' of ' +
      overview.routes.length +
      ' routes · largest comparable increases first';
    const warning = $('routes-warning');
    warning.hidden = !overview.warnings.length;
    warning.textContent = overview.warnings.length
      ? 'Comparison context: ' + overview.warnings.join(' ')
      : '';
    head.innerHTML =
      '<tr><th>ROUTE</th><th class="num">REFERENCE</th><th class="num">CURRENT</th><th class="num">CHANGE</th><th>MEASUREMENT BASIS</th></tr>';
    const size = (total: (typeof routes)[number]['current']) =>
      total ? (total.size !== null && !total.exact ? '≥ ' : '') + fmt(total.size) : '—';
    $('routes-rows').innerHTML =
      routes
        .map(
          (route) =>
            '<tr><td><button class="chunk-link" data-route="' +
            escape(route.path) +
            '"' +
            (route.status === 'removed' ? ' data-route-side="baseline"' : '') +
            '>' +
            escape(route.path) +
            '</button>' +
            (route.explicit
              ? '<small class="badge">Paired with ' + escape(route.referencePath) + '</small>'
              : '') +
            (route.status !== 'matched'
              ? '<small class="badge">' + route.status + '</small>'
              : '') +
            '</td><td class="num">' +
            size(route.reference) +
            '</td><td class="num">' +
            size(route.current) +
            '</td><td class="num ' +
            signClass(route.delta) +
            '">' +
            signed(route.delta) +
            '</td><td>' +
            escape(
              route.unavailable ?? route.current?.label ?? route.reference?.label ?? 'Unavailable',
            ) +
            '</td></tr>',
        )
        .join('') || '<tr><td colspan="5" class="table-empty">No matching routes.</td></tr>';
    return;
  }
  $('routes-warning').hidden = true;
  $('routes-investigation').hidden = true;
  head.innerHTML =
    '<tr><th>ROUTE</th><th class="num">CLIENT SIZE</th><th class="num">SHARED SIZE</th><th class="num">SHARED CHUNKS</th></tr>';
  const all = routeOverview(current.target.build, state.metric, state.scope);
  const routes = all.filter((route) => match(route.path));
  const max = all.reduce((largest, route) => Math.max(largest, route.bytes ?? 0), 1);
  $('routes-caption').textContent =
    metricLabels[state.metric] + ' · ' + routes.length + ' of ' + all.length + ' routes';
  $('routes-rows').innerHTML =
    routes
      .map(
        (route) =>
          '<tr><td><button class="chunk-link" data-route="' +
          escape(route.path) +
          '" ' +
          (route.path === current.target.route.path ? 'aria-current="true"' : '') +
          '>' +
          escape(route.path) +
          '</button></td><td class="num"><div class="size-bar"><span style="width:' +
          ((route.bytes ?? 0) / max) * 100 +
          '%"></span></div>' +
          (route.bytes !== null && !route.exact ? '≥ ' : '') +
          fmt(route.bytes) +
          '</td><td class="num">' +
          fmt(route.sharedBytes) +
          '</td><td class="num">' +
          route.sharedChunks +
          ' / ' +
          route.chunks +
          '</td></tr>',
      )
      .join('') || '<tr><td colspan="4" class="table-empty">No matching routes.</td></tr>';
}
