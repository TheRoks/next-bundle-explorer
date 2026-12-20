import { $ } from '../dom.js';
import { escape, fmt, strengthLabel } from '../presentation.js';
import { filename, moduleLabel } from '../../src/domain/assets.js';
import type { Current } from '../../src/application/explorer.js';

export function renderSuspects(current: Current) {
  const { ranked } = current;
  $('suspect-caption').textContent = 'Current route · ranked by evidence, then module size';
  $('show-suspects').hidden = !ranked.length;
  $('suspect-list').innerHTML = ranked.length
    ? ranked
        .slice(0, 3)
        .map((hit, i) => {
          const label = hit.module.component || moduleLabel(hit.module.path);
          return (
            '<button class="suspect-row" data-row="' +
            hit.row.index +
            '" data-module="' +
            escape(hit.module.path) +
            '"><span class="rank">' +
            (i + 1) +
            '</span><span><strong class="suspect-title">' +
            escape(label) +
            '</strong><small class="suspect-sub">' +
            strengthLabel(hit) +
            ' · ' +
            escape(filename(hit.chunk.file)) +
            '</small></span><span class="suspect-size" title="Containing chunk size">' +
            fmt(hit.row.right) +
            '</span></button>'
          );
        })
        .join('')
    : '<p class="empty">No initial or render-dependent chunk matched the lazy-import evidence. Add a route path pattern or import a graph with module data.</p>';
}
