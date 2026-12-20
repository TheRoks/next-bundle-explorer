import { compareAttribution } from '../../src/domain/attribution-comparison.js';
import {
  aggregateModules,
  type AttributionGroup,
  type PackageKind,
} from '../../src/domain/module-attribution.js';
import { moduleLabel } from '../../src/domain/assets.js';
import type { Current, State } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape, fmt, signed, signClass } from '../presentation.js';

export type AttributionMode = 'packages' | 'modules';
const kinds: Record<PackageKind, string> = {
  framework: 'Framework',
  dependency: 'Third-party',
  workspace: 'Workspace path',
  application: 'Application',
  runtime: 'Runtime',
  unknown: 'Unclassified',
};
const maxRows = 100;

export function attributionMetric(format: string): string {
  if (format.includes('Turbopack graph')) return 'Attributed raw module bytes';
  if (format.includes('Webpack')) return 'Webpack module sizes';
  return 'Reported module bytes';
}

function groupSize(group: AttributionGroup): string {
  return (group.missing && group.bytes !== null ? '≥ ' : '') + fmt(group.bytes);
}

export function renderAttribution(
  current: Current,
  state: State,
  mode: AttributionMode,
  query: string,
  category: string,
  requestedPage: number,
): number {
  const groups = aggregateModules(
    current.target.route,
    mode === 'packages' ? 'package' : 'module',
    state.scope,
  );
  const changes = current.baseline
    ? compareAttribution(
        current.baseline.route,
        current.target.route,
        mode === 'packages' ? 'package' : 'module',
        state.scope,
      )
    : [];
  const changeByKey = new Map(changes.map((change) => [change.key, change]));
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = groups.filter(
    (group) =>
      (category === 'all' || group.package.kind === category) &&
      (!normalizedQuery ||
        [group.name, group.package.name, group.package.version ?? ''].some((value) =>
          value.toLowerCase().includes(normalizedQuery),
        )),
  );
  const page = Math.max(0, Math.min(requestedPage, Math.ceil(filtered.length / maxRows) - 1));
  const max = filtered.reduce((largest, group) => Math.max(largest, group.bytes ?? 0), 1);
  $('attribution-caption').textContent =
    attributionMetric(current.target.build.format) +
    ' · ' +
    (state.scope === 'initial' ? 'initial candidates' : 'all listed client JS') +
    ' · ' +
    filtered.length +
    ' of ' +
    groups.length +
    ' entries';
  $('attribution-rows').innerHTML =
    filtered
      .slice(page * maxRows, (page + 1) * maxRows)
      .map((group) => {
        const largest = group.occurrences.toSorted((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1))[0];
        const row = current.rows.find((candidate) => candidate.target === largest?.chunk);
        return (
          '<tr><td><strong class="attribution-name" title="' +
          escape(group.name) +
          '">' +
          escape(mode === 'modules' ? moduleLabel(group.name) : group.name) +
          '</strong><small class="chunk-caption">' +
          escape(
            mode === 'modules'
              ? group.name
              : group.package.version
                ? 'v' + group.package.version
                : kinds[group.package.kind],
          ) +
          '</small></td>' +
          '<td>' +
          escape(kinds[group.package.kind]) +
          '</td><td class="num"><div class="size-bar"><span style="width:' +
          ((group.bytes ?? 0) / max) * 100 +
          '%"></span></div>' +
          escape(groupSize(group)) +
          '</td><td class="num">' +
          fmt(group.initialBytes) +
          '</td><td class="num">' +
          new Set(group.occurrences.map((occurrence) => occurrence.chunk.file)).size +
          (current.baseline
            ? '</td><td class="num ' +
              signClass(changeByKey.get(group.key)?.delta ?? null) +
              '">' +
              signed(changeByKey.get(group.key)?.delta ?? null)
            : '') +
          '</td><td>' +
          (row && largest
            ? '<button class="text-button" data-row="' +
              row.index +
              '" data-module="' +
              escape(largest.module.path) +
              '" aria-label="Inspect ' +
              escape(group.name) +
              '">›</button>'
            : '') +
          '</td></tr>'
        );
      })
      .join('') ||
    '<tr><td colspan="6" class="table-empty">No matching module attribution is available.</td></tr>';
  if (current.baseline) {
    const removed = changes.filter(
      (change) =>
        change.status === 'removed' &&
        change.before &&
        (!normalizedQuery || change.before.name.toLowerCase().includes(normalizedQuery)) &&
        (category === 'all' || change.before.package.kind === category),
    );
    const rows = removed
      .slice(0, 100)
      .map((change) => {
        const group = change.before;
        if (!group) return '';
        return (
          '<tr><td><strong class="attribution-name">' +
          escape(group.name) +
          '</strong><small class="chunk-caption">Reference only</small></td><td>' +
          escape(kinds[group.package.kind]) +
          '</td><td class="num">—</td><td class="num">—</td><td class="num">0</td><td class="num ' +
          signClass(change.delta) +
          '">' +
          signed(change.delta) +
          '</td></tr>'
        );
      })
      .join('');
    $('attribution-removed').innerHTML = rows
      ? '<h3>Removed sources' +
        (removed.length > 100 ? ' · first 100' : '') +
        '</h3><div class="table-wrap"><table><tbody>' +
        rows +
        '</tbody></table></div>'
      : '';
  } else $('attribution-removed').innerHTML = '';
  $('attribution-pagination').innerHTML =
    filtered.length > maxRows
      ? '<button class="button" data-attribution-page="-1" ' +
        (page === 0 ? 'disabled' : '') +
        '>Previous</button><span>Page ' +
        (page + 1) +
        ' of ' +
        Math.ceil(filtered.length / maxRows) +
        '</span><button class="button" data-attribution-page="1" ' +
        ((page + 1) * maxRows >= filtered.length ? 'disabled' : '') +
        '>Next</button>'
      : '';
  return page;
}
