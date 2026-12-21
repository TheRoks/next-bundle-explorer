import type { Current, State } from '../../src/application/explorer.js';
import { loadLanes, type LoadLane } from '../../src/domain/load-lanes.js';
import type { AttachedTrace } from '../../src/domain/trace.js';
import { assetKey, filename } from '../../src/domain/assets.js';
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
export function renderWaterfall(
  current: Current,
  state: State,
  traces: readonly AttachedTrace[],
): void {
  const trace = traces.find(
    (item) =>
      item.captureId === current.target.build.capture?.id &&
      item.route === current.target.route.path,
  );
  if (trace?.requests?.length) {
    const requests = trace.requests.toSorted((a, b) => a.startMs - b.startMs);
    const extent = Math.max(1, ...requests.map((item) => item.startMs + (item.durationMs ?? 0)));
    $('waterfall-caption').textContent =
      'Observed script requests · ' +
      Math.round(extent) +
      ' ms from navigation' +
      (trace.requestsTruncated ? ' · limited to 2,000 requests' : '');
    $('waterfall-lanes').innerHTML = requests
      .map((item) => {
        const row = current.rows.find(
          (candidate) => candidate.target && assetKey(candidate.target.file) === item.asset,
        );
        const name = escape(filename(item.asset));
        const description =
          item.phase +
          ' · ' +
          Math.round(item.startMs) +
          ' ms start · ' +
          (item.durationMs === null ? 'duration unavailable' : Math.round(item.durationMs) + ' ms');
        const bar =
          '<span class="time-track" aria-hidden="true"><i class="time-bar time-' +
          item.phase +
          '" style="left:' +
          (item.startMs / extent) * 100 +
          '%;width:' +
          (item.durationMs === null ? 0 : (item.durationMs / extent) * 100) +
          '%"></i></span>';
        const content =
          '<span class="lane-name">' +
          name +
          '<small>' +
          escape(description) +
          '</small></span>' +
          bar +
          '<span class="lane-size">' +
          (item.bodyBytes === null ? 'Size unknown' : fmt(item.bodyBytes)) +
          '</span>';
        return row
          ? '<button class="lane-row time-row" data-row="' +
              row.index +
              '" data-side="target">' +
              content +
              '</button>'
          : '<div class="lane-row time-row">' + content + '</div>';
      })
      .join('');
    return;
  }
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
