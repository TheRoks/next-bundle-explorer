import type { RouteTrend } from '../../src/domain/route-trend.js';
import { $ } from '../dom.js';
import { escape, fmt, signed } from '../presentation.js';

export function renderTrend(trend: RouteTrend): void {
  $('trend-caption').textContent = trend.route + ' · ' + trend.metric + ' · ' + trend.scope;
  const max = Math.max(1, ...trend.points.map((point) => point.bytes ?? 0));
  const coords = trend.points.map((point, index) =>
    point.bytes === null
      ? null
      : {
          x: 24 + (index * 552) / Math.max(1, trend.points.length - 1),
          y: 170 - (point.bytes / max) * 146,
        },
  );
  const marks = coords
    .map((point, index) => {
      if (!point) return '';
      const previous = coords[index - 1];
      return (
        (previous
          ? '<line x1="' +
            previous.x +
            '" y1="' +
            previous.y +
            '" x2="' +
            point.x +
            '" y2="' +
            point.y +
            '"/>'
          : '') +
        '<circle cx="' +
        point.x +
        '" cy="' +
        point.y +
        '" r="4"/>'
      );
    })
    .join('');
  const rows = trend.points
    .map((point, index) => {
      const previous = trend.points[index - 1]?.bytes;
      const delta = point.bytes !== null && previous != null ? point.bytes - previous : null;
      return (
        '<tr><td>' +
        escape(point.createdAt) +
        '</td><td>' +
        escape(point.commit?.slice(0, 12) ?? 'Unknown') +
        '</td><td class="num">' +
        escape(point.bytes === null ? (point.excluded ?? 'Unavailable') : fmt(point.bytes)) +
        '</td><td class="num">' +
        escape(signed(delta)) +
        '</td></tr>'
      );
    })
    .join('');
  $('trend-content').innerHTML = trend.points.length
    ? '<svg class="trend-chart" role="img" aria-label="Route size across chronological captures" viewBox="0 0 600 190">' +
      '<path d="M24 24V170H576" class="trend-axis"/>' +
      marks +
      '</svg>' +
      '<div class="table-wrap"><table><thead><tr><th>Captured</th><th>Commit</th><th class="num">Size</th><th class="num">Change</th></tr></thead><tbody>' +
      rows +
      '</tbody></table></div>'
    : '<p class="empty">No readable captures. Run analyze --capture-only to create a history.</p>';
}
