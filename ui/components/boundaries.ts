import type { Current } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape } from '../presentation.js';

export function renderBoundaries(current: Current): void {
  const boundaries = current.target.route.boundaries;
  $('boundaries-caption').textContent = boundaries
    ? boundaries.length + ' graph-confirmed client reference paths'
    : 'Client-reference coverage is unavailable for this export.';
  $('boundaries-list').innerHTML =
    boundaries
      ?.map(
        (boundary, index) =>
          '<article class="opportunity"><div><h3>' +
          escape(boundary.path) +
          '</h3><p>' +
          (boundary.importers.length
            ? 'Recorded importers · ' + escape(boundary.importers.join(', '))
            : 'Importer unavailable') +
          '</p></div><div class="opportunity-actions"><button class="button" data-boundary="' +
          index +
          '">Inspect client source</button></div></article>',
      )
      .join('') ||
    '<p class="empty">No confirmed client references are available for this route.</p>';
}
