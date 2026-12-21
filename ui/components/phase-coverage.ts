import { phaseCoverage, type PhaseCoverage } from '../../src/domain/phase-coverage.js';
import type { Current, State } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape, fmt, metricLabels } from '../presentation.js';

const labels = {
  initial: 'Initial candidates',
  render: 'Render-dependent',
  async: 'Async group',
  unknown: 'Unknown phase',
};

function description(coverage: PhaseCoverage): string {
  const unknown = coverage.buckets.find((bucket) => bucket.phase === 'unknown');
  const initial = coverage.buckets[0];
  const reasons = [
    ...(unknown?.count ? [unknown.count + ' chunks have unknown phase'] : []),
    ...(coverage.incompleteGroups
      ? ['the analyzer did not establish complete group coverage']
      : []),
    ...(initial?.missingSizes ? [initial.missingSizes + ' initial candidates lack sizes'] : []),
  ];
  return reasons.length
    ? 'Partial initial evidence · ' + reasons.join(' · ')
    : 'All listed chunks have classified phases; browser loading remains unverified.';
}

export function renderPhaseCoverage(current: Current, state: State): void {
  const container = $('phase-coverage');
  const sides = [
    ...(current.baseline ? [{ name: 'Reference', route: current.baseline.route }] : []),
    { name: 'Current', route: current.target.route },
  ];
  container.innerHTML =
    '<p class="attribution-note">Selected metric · ' +
    escape(metricLabels[state.metric]) +
    '. Listed chunk sizes are build evidence. Render-dependent, async and unknown chunks are excluded from initial candidates.</p>' +
    '<div class="table-wrap"><table><thead><tr><th>PHASE</th>' +
    sides.map((side) => '<th>' + side.name + ' · chunks / known bytes</th>').join('') +
    '</tr></thead><tbody>' +
    Object.keys(labels)
      .map(
        (phase) =>
          '<tr><th scope="row">' +
          labels[phase as keyof typeof labels] +
          '</th>' +
          sides
            .map((side) => {
              const bucket = phaseCoverage(side.route, state.metric).buckets.find(
                (item) => item.phase === phase,
              );
              return (
                '<td>' +
                (bucket
                  ? bucket.count +
                    ' / ' +
                    fmt(bucket.knownBytes) +
                    (bucket.missingSizes ? ' · ' + bucket.missingSizes + ' sizes missing' : '')
                  : '—') +
                '</td>'
              );
            })
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>' +
    sides
      .map((side) => {
        const coverage = phaseCoverage(side.route, state.metric);
        return (
          '<p class="' +
          (coverage.partial ? 'measurement-warning' : 'attribution-note') +
          '">' +
          side.name +
          ' · ' +
          escape(description(coverage)) +
          '</p>'
        );
      })
      .join('') +
    '<p class="attribution-note">Known bytes are partial when sizes are missing. Record a cold browser trace to verify actual initial requests. Route diagnostic totals, when available, use a separate measurement basis.</p>';
}
