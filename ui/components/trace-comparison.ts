import type { Current } from '../../src/application/explorer.js';
import type { AttachedTrace } from '../../src/domain/trace.js';
import { compareTraces } from '../../src/domain/trace-comparison.js';
import { $ } from '../dom.js';
import { escape, fmt, signed } from '../presentation.js';

export function renderTraceComparison(current: Current, traces: readonly AttachedTrace[]): void {
  const panel = $('trace-comparison');
  panel.hidden = !current.baseline;
  if (!current.baseline) return;
  const route = current.target.route.path;
  const find = (id: string | undefined, path: string) =>
    traces.find((trace) => trace.captureId === id && trace.route === path);
  const a = find(current.baseline.build.capture?.id, current.baseline.route.path);
  const b = find(current.target.build.capture?.id, route);
  panel.innerHTML = '<h3>Browser observations</h3><p>Selected route · ' + escape(route) + '</p>';
  if (!a || !b) {
    panel.innerHTML +=
      '<p>Attach the same trace scenario to both captures to compare requests.</p>';
    return;
  }
  const comparison = compareTraces(a, b);
  if (comparison.warnings.length)
    panel.innerHTML +=
      '<p class="measurement-warning">' + escape(comparison.warnings.join(' ')) + '</p>';
  if (!comparison.comparable) return;
  panel.innerHTML +=
    '<p>Scenario · ' +
    escape(b.scenario?.name) +
    ' · encoded script response bodies only. Build estimates are shown separately in the route table.</p>' +
    comparison.phases
      .map(
        (phase) =>
          '<details><summary>' +
          escape(phase.phase) +
          ' · ' +
          fmt(phase.beforeBytes) +
          ' → ' +
          fmt(phase.afterBytes) +
          ' · ' +
          signed(phase.deltaBytes) +
          ' · ' +
          phase.added.length +
          ' added / ' +
          phase.removed.length +
          ' removed</summary>' +
          '<ul>' +
          phase.added.map((file) => '<li>Added · <code>' + escape(file) + '</code></li>').join('') +
          phase.removed
            .map((file) => '<li>Removed · <code>' + escape(file) + '</code></li>')
            .join('') +
          '</ul></details>',
      )
      .join('');
}
