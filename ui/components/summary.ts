import { renderPhaseCoverage } from './phase-coverage.js';
import { $ } from '../dom.js';
import {
  escape,
  fmt,
  icon,
  iconPaths,
  signed,
  signClass,
  metricLabels,
  phaseLabels,
} from '../presentation.js';
import { firstLoad, filename, phaseOf } from '../../src/domain/assets.js';
import { SIDES as sides, type Current, type State } from '../../src/application/explorer.js';
import { comparableTotals, routeTotals } from '../../src/domain/totals.js';
import { summarize } from '../../src/application/read-model.js';
import type { Chunk, RouteTotal } from '../../src/domain/bundle.js';

const foot = (total: RouteTotal) =>
  (total.size === null
    ? 'Unavailable'
    : !total.exact
      ? 'Partial'
      : total.size === 0
        ? 'Measured zero'
        : 'Complete') +
  ' · ' +
  total.label +
  (total.missing ? ' · ' + total.missing + ' of ' + total.count + ' sizes missing' : '');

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
  renderPhaseCoverage(current, state);
  const { ranked } = current;
  const {
    baseline: a,
    target: b,
    delta,
    matched,
    removed,
    added,
    uncertain,
    observedSuspects,
    flaggedChunks,
  } = summarize(current, state.metric, state.scope);
  const sizeLabel = state.scope === 'all' ? 'client JS' : 'initial candidates';
  if (!a) {
    const initial = routeTotals(current.target.route, state.metric, 'initial');
    const all = routeTotals(current.target.route, state.metric, 'all');
    $('stats').innerHTML =
      stat('Initial JS candidates', 'gauge', fmt(initial.size), foot(initial)) +
      stat('All listed client JS', 'layers', fmt(all.size), foot(all)) +
      stat('Client chunks', 'cube', all.count, initial.count + ' initial candidates') +
      stat(
        'Suspect modules',
        'warning',
        ranked.length,
        observedSuspects + ' observed eager · ' + flaggedChunks + ' flagged chunks',
        'risk',
      );
    return;
  }
  $('stats').innerHTML =
    stat('Reference ' + sizeLabel, 'layers', fmt(a.size), foot(a)) +
    stat('Current ' + sizeLabel, 'gauge', fmt(b.size), foot(b)) +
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
            removed +
            ' · ' +
            uncertain +
            ' uncertain',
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
  const comparable = !totals.baseline || comparableTotals(totals.baseline, totals.target);
  $('chart-caption').textContent =
    metricLabels[metric] +
    ' · ' +
    (scope === 'initial' ? 'initial candidates' : 'all listed client JavaScript');
  if (!comparable || !totals.target.exact) {
    $('chart').innerHTML =
      '<p class="measurement-warning" role="status">' +
      escape(
        !comparable
          ? 'Chart comparison unavailable. Reference: ' +
              (totals.baseline ? foot(totals.baseline) : 'unavailable') +
              '. Current: ' +
              foot(totals.target) +
              '.'
          : 'Chart unavailable for partial or missing measurements. ' + foot(totals.target) + '.',
      ) +
      '</p>';
    return;
  }
  const max = Math.max(1, totals.baseline?.size ?? 0, totals.target.size ?? 0);
  const rankedLists: string[] = [];
  const chartRows = sides.flatMap((side) => {
    const total = totals[side];
    if (!total) return [];
    const inScope = (chunk: Chunk) =>
      scope === 'all' ||
      (total.basis === 'diagnostics' ? chunk.phase === 'initial' : firstLoad(chunk));
    const segments = (total.basis === 'diagnostics' ? [] : rows)
      .flatMap((row) => {
        const chunk = row[side];
        const size = chunk?.sizes[metric] ?? 0;
        return chunk && inScope(chunk) && size > 0 ? [{ row, chunk, size }] : [];
      })
      .toSorted((a, b) => b.size - a.size);
    const segmentSum = segments.reduce((sum, segment) => sum + segment.size, 0);
    const shown = segmentSum > (total.size ?? 0) ? [] : segments.slice(0, 16);
    const remaining = Math.max(
      0,
      (total.size ?? 0) - shown.reduce((n, segment) => n + segment.size, 0),
    );
    const accessibleItems: string[] = [];
    const pieces = shown.map(({ row, chunk, size }) => {
      const tone = (side === 'baseline' ? row.baselineHits : row.hits).length
        ? 'suspect'
        : side === 'baseline'
          ? 'baseline'
          : 'normal';
      const label = [
        filename(chunk.file),
        fmt(chunk.sizes[metric]),
        phaseLabels[phaseOf(chunk)],
        tone === 'suspect' ? 'Flagged' : 'Not flagged',
      ].join(' · ');
      accessibleItems.push(
        '<li><button class="text-button" data-row="' +
          row.index +
          '" data-side="' +
          side +
          '">' +
          escape(label) +
          '</button></li>',
      );
      return (
        '<span class="bar-piece tone-' +
        tone +
        '" style="width:' +
        (size / max) * 100 +
        '%" data-row="' +
        row.index +
        '" data-side="' +
        side +
        '" aria-hidden="true" title="' +
        escape(label) +
        '" aria-label="' +
        escape(label) +
        '"></span>'
      );
    });
    if (accessibleItems.length)
      rankedLists.push(
        '<h3>' +
          (side === 'target' ? 'Current' : 'Reference') +
          ' chunks by size</h3><ol>' +
          accessibleItems.join('') +
          '</ol>',
      );
    if (remaining)
      pieces.push(
        '<span class="bar-piece tone-other" style="width:' +
          (remaining / max) * 100 +
          '%" title="Remaining or unattributed size"></span>',
      );
    return (
      '<div class="bar-row"><strong>' +
      (side === 'target' ? 'Current' : 'Reference') +
      '</strong><div class="bar-track">' +
      pieces.join('') +
      '</div><output title="' +
      escape(total.label) +
      '">' +
      (total.size !== null && !total.exact ? '≥ ' : '') +
      fmt(total.size) +
      ' · ' +
      escape(total.label) +
      '</output></div>'
    );
  });
  $('chart').innerHTML =
    '<div class="chart">' +
    chartRows.join('') +
    '<div class="legend">' +
    (totals.baseline ? '<span><i class="tone-baseline"></i> Reference chunks</span>' : '') +
    '<span><i class="tone-normal"></i> Current chunks</span><span><i class="tone-suspect"></i> Flagged chunks</span><span><i class="tone-other"></i> Remaining size</span></div>' +
    (rankedLists.length
      ? '<details class="chart-list"><summary>Ranked chunk list</summary>' +
        rankedLists.join('') +
        '</details>'
      : '') +
    '</div>';
}
