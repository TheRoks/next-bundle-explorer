import type { Route, Scope } from '../../src/domain/bundle.js';
import { bundleLandscape } from '../../src/domain/bundle-landscape.js';
import type { LandscapeScene } from '../landscape-scene.js';
import { $ } from '../dom.js';
import { escape, fmt } from '../presentation.js';

let scene: LandscapeScene | undefined;
let generation = 0;
let selectBlock: ((index: number) => void) | undefined;
$('landscape-list').addEventListener('click', (event) => {
  const target =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-landscape-index]')
      : null;
  if (target) selectBlock?.(Number(target.dataset.landscapeIndex));
});
$('landscape-rotate').addEventListener('click', () => scene?.rotate());

/** Dispose GPU resources as soon as the optional view is left. */
export function closeLandscape(): void {
  generation++;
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
  $('landscape-rotate').hidden = true;
  if (!blocks.length) return;
  try {
    const { createLandscape } = await import('../landscape-scene.js');
    if (request !== generation) return;
    scene = createLandscape(host, blocks, select);
    $('landscape-rotate').hidden = false;
    $('landscape-status').textContent =
      'Height represents reported module attribution. Select a block or use the package list.';
  } catch {
    if (request === generation) {
      host.replaceChildren();
      $('landscape-status').textContent =
        '3D rendering is unavailable. Use the package list to inspect attribution.';
    }
  }
}
