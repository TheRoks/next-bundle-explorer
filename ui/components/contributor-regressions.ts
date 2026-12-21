import { contributorRegressions } from '../../src/domain/contributor-regressions.js';
import type { Current, State } from '../../src/application/explorer.js';
import type { RoutePair } from '../../src/domain/route-pairs.js';
import { $ } from '../dom.js';
import { escape, signed } from '../presentation.js';

export function renderContributors(
  current: Current,
  state: State,
  pairs: readonly RoutePair[],
): void {
  const panel = $('contributor-regressions');
  panel.hidden = !current.baseline;
  if (!current.baseline) return;
  const kind =
    ($('contributor-kind') as HTMLSelectElement).value === 'module' ? 'module' : 'package';
  const items = contributorRegressions(
    current.baseline.build,
    current.target.build,
    kind,
    state.scope,
    pairs,
  );
  panel.innerHTML =
    '<p class="attribution-note">Reported source attribution · maximum increase on one comparable route. Values are not transfer sizes or guaranteed savings.</p>' +
    (items
      .slice(0, 20)
      .map(
        (item, index) =>
          '<article class="opportunity"><div><strong>' +
          escape(item.name) +
          '</strong><p>' +
          item.routes.length +
          ' affected routes · ' +
          escape(item.status) +
          '</p>' +
          (item.importers.length
            ? '<details><summary>Known importers</summary><ul>' +
              item.importers.map((path) => '<li><code>' + escape(path) + '</code></li>').join('') +
              '</ul></details>'
            : '<p>Importer evidence unavailable.</p>') +
          '</div><div class="opportunity-actions"><strong>' +
          signed(item.maxIncrease) +
          '</strong><button class="button" data-contributor="' +
          index +
          '" data-contributor-kind="' +
          kind +
          '">Inspect contributor</button></div></article>',
      )
      .join('') ||
      '<p class="empty">No complete positive source attribution changes are available.</p>');
}
