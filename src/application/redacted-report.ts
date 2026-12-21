import type { Build, Metric, Scope } from '../domain/bundle.js';
import type { RoutePair } from '../domain/route-pairs.js';
import type { BudgetReport } from '../domain/budget.js';
import { phaseCoverage } from '../domain/phase-coverage.js';
import { routeKind } from '../domain/route-coverage.js';
import { opportunities } from '../domain/opportunities.js';
import { regressionInvestigation } from '../domain/shared-regressions.js';
import { routeRegressions } from '../domain/route-regressions.js';
import { routeCoverage } from '../domain/route-coverage.js';

export interface SummaryOptions {
  readonly metric: Metric;
  readonly scope: Scope;
  readonly includeRoutes?: boolean;
  readonly budgets?: BudgetReport;
  readonly routePairs?: readonly RoutePair[];
}

/** Strip Markdown control characters and query data from explicitly disclosed routes. */
function safeRoute(path: string): string {
  return (path.split(/[?#]/, 1)[0] ?? '').replace(/[^a-zA-Z0-9/._\-[\]]/g, '_').slice(0, 160);
}

function bytes(value: number | null): string {
  return value === null ? 'unavailable' : String(value) + ' B';
}

function delta(value: number | null): string {
  return value === null ? 'unavailable' : (value > 0 ? '+' : '') + value + ' B';
}

/** Produce a shareable report without capture names, source paths or module names. */
export function redactedReport(
  current: Build,
  reference: Build | null,
  options: SummaryOptions,
): string {
  const paths = [
    ...new Set([
      ...current.routes.map((route) => route.path),
      ...(reference?.routes.map((route) => route.path) ?? []),
      ...(options.budgets?.results.map((result) => result.rule.route) ?? []),
    ]),
  ].toSorted();
  const ids = new Map(paths.map((path, index) => [path, 'R' + String(index + 1).padStart(3, '0')]));
  for (const result of options.budgets?.results ?? []) ids.set(result.rule.route, result.routeId);
  const name = (path: string) =>
    (ids.get(path) ?? 'Unknown route') + (options.includeRoutes ? ' ' + safeRoute(path) : '');
  const { metric, scope } = options;
  const coverage = routeCoverage(current, metric, scope);
  const lines = [
    '# Bundle analysis summary',
    '',
    'Measurement: ' + metric + ' · ' + scope + '.',
    'Page route coverage: ' +
      coverage.complete +
      ' complete, ' +
      coverage.partial +
      ' partial, ' +
      coverage.unavailable +
      ' unavailable.',
    'Other routes: ' +
      coverage.api +
      ' API, ' +
      coverage.internal +
      ' internal, ' +
      coverage.metadata +
      ' metadata, ' +
      coverage.unknown +
      ' unclassified.',
    '',
  ];
  if (!options.includeRoutes)
    lines.push('Route identifiers are anonymized. Source names and paths are excluded.', '');
  if (scope === 'initial') {
    lines.push(
      '## First-load coverage',
      '',
      'Counts and known bytes describe listed client chunks. Non-initial phases are excluded from initial candidates. Browser requests require a trace.',
      '',
    );
    for (const [label, build] of [
      ['Current', current],
      ...(reference ? [['Reference', reference] as const] : []),
    ] as const) {
      const routes = build.routes
        .filter((route) => routeKind(route.path) === 'page')
        .toSorted((a, b) => a.path.localeCompare(b.path));
      for (const route of routes.slice(0, 20)) {
        const phases = phaseCoverage(route, metric);
        const detail = phases.buckets
          .map(
            (bucket) =>
              bucket.phase +
              ' ' +
              bucket.count +
              ' (' +
              bytes(bucket.knownBytes) +
              ', ' +
              bucket.missingSizes +
              ' missing sizes)',
          )
          .join(' · ');
        lines.push(
          '- ' +
            label +
            ' ' +
            name(route.path) +
            ' · ' +
            (phases.partial ? 'partial' : 'classified') +
            ' · ' +
            detail +
            (phases.incompleteGroups ? ' · incomplete group coverage' : ''),
        );
      }
      if (routes.length > 20)
        lines.push('- Additional page routes omitted: ' + (routes.length - 20));
    }
    lines.push('');
  }
  if (reference) {
    const comparison = routeRegressions(reference, current, metric, scope, options.routePairs);
    const investigation = regressionInvestigation(
      reference,
      current,
      metric,
      scope,
      options.routePairs,
    );
    lines.push('## Regression starting point', '');
    if (investigation.largestRoute)
      lines.push(
        'Largest comparable page increase · ' +
          name(investigation.largestRoute.path) +
          ' · ' +
          delta(investigation.largestRoute.delta) +
          '.',
        '',
      );
    else lines.push('No positive change among comparable page routes.', '');
    if (investigation.shared.length) {
      lines.push('Shared matched output increases · each chunk counted once.', '');
      for (const [index, chunk] of investigation.shared.slice(0, 5).entries())
        lines.push(
          '- Shared output ' +
            (index + 1) +
            ' · ' +
            delta(chunk.delta) +
            ' · ' +
            chunk.routes.length +
            ' routes',
        );
      lines.push('');
    }
    lines.push('## Route changes', '');
    if (comparison.warnings.length)
      lines.push(
        '**Comparison warnings**',
        ...comparison.warnings.map((warning) => '- ' + warning),
        '',
      );
    lines.push(
      '| Route | Status | Reference | Current | Change | Basis / coverage |',
      '| --- | --- | --- | --- | --- | --- |',
    );
    for (const route of comparison.routes.slice(0, 20)) {
      const describe = (total: typeof route.current) =>
        !total
          ? '—'
          : bytes(total.size) +
            (total.exact ? '' : ' (partial)') +
            ' · ' +
            total.basis +
            ' · ' +
            (total.count - total.missing) +
            '/' +
            total.count;
      lines.push(
        '| ' +
          [
            name(route.path),
            route.explicit
              ? 'paired with ' +
                (options.includeRoutes && route.referencePath
                  ? safeRoute(route.referencePath)
                  : 'reference route')
              : route.status,
            describe(route.reference),
            describe(route.current),
            delta(route.delta),
            route.unavailable ?? 'Comparable or single build',
          ].join(' | ') +
          ' |',
      );
    }
    if (comparison.routes.length > 20)
      lines.push('', 'Additional routes omitted: ' + (comparison.routes.length - 20) + '.');
    lines.push('');
  }
  if (options.budgets) {
    lines.push(
      '## Budget checks',
      '',
      '| Route | Check | Actual | Limit | Result | Basis |',
      '| --- | --- | --- | --- | --- | --- |',
    );
    for (const result of options.budgets.results)
      for (const check of result.checks)
        lines.push(
          '| ' +
            [
              name(result.rule.route),
              check.kind,
              bytes(check.actual),
              bytes(check.limit),
              check.status,
              result.targetMeasurement?.basis ?? 'unavailable',
            ].join(' | ') +
            ' |',
        );
    lines.push('');
  }
  const leads = opportunities(current, scope)
    .filter((item) => item.kind === 'lazy-candidate' || item.kind === 'observed-eager')
    .slice(0, 5);
  lines.push('## Investigation leads', '');
  if (!leads.length)
    lines.push(
      'No lazy-import leads were identified from the supplied build. This does not establish that loading is optimal.',
      'Graph imports alone cannot confirm browser requests or whether a component rendered. Inspect route evidence and record a cold navigation and render status.',
      '',
    );
  else {
    lines.push('| Lead | Evidence | Attributed bytes | Routes |', '| --- | --- | --- | --- |');
    for (const [index, lead] of leads.entries())
      lines.push(
        '| ' +
          [
            'Lead ' + (index + 1),
            lead.kind,
            bytes(lead.bytes),
            lead.routes.map((path) => ids.get(path) ?? 'Unknown').join(', '),
          ].join(' | ') +
          ' |',
      );
    lines.push(
      '',
      'Attribution is not a potential transfer saving. Verify browser requests and rendered content.',
      '',
    );
  }
  return lines.join('\n');
}

/** Wrap the redacted summary for a single updateable pull request comment. */
export function pullRequestReport(summary: string, budgets?: BudgetReport): string {
  const status = !budgets
    ? 'No budget configured'
    : budgets.results.some((r) => r.status === 'exceeded')
      ? 'Budget exceeded'
      : budgets.passed
        ? 'Budgets passed'
        : 'Checks unavailable';
  const content = summary.replace(/^# Bundle analysis summary\n+/, '');
  return [
    '## Next.js bundle analysis',
    '',
    '**' + status + '**',
    '',
    '<details><summary>Route changes, coverage and investigation leads</summary>',
    '',
    content,
    '',
    '</details>',
    '',
    '<!-- next-bundle-explorer:report -->',
  ].join('\n');
}
