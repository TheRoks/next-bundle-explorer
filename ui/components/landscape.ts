import type { Route, Scope } from '../../src/domain/bundle.js';
import { bundleLandscape } from '../../src/domain/bundle-landscape.js';
import type { LandscapeScene } from '../landscape-scene.js';
import { $ } from '../dom.js';
import { escape, fmt } from '../presentation.js';

let scene: LandscapeScene | undefined;
let generation = 0;
let listeners: AbortController | undefined;
let selectBlock: ((index: number) => void) | undefined;
$('landscape-list').addEventListener('click', (event) => {
  const target =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-landscape-index]')
      : null;
  if (target) selectBlock?.(Number(target.dataset.landscapeIndex));
});
$('landscape-rotate').addEventListener('click', () => scene?.rotate(1));
$('landscape-left').addEventListener('click', () => scene?.rotate(-1));
$('landscape-reset').addEventListener('click', () => scene?.reset());

/** Dispose GPU resources as soon as the optional view is left. */
export function closeLandscape(): void {
  generation++;
  listeners?.abort();
  listeners = undefined;
  scene?.dispose();
  scene = undefined;
  selectBlock = undefined;
}

export async function renderLandscape(
  route: Route,
  scope: Scope,
  select: (key: string) => void,
): Promise<void> {
  closeLandscape();
  const request = generation;
  const blocks = bundleLandscape(route, scope);
  const host = $('landscape-canvas');
  host.replaceChildren();
  $('landscape-list').innerHTML =
    blocks
      .map(
        (block, index) =>
          '<button class="landscape-item" data-landscape-index="' +
          index +
          '">' +
          escape(block.name) +
          ' <small>' +
          fmt(block.bytes) +
          '</small></button>',
      )
      .join('') || '<p>No positive attribution sizes available.</p>';
  selectBlock = (index) => {
    const block = blocks[index];
    if (block) select(block.key);
  };
  $('landscape-status').textContent = blocks.length
    ? 'Loading 3D view…'
    : 'No attributed packages to display.';
  $('landscape-controls').hidden = true;
  $('landscape-preview').textContent = '';
  if (!blocks.length) return;
  try {
    const { createLandscape } = await import('../landscape-scene.js');
    if (request !== generation) return;
    scene = createLandscape(host, blocks, select);
    $('landscape-controls').hidden = false;
    listeners = new AbortController();
    host.addEventListener(
      'landscape-preview',
      (event) => {
        const key: unknown = (event as CustomEvent<unknown>).detail;
        const block = blocks.find((item) => item.key === key);
        $('landscape-preview').textContent = block ? block.name + ' · ' + fmt(block.bytes) : '';
      },
      { signal: listeners.signal },
    );
    $('landscape-status').textContent =
      'Height represents reported module attribution. Drag to rotate, select a block, or use the package list.';
  } catch {
    if (request === generation) {
      host.replaceChildren();
      $('landscape-status').textContent =
        '3D rendering is unavailable. Use the package list to inspect attribution.';
    }
  }
}
