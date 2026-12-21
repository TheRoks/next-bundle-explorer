import { compareBoundaries } from '../../src/domain/boundary-comparison.js';
import type { Current } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape } from '../presentation.js';

export function renderBoundaries(current: Current): void {
  const boundaries = current.target.route.boundaries;
  if (current.baseline) {
    const changes = compareBoundaries(current.baseline.route.boundaries, boundaries);
    $('boundaries-caption').textContent = changes
      ? 'Client reference changes · ' + changes.length + ' paths'
      : 'Comparison unavailable. Both exports need client-reference coverage.';
    $('boundaries-list').innerHTML =
      changes
        ?.map((change) => {
          const index = boundaries?.findIndex((item) => item.path === change.path) ?? -1;
          return (
            '<article class="opportunity"><div><h3>' +
            escape(change.path) +
            '</h3><p>' +
            escape(change.status) +
            '</p>' +
            (change.addedImporters.length
              ? '<p>Added importers · ' + escape(change.addedImporters.join(', ')) + '</p>'
              : '') +
            (change.removedImporters.length
              ? '<p>Removed importers · ' + escape(change.removedImporters.join(', ')) + '</p>'
              : '') +
            '</div>' +
            (index >= 0
              ? '<div class="opportunity-actions"><button class="button" data-boundary="' +
                index +
                '">Inspect client source</button></div>'
              : '') +
            '</article>'
          );
        })
        .join('') || '<p class="empty">No comparable client references available.</p>';
    return;
  }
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
