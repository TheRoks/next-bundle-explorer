import { searchEntries, type SearchEntry } from '../../src/domain/search-index.js';
import { $ } from '../dom.js';

export function initializePalette(
  entries: () => readonly SearchEntry[],
  navigate: (entry: SearchEntry) => void,
): void {
  const dialog = $('command-dialog') as HTMLDialogElement;
  const input = $('command-query') as HTMLInputElement;
  const list = $('command-results');
  let matches: SearchEntry[] = [];
  let active = 0;
  let previous: HTMLElement | null = null;
  const render = () => {
    matches = searchEntries(entries(), input.value);
    active = 0;
    paint();
  };
  const paint = () => {
    list.replaceChildren();
    matches.forEach((entry, index) => {
      const row = document.createElement('li');
      row.id = 'command-result-' + index;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(index === active));
      row.textContent = entry.kind + ' · ' + entry.label + ' · ' + entry.detail;
      row.addEventListener('click', () => choose(index));
      list.append(row);
    });
    input.setAttribute('aria-activedescendant', matches.length ? 'command-result-' + active : '');
    $('command-status').textContent = matches.length + ' results shown';
  };
  const choose = (index: number) => {
    const entry = matches[index];
    if (!entry) return;
    dialog.close();
    navigate(entry);
  };
  const open = () => {
    if (dialog.open) return;
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    input.value = '';
    render();
    dialog.showModal();
    input.focus();
  };
  $('open-command').addEventListener('click', open);
  input.addEventListener('input', render);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(active);
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      active = Math.max(
        0,
        Math.min(matches.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)),
      );
      paint();
      list.children[active]?.scrollIntoView({ block: 'nearest' });
    }
  });
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      open();
    }
  });
  dialog.addEventListener('close', () => {
    if (previous?.isConnected) previous.focus();
  });
}
