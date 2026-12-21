import { sourceLocation } from '../../src/domain/source-path.js';
import { renderImportChain } from './import-chain.js';
import { $ } from '../dom.js';
import {
  escape,
  fmt,
  strengthLabel,
  renderLabel,
  metricLabels,
  phaseLabels,
} from '../presentation.js';
import { filename, moduleLabel, phaseOf } from '../../src/domain/assets.js';
import type { Current, State, Inspector } from '../../src/application/explorer.js';

export function renderDetail(
  current: Current,
  state: State,
  inspector: Inspector,
  sourceRoot: string | null,
) {
  const { index, side, query } = inspector;
  const row = current.rows[index];
  const chunk = row?.[side];
  if (!row || !chunk) return;
  const label = phaseLabels[phaseOf(chunk)];
  $('detail').innerHTML =
    '<div class="dialog-head"><div><h2 class="detail-file">' +
    escape(filename(chunk.file)) +
    '</h2><p>' +
    escape(chunk.file) +
    '</p></div><button class="button icon-only" data-close aria-label="Close inspector">×</button></div>' +
    '<div class="detail-actions">' +
    (row.baseline && row.target
      ? ['baseline', 'target']
          .map(
            (s) =>
              '<button class="button ' +
              (s === side ? 'primary' : '') +
              '" data-detail-side="' +
              s +
              '">' +
              (s === 'baseline' ? 'Reference' : 'Current') +
              '</button>',
          )
          .join('')
      : '') +
    '</div><div class="detail-grid"><div><small>Phase</small>' +
    escape(label) +
    (chunk.interactionLoaded ? ' <small>Requested after interaction</small>' : '') +
    (chunk.prefetched ? ' <small>Associated with background prefetch</small>' : '') +
    '</div><div><small>' +
    escape(metricLabels[state.metric]) +
    '</small>' +
    fmt(chunk.sizes[state.metric]) +
    ((state.metric === 'raw' || state.metric === 'gzip') && chunk.measured?.[state.metric]
      ? ' <small>Measured from emitted file</small>'
      : '') +
    '</div>' +
    '<div><small>Comparison match</small>' +
    escape(current.baseline ? row.match || 'No matching chunk' : 'Not comparing') +
    '</div><div><small>Module coverage</small>' +
    escape(chunk.coverage) +
    '</div></div>' +
    (chunk.groups.length ? '<p>Build groups · ' + escape(chunk.groups.join(', ')) + '</p>' : '') +
    (chunk.loaders.length
      ? '<details><summary>Async loader targets (' +
        chunk.loaders.length +
        ')</summary><pre>' +
        escape(chunk.loaders.slice(0, 150).join('\n')) +
        '</pre></details>'
      : '') +
    '<h3>Modules (' +
    chunk.modules.length +
    ')</h3>' +
    (chunk.modules.length
      ? '<label><span class="sr">Filter inspector modules</span><input class="detail-search" id="detail-search" type="search" placeholder="Filter modules" value="' +
        escape(query) +
        '"></label>'
      : '<p>There is no module data for this chunk.</p>') +
    '<div id="detail-modules"></div>';
  renderModules(current, inspector, sourceRoot);
}

export function renderModules(current: Current, inspector: Inspector, sourceRoot: string | null) {
  const { index, side, modulePath, query } = inspector;
  const row = current.rows[index];
  const chunk = row?.[side];
  if (!row || !chunk) return;
  const hits = new Map(
    (side === 'target' ? row.hits : row.baselineHits).map((hit) => [hit.module.path, hit]),
  );
  const modules = chunk.modules
    .filter((m) => (m.path + ' ' + m.component).toLowerCase().includes(query.toLowerCase()))
    .toSorted(
      (a, b) =>
        Number(b.path === modulePath) - Number(a.path === modulePath) ||
        Number(hits.has(b.path)) - Number(hits.has(a.path)) ||
        (b.size ?? -1) - (a.size ?? -1) ||
        a.path.localeCompare(b.path),
    );
  $('detail-modules').innerHTML =
    modules
      .slice(0, 100)
      .map((m) => {
        const hit = hits.get(m.path);
        const location = sourceLocation(sourceRoot, m.path);
        const render =
          m.rendered === false ? 'absent' : m.rendered === true ? 'rendered' : 'unknown';
        return (
          '<details class="detail-module" ' +
          (m.path === modulePath ? 'open' : '') +
          '><summary>' +
          escape(m.component || moduleLabel(m.path)) +
          (hit ? ' <span class="badge sus">' + escape(strengthLabel(hit)) + '</span>' : '') +
          '</summary><p>' +
          escape(m.path) +
          '</p>' +
          (location
            ? '<div class="source-actions"><a class="text-button" href="' +
              escape(location.editorUrl) +
              '">Open in VS Code</a><button class="text-button" data-copy-source="' +
              escape(location.path) +
              '">Copy source path</button></div>'
            : '') +
          '<p>' +
          escape(renderLabel(m.rendered)) +
          ' · ' +
          (m.lazy === true
            ? escape(m.lazyEvidence || 'Dynamic import evidence')
            : m.lazy === false
              ? 'Declared eager'
              : 'Import intent unknown') +
          (m.size !== null ? ' · Module size ' + fmt(m.size) : '') +
          '</p>' +
          (m.imports.length
            ? '<ul aria-label="Direct importers">' +
              m.imports
                .slice(0, 100)
                .map((edge) => '<li>' + escape(edge.kind) + ' · ' + escape(edge.path) + '</li>')
                .join('') +
              '</ul>'
            : '<p>Direct importers unavailable.</p>') +
          renderImportChain(m.path, side) +
          '<label class="field">Record render status for this route <select data-render-path="' +
          escape(m.path) +
          '">' +
          [
            ['unknown', 'Unknown'],
            ['absent', 'Absent'],
            ['rendered', 'Rendered'],
          ]
            .map(
              ([value, label]) =>
                '<option value="' +
                value +
                '" ' +
                (value === render ? 'selected' : '') +
                '>' +
                label +
                '</option>',
            )
            .join('') +
          '</select></label></details>'
        );
      })
      .join('') +
    (modules.length > 100
      ? '<p>Showing the first 100 matching modules. Use the filter to narrow the list.</p>'
      : '');
}
