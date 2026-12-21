import type { Current, State } from '../../src/application/explorer.js';
import { changeHeatmap } from '../../src/domain/change-heatmap.js';
import { filename } from '../../src/domain/assets.js';
import { $ } from '../dom.js';
import { escape, fmt } from '../presentation.js';

export function renderHeatmap(current: Current, state: State): void {
  const cells = current.baseline ? changeHeatmap(current.rows) : [];
  $('heatmap-caption').textContent = 'Selected metric · ' + state.metric + ' · change in bytes';
  if (!current.baseline) {
    $('heatmap-cells').innerHTML =
      '<p class="empty">Choose Compare builds or routes to see changes.</p>';
    return;
  }
  $('heatmap-cells').innerHTML =
    cells
      .slice(0, 100)
      .map((cell) => {
        const value = cell.bytes === null ? 'Unavailable' : fmt(Math.abs(cell.bytes));
        const label = filename(cell.file) + ' · ' + cell.kind + ' · ' + value;
        return (
          '<button class="heat-cell heat-' +
          cell.kind +
          '" style="--heat:' +
          Math.max(0.12, cell.intensity) +
          '" data-row="' +
          cell.index +
          '" aria-label="' +
          escape(label) +
          '" title="' +
          escape(label) +
          '"><strong>' +
          escape(filename(cell.file)) +
          '</strong><small>' +
          escape(cell.kind + ' · ' + value) +
          '</small></button>'
        );
      })
      .join('') || '<p class="empty">No chunks to compare.</p>';
}
