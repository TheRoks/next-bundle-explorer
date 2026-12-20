import { $ } from '../dom.js';
import { escape, fmt, icon, iconPaths, signed, signClass, metricLabels } from '../presentation.js';
import { firstLoad, filename } from '../../src/domain/assets.js';
import { SIDES as sides, type Current, type State } from '../../src/application/explorer.js';
import { summarize } from '../../src/application/read-model.js';
import type { Chunk, RouteTotal } from '../../src/domain/bundle.js';

const foot = (total: RouteTotal) =>
  total.size === null
    ? 'Size unavailable for this metric'
    : !total.exact
      ? 'Partial · ' + total.label
      : total.label;
const stat = (
  title: string,
  symbol: keyof typeof iconPaths,
  value: string | number,
  hint: string,
  cls = '',
  color = '',
) =>
  '<article class="stat ' +
  cls +
  '"><span class="stat-title">' +
  icon(symbol) +
  escape(title) +
  '</span><strong class="stat-value ' +
  color +
  '">' +
  escape(value) +
  '</strong><small>' +
  escape(hint) +
  '</small></article>';

export function renderStats(current: Current, state: State) {
  const { ranked } = current;
  const {
    baseline: a,
    target: b,
    delta,
    matched,
    removed,
    added,
    observedSuspects,
    flaggedChunks,
  } = summarize(current, state.metric, state.scope);
  const sizeLabel = state.scope === 'all' ? 'client JS' : 'initial candidates';
  $('stats').innerHTML =
    stat('Baseline ' + sizeLabel, 'layers', fmt(a.size), foot(a)) +
    stat('Target ' + sizeLabel, 'gauge', fmt(b.size), foot(b)) +
    stat(
      'Change in ' + sizeLabel,
      'swap',
      signed(delta),
      delta === null
        ? 'Comparable totals unavailable'
        : (a.size && delta
            ? ((Math.abs(delta) / a.size) * 100).toFixed(1) +
              '% ' +
              (delta >= 0 ? 'increase' : 'decrease') +
              ' · '
            : '') +
            matched +
            ' matched · +' +
            added +
            ' / −' +
            removed,
      '',
      signClass(delta),
    ) +
    stat(
      'Suspect modules',
      'warning',
      ranked.length,
      ranked.length
        ? observedSuspects + ' observed eager · ' + flaggedChunks + ' flagged chunks'
        : 'No matches in this target route',
      'risk',
    );
}

export function renderChart(current: Current, state: State) {
  const { rows } = current;
  const { scope, metric } = state;
  const totals = summarize(current, metric, scope);
  const max = Math.max(1, totals.baseline.size ?? 0, totals.target.size ?? 0);
  $('chart-caption').textContent =
    metricLabels[metric] +
    (scope === 'initial'
      ? ' · observed, first-load list, or bootstrap'
      : ' · all listed client JavaScript');
  const chartRows = sides.map((side, i) => {
    const total = totals[side];
    const inScope = (chunk: Chunk) =>
      scope === 'all' ||
      (total.basis === 'diagnostics' ? chunk.phase === 'initial' : firstLoad(chunk));
    const segments = rows
      .flatMap((row) => {
        const chunk = row[side];
        const size = chunk?.sizes[metric] ?? 0;
        return chunk && inScope(chunk) && size > 0 ? [{ row, chunk, size }] : [];
      })
      .toSorted((a, b) => b.size - a.size);
    const shown = segments.slice(0, 16);
    const remaining = Math.max(
      0,
      (total.size ?? 0) - shown.reduce((n, segment) => n + segment.size, 0),
    );
    const pieces = shown.map(({ row, chunk, size }) => {
      const tone = (side === 'baseline' ? row.baselineHits : row.hits).length
        ? 'suspect'
        : side === 'baseline'
          ? 'baseline'
          : 'normal';
      const label = filename(chunk.file) + ' · ' + fmt(chunk.sizes[metric]);
      return (
        '<button class="bar-piece tone-' +
        tone +
        '" style="width:' +
        (size / max) * 100 +
        '%" data-row="' +
        row.index +
        '" data-side="' +
        side +
        '" title="' +
        escape(label) +
        '" aria-label="' +
        escape(label) +
        '"></button>'
      );
    });
    if (remaining)
      pieces.push(
        '<span class="bar-piece tone-other" style="width:' +
          (remaining / max) * 100 +
          '%" title="Remaining or unattributed size"></span>',
      );
    return (
      '<div class="bar-row"><strong>' +
      (i ? 'Target' : 'Baseline') +
      '</strong><div class="bar-track">' +
      pieces.join('') +
      '</div><output title="' +
      escape(total.label) +
      '">' +
      (total.size !== null && !total.exact ? '≥ ' : '') +
      fmt(total.size) +
      '</output></div>'
    );
  });
  $('chart').innerHTML =
    '<div class="chart">' +
    chartRows.join('') +
    '<div class="legend"><span><i class="tone-baseline"></i> Baseline chunks</span><span><i class="tone-normal"></i> Target chunks</span><span><i class="tone-suspect"></i> Flagged chunks</span><span><i class="tone-other"></i> Remaining size</span></div></div>';
}
