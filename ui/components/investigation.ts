import type { InvestigationLead } from '../../src/domain/investigation.js';
import { $ } from '../dom.js';
import { escape } from '../presentation.js';

export function renderInvestigation(lead: InvestigationLead): void {
  $('next-action-description').textContent =
    (lead.kind === 'eager'
      ? 'Observed · '
      : lead.kind === 'regression'
        ? 'Measured · '
        : 'Unverified · ') + lead.evidence;
  $('investigation-title').textContent = lead.title;
  $('investigation-context').innerHTML =
    '<span class="badge">' +
    escape(
      lead.kind === 'eager' ? 'Observed' : lead.kind === 'regression' ? 'Measured' : 'Unverified',
    ) +
    '</span> <code>' +
    escape(lead.route) +
    '</code>' +
    (lead.module ? ' · <code>' + escape(lead.module) + '</code>' : '');
  $('next-action').textContent =
    lead.kind === 'eager'
      ? 'Inspect import chain'
      : lead.kind === 'regression'
        ? 'Inspect route increase'
        : lead.kind === 'unverified'
          ? 'Add route evidence'
          : 'Inspect packages';
}
