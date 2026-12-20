import { $ } from '../dom.js';
import { escape, fmt, signed, signClass, phaseLabels } from '../presentation.js';
import { filename, moduleLabel, phaseOf } from '../../src/domain/assets.js';
import { unique } from '../../src/domain/collections.js';
import type { Current, State } from '../../src/application/explorer.js';
import { displayedChunk, filterRows, paginate } from '../../src/application/read-model.js';

const pageSize = 35;
export function renderRows(current: Current, state: State) {
  const rows = filterRows(current.rows, state);
  const page = paginate(rows, state.page, pageSize);
  const { pages } = page;
  $('row-count').textContent = rows.length + ' of ' + current.rows.length + ' chunks';
  for (const button of document.querySelectorAll<HTMLElement>('[data-filter]')) {
    const active = button.dataset.filter === state.filter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  $('rows').innerHTML = rows.length
    ? page.items
        .map((row) => {
          const chunk = displayedChunk(row);
          const phase = row.target ? phaseOf(chunk) : null;
          const examples = unique(
            chunk.modules.slice(0, 4).map((m) => m.component || moduleLabel(m.path)),
          ).slice(0, 3);
          const caption = examples.length
            ? chunk.modules.length +
              (chunk.modules.length === 1 ? ' module · ' : ' modules · ') +
              examples.join(', ')
            : 'Module membership unavailable';
          return (
            '<tr><td><button class="chunk-link" data-row="' +
            row.index +
            '" title="' +
            escape(chunk.file) +
            '">' +
            escape(filename(chunk.file)) +
            '</button><small class="chunk-caption">' +
            escape(caption) +
            '</small></td>' +
            '<td><span class="badge ' +
            (phase ?? '') +
            '">' +
            (phase ? phaseLabels[phase] : 'Reference only') +
            '</span>' +
            (row.hits.length ? '<span class="badge sus">Suspect</span>' : '') +
            '</td>' +
            (current.baseline ? '<td class="num">' + fmt(row.left) + '</td>' : '') +
            '<td class="num">' +
            fmt(row.right) +
            '</td>' +
            (current.baseline
              ? '<td class="num ' +
                signClass(row.delta) +
                '">' +
                (row.baseline && row.target
                  ? signed(row.delta)
                  : row.target
                    ? 'Added'
                    : 'Removed') +
                '</td>'
              : '') +
            '<td><button data-row="' +
            row.index +
            '" class="text-button chevron" aria-label="Inspect ' +
            escape(filename(chunk.file)) +
            '">›</button></td></tr>'
          );
        })
        .join('')
    : '<tr><td colspan="' +
      (current.baseline ? 6 : 4) +
      '" class="table-empty">No chunks match these filters.</td></tr>';
  $('pagination').innerHTML =
    pages > 1
      ? '<button class="button" data-page="-1" ' +
        (page.page === 0 ? 'disabled' : '') +
        '>Previous</button><span>Page ' +
        (page.page + 1) +
        ' of ' +
        pages +
        '</span><button class="button" data-page="1" ' +
        (page.page === pages - 1 ? 'disabled' : '') +
        '>Next</button>'
      : '';
  return page.page;
}
