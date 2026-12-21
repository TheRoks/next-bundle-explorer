import type { Current, State } from '../../src/application/explorer.js';
import { loadLanes, type LoadLane } from '../../src/domain/load-lanes.js';
import { filename } from '../../src/domain/assets.js';
import { $ } from '../dom.js';
import { escape, fmt } from '../presentation.js';

const labels: Record<LoadLane, string> = {
  observed: 'Observed initial',
  bootstrap: 'Bootstrap',
  initial: 'First-load candidates',
  render: 'Render-dependent',
  prefetch: 'Background prefetch',
  interaction: 'After interaction',
  async: 'Async group',
  unknown: 'Unknown phase',
};

/** Bars encode bytes on one shared scale. Lane order carries no timing claim. */
export function renderWaterfall(current: Current, state: State): void {
  const lanes = loadLanes(
    current.rows.flatMap((row) => (row.target ? [{ index: row.index, chunk: row.target }] : [])),
    state.metric,
  );
  const max = Math.max(1, ...lanes.flatMap(({ items }) => items.map((item) => item.bytes ?? 0)));
  $('waterfall-caption').textContent =
    'Current route · ' + state.metric + ' · bar length represents size';
  $('waterfall-lanes').innerHTML =
    lanes
      .map(
        ({ lane, items }) =>
          '<section class="load-lane"><h3>' +
          labels[lane] +
          ' <small>' +
          items.length +
          '</small></h3>' +
          items
            .slice(0, 100)
            .map(
              ({ index, chunk, bytes }) =>
                '<button class="lane-row" data-row="' +
                index +
                '" data-side="target">' +
                '<span class="lane-name">' +
                escape(filename(chunk.file)) +
                '</span>' +
                '<span class="lane-track" aria-hidden="true"><i class="lane-fill lane-' +
                lane +
                '" style="width:' +
                (bytes === null ? 0 : (bytes / max) * 100) +
                '%"></i></span>' +
                '<span class="lane-size">' +
                (bytes === null ? 'Unavailable' : fmt(bytes)) +
                '</span></button>',
            )
            .join('') +
          (items.length > 100
            ? '<p class="attribution-note">Showing the 100 largest chunks in this lane. Use Chunks for the full list.</p>'
            : '') +
          '</section>',
      )
      .join('') || '<p class="empty">No current chunks are available.</p>';
}
