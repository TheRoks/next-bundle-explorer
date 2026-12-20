import { importChains } from '../../src/domain/import-chain.js';
import type { Route } from '../../src/domain/bundle.js';
import { escape } from '../presentation.js';

/** Defer graph traversal until the developer opens the chain. */
export function renderImportChain(path: string, side: 'baseline' | 'target'): string {
  return (
    '<details class="import-chain" data-chain-source="' +
    escape(path) +
    '" data-chain-side="' +
    side +
    '"><summary>Explore import chains</summary></details>'
  );
}

export function importChainContents(
  route: Route,
  path: string,
  side: 'baseline' | 'target',
): string {
  const chains = importChains(route, path);
  if (!chains.length) return '<p>No importer chain available for this route.</p>';
  return chains
    .map(
      (chain, index) =>
        '<div class="chain-path"><small>Path ' +
        (index + 1) +
        '</small><ol>' +
        chain.steps
          .map(
            (step) =>
              '<li><button class="chain-link" data-chain-path="' +
              escape(step.path) +
              '" data-chain-side="' +
              side +
              '">' +
              escape(step.path) +
              '</button><small>' +
              escape(step.kind) +
              '</small></li>',
          )
          .join('') +
        '</ol><small>' +
        (chain.end === 'cycle'
          ? 'Cycle detected'
          : chain.end === 'limit'
            ? 'Depth limit reached'
            : 'No further importer in the supplied graph') +
        '</small></div>',
    )
    .join('');
}
