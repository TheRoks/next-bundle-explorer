import type { RouteEvidence } from '../../src/domain/evidence.js';
import { opportunities, type OpportunityKind } from '../../src/domain/opportunities.js';
import type { Current, State } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape, fmt } from '../presentation.js';

const labels: Record<OpportunityKind, string> = {
  'observed-eager': 'Observed eager',
  'lazy-candidate': 'Verify loading',
  'shared-dependency': 'Shared source',
  'large-source': 'Application source',
};
const confidence: Record<OpportunityKind, string> = {
  'observed-eager': 'Observed',
  'lazy-candidate': 'Unverified',
  'shared-dependency': 'Inferred',
  'large-source': 'Inferred',
};

export function renderOpportunities(
  current: Current,
  state: State,
  evidence: ReadonlyMap<string, RouteEvidence>,
): void {
  const items = opportunities(current.target.build, state.scope, evidence);
  $('opportunities-caption').textContent =
    items.length + ' leads across ' + current.target.build.routes.length + ' routes';
  $('opportunities-list').innerHTML =
    items
      .slice(0, 100)
      .map(
        (item, index) =>
          '<article class="opportunity"><div><span class="badge ' +
          (item.kind === 'observed-eager' ? 'sus' : '') +
          '">' +
          labels[item.kind] +
          ' · ' +
          confidence[item.kind] +
          '</span><h3>' +
          escape(item.name) +
          '</h3><p>' +
          escape(item.evidence) +
          '</p><p>' +
          escape(item.action) +
          '</p></div><div class="opportunity-actions"><strong>' +
          fmt(item.bytes) +
          '</strong><button class="button" data-opportunity="' +
          index +
          '">Inspect route</button></div></article>',
      )
      .join('') ||
    '<p class="empty">No supported leads were found with the available graph and route evidence. Record a cold navigation and confirm which components rendered, then review Route evidence.</p>';
}
