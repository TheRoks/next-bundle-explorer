import { routeOverview } from '../../src/domain/route-overview.js';
import type { Current, State } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape, fmt, metricLabels } from '../presentation.js';

export function renderRoutes(current: Current, state: State, query: string): void {
  const all = routeOverview(current.target.build, state.metric, state.scope);
  const routes = all.filter((route) =>
    route.path.toLowerCase().includes(query.trim().toLowerCase()),
  );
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
          '</td><td><button class="text-button" data-route="' +
          escape(route.path) +
          '">Inspect</button></td></tr>',
      )
      .join('') || '<tr><td colspan="5" class="table-empty">No matching routes.</td></tr>';
}
