import { escape } from './presentation.js';

// Central DOM contract, checked against the actual HTML element at runtime.
const elementTypes = {
  'baseline-build': HTMLSelectElement,
  'target-build': HTMLSelectElement,
  'baseline-route': HTMLSelectElement,
  'target-route': HTMLSelectElement,
  'attribution-category': HTMLSelectElement,
  'attribution-search': HTMLInputElement,
  'routes-search': HTMLInputElement,
  metric: HTMLSelectElement,
  scope: HTMLSelectElement,
  theme: HTMLSelectElement,
  sort: HTMLSelectElement,
  search: HTMLInputElement,
  files: HTMLInputElement,
  'build-name': HTMLInputElement,
  patterns: HTMLInputElement,
  paste: HTMLTextAreaElement,
  observed: HTMLTextAreaElement,
  absent: HTMLTextAreaElement,
  'import-dialog': HTMLDialogElement,
  'help-dialog': HTMLDialogElement,
  'detail-dialog': HTMLDialogElement,
  'evidence-dialog': HTMLDialogElement,
  'import-form': HTMLFormElement,
  'evidence-form': HTMLFormElement,
  'submit-import': HTMLButtonElement,
  'open-import': HTMLButtonElement,
  'show-suspects': HTMLButtonElement,
  evidence: HTMLButtonElement,
  help: HTMLButtonElement,
  swap: HTMLButtonElement,
} as const;
type TypedId = keyof typeof elementTypes;
function hasType(id: string): id is TypedId {
  return Object.hasOwn(elementTypes, id);
}
export function $<T extends TypedId>(id: T): InstanceType<(typeof elementTypes)[T]>;
export function $(id: string): HTMLElement;
export function $(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error('Missing dashboard element: ' + id);
  if (hasType(id) && !(element instanceof elementTypes[id]))
    throw new Error('Unexpected dashboard element type: ' + id);
  return element;
}

export function options(
  element: HTMLSelectElement,
  items: readonly (readonly [string, string])[],
  selected: string,
) {
  element.innerHTML = items
    .map(([value, label]) => '<option value="' + escape(value) + '">' + escape(label) + '</option>')
    .join('');
  element.value = selected;
}
