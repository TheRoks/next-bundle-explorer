import { aggregateModules, type AttributionGroup } from '../../src/domain/module-attribution.js';
import { layoutTreemap, treemapColor } from '../../src/domain/treemap.js';
import type { Current, State } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape, fmt } from '../presentation.js';

const maxTiles = 100;

/** Only positive, reported module attribution is represented by area. */
export function renderTreemap(
  current: Current,
  state: State,
  selectedPackage: string | null,
): void {
  const allGroups = selectedPackage
    ? aggregateModules(current.target.route, 'module', state.scope).filter(
        (group) => group.package.key === selectedPackage,
      )
    : aggregateModules(current.target.route, 'package', state.scope);
  const groups = allGroups.filter((group) => (group.bytes ?? 0) > 0).slice(0, maxTiles);
  const packageName = groups[0]?.package.name ?? selectedPackage ?? '';
  const tiles = layoutTreemap(groups);
  const unknown = allGroups.filter((group) => group.bytes === null || group.bytes === 0).length;
  $('treemap-caption').textContent =
    (selectedPackage ? packageName + ' · modules' : 'Packages') +
    ' · ' +
    (state.scope === 'initial' ? 'initial candidates' : 'all listed client JS') +
    (unknown ? ' · ' + unknown + ' zero or unavailable sizes omitted' : '') +
    (allGroups.length - unknown > maxTiles ? ' · showing largest ' + maxTiles : '');
  $('treemap-back').hidden = !selectedPackage;
  $('treemap-path').textContent = selectedPackage ? 'Packages / ' + packageName : 'Packages';
  $('treemap').innerHTML =
    tiles
      .map((tile, index) => {
        const label = tile.group.name + ' · ' + fmt(tile.group.bytes);
        const style =
          'left:' +
          tile.x / 10 +
          '%;top:' +
          tile.y / 3.6 +
          '%;width:' +
          tile.width / 10 +
          '%;height:' +
          tile.height / 3.6 +
          '%';
        return (
          '<button class="tree-tile tree-color-' +
          treemapColor(tile.group.package.key) +
          '" style="' +
          style +
          '" data-tree-index="' +
          index +
          '" title="' +
          escape(label) +
          '" aria-label="' +
          escape(label) +
          '"><strong>' +
          escape(tile.group.name) +
          '</strong><small>' +
          fmt(tile.group.bytes) +
          '</small></button>'
        );
      })
      .join('') ||
    '<p class="tree-empty">No positive module sizes are available for this view.</p>';
  $('treemap-legend').innerHTML = tiles
    .map(
      (tile, index) =>
        '<button class="tree-key" data-tree-index="' +
        index +
        '"><i class="tree-color-' +
        treemapColor(tile.group.package.key) +
        '"></i>' +
        escape(tile.group.name) +
        ' <small>' +
        fmt(tile.group.bytes) +
        '</small></button>',
    )
    .join('');
}

export function treemapGroups(
  current: Current,
  state: State,
  selectedPackage: string | null,
): AttributionGroup[] {
  const groups = aggregateModules(
    current.target.route,
    selectedPackage ? 'module' : 'package',
    state.scope,
  );
  return groups
    .filter(
      (group) =>
        (group.bytes ?? 0) > 0 && (!selectedPackage || group.package.key === selectedPackage),
    )
    .slice(0, maxTiles);
}
