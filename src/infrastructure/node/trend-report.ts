import type { RouteTrend } from '../../domain/route-trend.js';

function escape(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character] ?? character,
  );
}

/** A script-free offline chart with a complete, accessible data table. */
export function trendHtml(trend: RouteTrend): string {
  const width = 720,
    height = 220,
    padding = 28;
  const max = Math.max(1, ...trend.points.map((point) => point.bytes ?? 0));
  const coords = trend.points.map((point, index) =>
    point.bytes === null
      ? null
      : {
          x: padding + (index * (width - 2 * padding)) / Math.max(1, trend.points.length - 1),
          y: height - padding - (point.bytes / max) * (height - 2 * padding),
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
            '" />'
          : '') +
        '<circle cx="' +
        point.x +
        '" cy="' +
        point.y +
        '" r="4" />'
      );
    })
    .join('');
  const rows = trend.points
    .map(
      (point) =>
        '<tr><td>' +
        escape(point.createdAt) +
        '</td><td>' +
        escape(point.commit?.slice(0, 12) ?? 'Unknown') +
        '</td><td>' +
        (point.bytes === null
          ? escape(point.excluded ?? 'Unavailable')
          : point.bytes.toLocaleString('en-US') + ' bytes') +
        '</td></tr>',
    )
    .join('');
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Bundle size trend</title><style>body{font:16px system-ui;max-width:780px;margin:2rem auto;padding:0 1rem;color:#17233a}svg{width:100%;height:auto;background:#f3f6fb;border-radius:8px}line{stroke:#4169ad;stroke-width:2}circle{fill:#234f98}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.6rem;border-bottom:1px solid #d5dbe5}small{color:#49566a}</style>' +
    '<h1>Bundle size trend · ' +
    escape(trend.route) +
    '</h1><p>' +
    escape(trend.metric + ' · ' + trend.scope) +
    '</p><svg role="img" aria-label="Size trend in chronological capture order" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '">' +
    marks +
    '</svg><p><small>Chronological captures. Gaps indicate missing or incompatible measurements. Values are in the table.</small></p>' +
    '<table><thead><tr><th>Date</th><th>Commit</th><th>Size or status</th></tr></thead><tbody>' +
    rows +
    '</tbody></table></html>'
  );
}
