import type { RenderStatus, Suspect, Phase, Metric } from '../src/domain/bundle.js';
export const iconPaths = {
  layers: 'm12 2 10 5-10 5L2 7l10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  swap: 'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
  warning: 'M12 3 2 20h20L12 3Zm0 6v4m0 3v.1',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 12 4.5 4.5',
  clipboard: 'M9 4H5v17h14V4h-4M9 2h6v5H9zM8 12h8m-8 4h6',
  gauge: 'M4 17a9 9 0 1 1 16 0M12 13l4-4M4 19h16',
  cube: 'm12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5m-9 5v9',
};
export const icon = (name: keyof typeof iconPaths) =>
  '<span data-icon="' +
  name +
  '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  iconPaths[name] +
  '"/></svg></span>';
function isIconName(name: string | undefined): name is keyof typeof iconPaths {
  return typeof name === 'string' && Object.hasOwn(iconPaths, name);
}
export function initializeIcons() {
  for (const placeholder of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    if (isIconName(placeholder.dataset.icon))
      placeholder.innerHTML = icon(placeholder.dataset.icon).replace(/^<span[^>]*>|<\/span>$/g, '');
  }
}
const entities: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const escape = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => entities[char] ?? char);
export const fmt = (value: number | null | undefined) => {
  if (value == null) return '—';
  if (value >= 1024 * 1024) return (value / (1024 * 1024)).toFixed(2) + ' MiB';
  if (value >= 1024) return (value / 1024).toFixed(1) + ' KiB';
  return value.toLocaleString('en-US') + ' B';
};
export const signed = (n: number | null) =>
  n == null ? '—' : (n < 0 ? '−' : n > 0 ? '+' : '') + fmt(Math.abs(n));
export const signClass = (n: number | null) =>
  n === null ? '' : n > 0 ? 'increase' : n < 0 ? 'decrease' : '';
export const renderLabel = (value: RenderStatus) =>
  value === false ? 'Absent from render' : value === true ? 'Rendered' : 'Render unknown';
export const strengthLabel = ({ strength, rendered, phase }: Suspect) =>
  strength === 3
    ? 'Observed eager'
    : phase === 'render'
      ? 'Render-dependent · verify request'
      : rendered === false
        ? 'Absent · review evidence'
        : 'Render unknown';

export const phaseLabels = {
  observed: 'Observed initial',
  initial: 'First-load list',
  bootstrap: 'Bootstrap',
  render: 'Render-dependent',
  async: 'Async group',
  unknown: 'Unknown',
} satisfies Record<Phase, string>;
export const metricLabels = {
  raw: 'Uncompressed output',
  gzip: 'Gzip',
  attributed: 'Attributed raw',
  compressed: 'Attributed compressed',
  stat: 'Webpack asset size',
} satisfies Record<Metric, string>;
