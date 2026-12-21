import { METRICS, SCOPES, type Build } from '../src/domain/bundle.js';
import {
  FILTERS,
  SORTS,
  SIDES,
  choice,
  type Current,
  type Inspector,
  type Side,
} from '../src/application/explorer.js';
import { ExplorerSession } from '../src/application/session.js';
import {
  initialBuildIds,
  linkedBuildIds,
  type BuildIndexEntry,
} from '../src/application/build-index.js';
import { availableMetrics, compareSelections } from '../src/application/read-model.js';
import { locateModule } from '../src/domain/import-chain.js';
import { explainAssetMatches, type EvidenceMatchReport } from '../src/domain/evidence.js';
import { decodeRoutePairs, referenceRoute, type RoutePair } from '../src/domain/route-pairs.js';
import type { AttachedTrace } from '../src/domain/trace.js';
import { decodeAttachedTrace } from '../src/infrastructure/formats/trace.js';
import { unique } from '../src/domain/collections.js';
import { combine } from '../src/domain/merge.js';
import { normalize } from '../src/infrastructure/formats/explorer.js';
import { nonEmptyLines, networkAssets, observedAssets } from '../src/infrastructure/formats/har.js';
import { errorMessage, record } from '../src/infrastructure/formats/json.js';
import { parse } from '../src/infrastructure/formats/parse.js';
import { $, options, routeOptions } from './dom.js';
import { applyTheme, loadPreferences, savePreferences, THEMES } from './preferences.js';
import { bytesLimit, readFile } from './files.js';
import { escape, initializeIcons, metricLabels } from './presentation.js';
import { initializeHelp } from './components/help.js';
import { renderStats, renderChart } from './components/summary.js';
import { renderAttribution, type AttributionMode } from './components/attribution.js';
import { opportunities } from '../src/domain/opportunities.js';
import { provenanceFiles } from '../src/domain/provenance-details.js';
import { captureDifferences, captureInvocation } from '../src/domain/capture-details.js';
import { dependencyVersions } from '../src/domain/dependency-versions.js';
import { renderBoundaries } from './components/boundaries.js';
import { renderVersions } from './components/versions.js';
import { renderOpportunities } from './components/opportunities.js';
import { closeLandscape, renderLandscape } from './components/landscape.js';
import { aggregateModules } from '../src/domain/module-attribution.js';
import { renderTrend } from './components/trend.js';
import type { RouteTrend } from '../src/domain/route-trend.js';
import { renderHeatmap } from './components/heatmap.js';
import { renderWaterfall } from './components/waterfall.js';
import { renderTreemap, treemapGroups } from './components/treemap.js';
import { renderRoutes } from './components/routes.js';
import { renderRows } from './components/chunks.js';
import { renderSuspects } from './components/suspects.js';
import { renderDetail, renderModules } from './components/inspector.js';
import { importChainContents } from './components/import-chain.js';
import {
  investigationLead,
  investigationBrief,
  type InvestigationLead,
} from '../src/domain/investigation.js';
import { contributorRegressions } from '../src/domain/contributor-regressions.js';
import { renderContributors } from './components/contributor-regressions.js';
import {
  encodeLocation,
  decodeLocation,
  INVESTIGATION_VIEWS,
} from '../src/domain/investigation-location.js';
import { initializePalette } from './components/command-palette.js';
import { searchIndex, type SearchEntry } from '../src/domain/search-index.js';
import { renderInvestigation } from './components/investigation.js';

const showMatchReport = (
  report: EvidenceMatchReport | null,
  error = '',
  target = 'evidence-match-preview',
) => {
  const preview = $(target);
  preview.replaceChildren();
  if (error) {
    preview.textContent = error;
    return;
  }
  if (!report) return;
  const summary = document.createElement('p');
  summary.textContent =
    report.matched +
    ' matched · ' +
    report.unmatched +
    ' unmatched · ' +
    report.ambiguous +
    ' ambiguous';
  const list = document.createElement('ul');
  for (const match of report.matches.filter((item) => item.status !== 'matched').slice(0, 100)) {
    const item = document.createElement('li');
    item.textContent =
      match.input +
      (match.status === 'ambiguous'
        ? ' · Ambiguous: ' + match.candidates.join(', ')
        : ' · No matching chunk in this route');
    list.append(item);
  }
  preview.append(summary, list);
};

/** The browser composition root: bind UI events to application commands and read models. */
function mount(
  builds: readonly Build[],
  reference: string | null,
  sourceRoot: string | null,
  defaultRoute: string | null,
  attachedTraces: readonly AttachedTrace[],
  compareReference = false,
  buildEntries: readonly BuildIndexEntry[] = [],
  initialIds: readonly string[] = [],
  trendsAvailable = false,
  routePairs: readonly RoutePair[] = [],
): void {
  const session = new ExplorerSession(
    builds,
    reference,
    defaultRoute,
    compareReference,
    initialIds,
  );
  const state = session.state;
  // Orient mappings to the selected builds, including after a swap.
  function activePairs(): readonly RoutePair[] {
    const selection = session.select();
    if (!selection.baseline) return [];
    const before = new Set(selection.baseline.build.routes.map((route) => route.path));
    const after = new Set(selection.target.build.routes.map((route) => route.path));
    return routePairs.flatMap((pair) =>
      before.has(pair.reference) && after.has(pair.current)
        ? [pair]
        : before.has(pair.current) && after.has(pair.reference)
          ? [{ reference: pair.current, current: pair.reference }]
          : [pair],
    );
  }
  if (compareReference) {
    session.select();
    const path = referenceRoute(state.targetRoute, activePairs());
    if (session.select().baseline?.build.routes.some((route) => route.path === path))
      session.selectRoute('baseline', path);
  }

  const preferences = loadPreferences();
  let theme = preferences.theme ?? 'system';
  if (preferences.view) session.setView(preferences.view);
  $('theme').value = theme;
  $('scope').value = state.scope;
  $('search').value = state.search;
  $('routes-search').value = preferences.routeSearch ?? '';
  $('attribution-search').value = preferences.sourceSearch ?? '';
  const category = $('attribution-category');
  category.value = preferences.category ?? 'all';
  if (!category.value) category.value = 'all';
  applyTheme(theme);
  const persist = () =>
    savePreferences({
      theme,
      view: {
        metric: state.metric,
        scope: state.scope,
        filter: state.filter,
        sort: state.sort,
        search: state.search,
      },
      routeSearch: $('routes-search').value,
      sourceSearch: $('attribution-search').value,
      category: category.value,
    });
  $('theme').addEventListener('change', () => {
    theme = choice(THEMES, $('theme').value) ?? 'system';
    applyTheme(theme);
    persist();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (theme === 'system') applyTheme(theme);
  });
  let current: Current;
  let lead: InvestigationLead;
  let inspector: Inspector | undefined;
  let inspectorTrigger: HTMLElement | null = null;
  let files: File[] = [];
  let dataView:
    | AttributionMode
    | 'chunks'
    | 'waterfall'
    | 'heatmap'
    | 'trend'
    | 'landscape'
    | 'routes'
    | 'treemap'
    | 'opportunities'
    | 'versions'
    | 'boundaries' = 'routes';
  let attributionPage = 0;
  let trendRequest = 0;
  let trendKey = '';
  const trendCache = new Map<string, RouteTrend>();
  const loadTrend = async () => {
    const route = current.target.route.path;
    const key = JSON.stringify([route, state.metric, state.scope]);
    if (trendKey === key) return;
    trendKey = key;
    const request = ++trendRequest;
    if (!trendsAvailable) {
      $('trend-content').textContent = 'Local capture history is unavailable in this session.';
      return;
    }
    const cached = trendCache.get(key);
    if (cached) {
      renderTrend(cached);
      return;
    }
    $('trend-content').textContent = 'Loading capture history…';
    try {
      const query = new URLSearchParams({ route, metric: state.metric, scope: state.scope });
      const response = await fetch('/api/trend?' + query, { cache: 'no-store' });
      if (!response.ok) throw new Error('Unable to load capture history.');
      const trend = (await response.json()) as RouteTrend;
      trendCache.set(key, trend);
      if (request === trendRequest) renderTrend(trend);
    } catch (error) {
      if (request === trendRequest) {
        trendKey = '';
        $('trend-content').textContent = errorMessage(error);
      }
    }
  };
  let treePackage: string | null = null;
  const renderActiveView = () => {
    $('attribution').hidden =
      dataView === 'landscape' ||
      dataView === 'trend' ||
      dataView === 'heatmap' ||
      dataView === 'waterfall' ||
      dataView === 'chunks' ||
      dataView === 'routes' ||
      dataView === 'treemap' ||
      dataView === 'opportunities' ||
      dataView === 'versions' ||
      dataView === 'boundaries';
    $('landscape-view').hidden = dataView !== 'landscape';
    if (dataView === 'landscape') {
      void renderLandscape(current.target.route, state.scope, (key) => {
        dataView = 'packages';
        const group = aggregateModules(current.target.route, 'package', state.scope).find(
          (item) => item.key === key,
        );
        $('attribution-search').value = group?.name ?? '';
        $('attribution-category').value = 'all';
        renderActiveView();
        $('attribution-title').scrollIntoView({ block: 'start' });
      });
    } else closeLandscape();
    $('trend-view').hidden = dataView !== 'trend';
    if (dataView === 'trend') void loadTrend();
    $('heatmap-view').hidden = dataView !== 'heatmap';
    if (dataView === 'heatmap') renderHeatmap(current, state);
    $('waterfall-view').hidden = dataView !== 'waterfall';
    if (dataView === 'waterfall') renderWaterfall(current, state, attachedTraces);
    $('boundaries-view').hidden = dataView !== 'boundaries';
    if (dataView === 'boundaries') renderBoundaries(current);
    $('versions-view').hidden = dataView !== 'versions';
    if (dataView === 'versions') renderVersions(current, state);
    $('opportunities-view').hidden = dataView !== 'opportunities';
    if (dataView === 'opportunities')
      renderOpportunities(current, state, session.evidenceFor(current.target.build.id));
    $('treemap-view').hidden = dataView !== 'treemap';
    if (dataView === 'treemap') renderTreemap(current, state, treePackage);
    $('routes-view').hidden = dataView !== 'routes';
    if (dataView === 'routes') {
      renderRoutes(current, state, $('routes-search').value, attachedTraces, activePairs());
      $('contributor-details').hidden = !current.baseline;
      if (($('contributor-details') as HTMLDetailsElement).open)
        renderContributors(current, state, activePairs());
    }
    $('explorer').hidden = dataView !== 'chunks';
    for (const button of document.querySelectorAll<HTMLElement>('[data-data-view]')) {
      const active = button.dataset.dataView === dataView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    if (
      dataView !== 'landscape' &&
      dataView !== 'trend' &&
      dataView !== 'heatmap' &&
      dataView !== 'waterfall' &&
      dataView !== 'chunks' &&
      dataView !== 'routes' &&
      dataView !== 'treemap' &&
      dataView !== 'opportunities' &&
      dataView !== 'versions' &&
      dataView !== 'boundaries'
    ) {
      $('attribution-title').textContent = dataView === 'packages' ? 'Packages' : 'Modules';
      attributionPage = renderAttribution(
        current,
        state,
        dataView,
        $('attribution-search').value,
        $('attribution-category').value,
        attributionPage,
      );
    }
    session.setView({ page: renderRows(current, state) });
  };
  let treeReturnFocus: { index: string; legend: boolean } | null = null;

  const refresh = (reset = false) => {
    if (reset) {
      session.setView({ page: 0 });
      attributionPage = 0;
      treePackage = null;
    }
    const selected = session.select();
    const names: [string, string][] = [
      ...buildEntries,
      ...session.builds.filter((build) => !buildEntries.some((entry) => entry.id === build.id)),
    ].map((build) => [
      build.id,
      build.name +
        (build.capture ? ' · ' + build.capture.app : '') +
        (build.capture?.id === reference ? ' · Pinned reference' : '') +
        (build.nextVersion ? ' · Next ' + build.nextVersion : ''),
    ]);
    const comparing = selected.baseline !== null;
    $('reference-controls').hidden = !comparing;
    $('swap').hidden = !comparing;
    $('inspect-mode').classList.toggle('active', !comparing);
    $('compare-mode').classList.toggle('active', comparing);
    $('inspect-mode').setAttribute('aria-pressed', String(!comparing));
    $('compare-mode').setAttribute('aria-pressed', String(comparing));
    document.querySelectorAll<HTMLElement>('.compare-column').forEach((column) => {
      column.hidden = !comparing;
    });
    const deltaOption = $('sort').querySelector<HTMLOptionElement>('option[value="delta"]');
    if (deltaOption) deltaOption.disabled = !comparing;
    $('sort').value = state.sort;
    for (const side of SIDES) {
      const selection = selected[side];
      if (!selection) continue;
      options($(`${side}-build`), names, state[side]);
      routeOptions(
        $(`${side}-route`) as HTMLSelectElement,
        selection.build.routes,
        selection.route.path,
      );
    }
    const available = availableMetrics(selected);
    if (!available.includes(state.metric)) session.setView({ metric: available[0] ?? 'raw' });
    $('scope').value = state.scope;
    options(
      $('metric'),
      (available.length ? available : (['raw'] as const)).map((metric) => [
        metric,
        metricLabels[metric],
      ]),
      state.metric,
    );
    const count = selected.target.saved.observed.length;
    const report = selected.target.saved.matchReport;
    $('evidence-summary').hidden = !report;
    if (report)
      $('evidence-summary-text').textContent =
        selected.target.route.path +
        ' · ' +
        report.matched +
        ' matched · ' +
        report.unmatched +
        ' unmatched · ' +
        report.ambiguous +
        ' ambiguous · ' +
        (selected.target.saved.prefetch?.length ?? 0) +
        ' background prefetches · ' +
        (selected.target.saved.interactionReport?.matched ?? 0) +
        ' matched after interaction · ' +
        (selected.target.saved.interactionReport?.unmatched ?? 0) +
        ' unmatched after interaction';
    $('context').innerHTML =
      '<span class="context-tag">LOCAL SNAPSHOTS</span><span>' +
      escape(
        unique(
          [selected.baseline, selected.target].flatMap((s) => (s ? [s.build.format] : [])),
        ).join(' / '),
      ) +
      ' · ' +
      (count
        ? count + ' recorded initial requests matched'
        : 'Browser request evidence can be added per route') +
      '</span>';
    const details = $('capture-details');
    const selectedBuilds = [selected.baseline?.build, selected.target.build].filter(
      (build): build is NonNullable<typeof build> => Boolean(build),
    );
    details.hidden = !selectedBuilds.some((build) => build.capture);
    const content = $('capture-details-content');
    content.replaceChildren();
    for (const build of selectedBuilds) {
      const capture = build.capture;
      if (!capture) continue;
      const line = document.createElement('p');
      line.textContent = [
        capture.app,
        capture.branch ?? 'Unknown branch',
        capture.commit?.slice(0, 12) ?? 'Unknown commit',
        capture.dirty === null
          ? 'Unknown working tree state'
          : capture.dirty
            ? 'Working tree changed'
            : 'Clean',
        'Next.js ' + capture.nextVersion,
        'Profile ' + (capture.buildProfile ?? 'not recorded'),
        capture.createdAt,
        capture.id === reference ? 'Pinned reference' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      content.append(line);
      const fileCoverage = document.createElement('p');
      fileCoverage.textContent =
        'Fingerprint coverage: ' + (capture.configurationFiles?.join(', ') || 'Not recorded');
      content.append(fileCoverage);
      const output = document.createElement('p');
      output.textContent =
        'Production output: ' +
        (capture.buildOutput === 'same-command'
          ? 'Built and analyzed together'
          : capture.buildOutput === 'verified-existing'
            ? 'Verified existing build receipt'
            : capture.buildOutput === 'unverified'
              ? 'Unverified local files'
              : capture.buildOutput === 'missing'
                ? 'Not found'
                : 'Not recorded');
      content.append(output);
    }
    if (selected.baseline?.build.capture && selected.target.build.capture) {
      const recordedFiles = provenanceFiles(
        selected.baseline.build.capture,
        selected.target.build.capture,
      );
      const section = document.createElement('details');
      const heading = document.createElement('summary');
      heading.textContent = 'Recorded file changes (' + recordedFiles.length + ')';
      section.append(heading);
      const list = document.createElement('ul');
      for (const file of recordedFiles) {
        const item = document.createElement('li');
        item.textContent = file.change + ' · ' + file.name;
        list.append(item);
      }
      section.append(list);
      content.append(section);
    }
    const differences = selected.baseline
      ? captureDifferences(selected.baseline.build, selected.target.build)
      : [];
    if (differences.length) {
      const warning = document.createElement('p');
      warning.className = 'measurement-warning';
      warning.textContent = differences.join(' · ');
      content.append(warning);
      const note = document.createElement('p');
      note.textContent =
        'Analyzer options and declared profiles affect comparability. Other recorded file changes require review. Environment values and transitive configuration are not checked.';
      content.append(note);
      $('context').append(
        Object.assign(document.createElement('span'), {
          className: 'badge sus',
          textContent: 'Review capture differences',
        }),
      );
    }
    const invocation = captureInvocation(
      selected.target.build,
      selected.baseline?.build ?? null,
      selected.target.route.path,
    );
    if (invocation) {
      const label = document.createElement('p');
      label.textContent =
        'Run from the application directory to reopen these captures on the current route.';
      const command = document.createElement('input');
      command.readOnly = true;
      command.value = invocation;
      command.setAttribute('aria-label', 'Reopen captures command');
      command.className = 'capture-command';
      command.addEventListener('focus', () => command.select());
      const copy = document.createElement('button');
      copy.className = 'button';
      copy.textContent = 'Copy command';
      copy.addEventListener('click', () => {
        void navigator.clipboard?.writeText(invocation).then(
          () => {
            copy.textContent = 'Copied';
          },
          () => {
            command.focus();
            command.select();
          },
        );
        if (!navigator.clipboard) {
          command.focus();
          command.select();
        }
      });
      content.append(label, command, copy);
    }
    current = compareSelections(selected, state.metric);
    $('overview-title').textContent = selected.target.route.path;
    const observed = current.ranked.filter((hit) => hit.strength === 3).length;
    $('overview-evidence').textContent = observed
      ? observed + ' observed eager ' + (observed === 1 ? 'import' : 'imports')
      : selected.target.saved.observed.length
        ? 'No observed eager imports in recorded requests'
        : 'Browser evidence not recorded';
    renderStats(current, state);
    renderChart(current, state);
    renderSuspects(current);
    lead = investigationLead(
      selected.target.route,
      current.ranked,
      selected.target.build,
      selected.baseline?.build ?? null,
      state.metric,
      state.scope,
      activePairs(),
    );
    renderInvestigation(lead);
    renderActiveView();
  };
  const repage = () => {
    persist();
    session.setView({ page: 0 });
    session.setView({ page: renderRows(current, state) });
  };
  const showFiles = () => {
    $('file-names').textContent = files.map((file) => file.name).join(', ');
  };
  const openDetail = (index: number, side?: Side, modulePath = '') => {
    const row = current.rows[index];
    if (!row) return;
    inspector = {
      index,
      side: side && row[side] ? side : row.target ? 'target' : 'baseline',
      modulePath,
      query: '',
    };
    renderDetail(current, state, inspector, sourceRoot);
    const drawer = $('detail-dialog');
    if (!drawer.open) {
      inspectorTrigger =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      drawer.show();
    }
    drawer.querySelector<HTMLElement>('[data-close]')?.focus();
    if (modulePath)
      $('detail-modules').querySelector('details[open]')?.scrollIntoView({ block: 'nearest' });
  };

  initializeIcons();
  initializeHelp();
  $('detail-dialog').addEventListener('close', () => {
    if (inspectorTrigger?.isConnected) inspectorTrigger.focus({ preventScroll: true });
    inspectorTrigger = null;
  });
  $('detail-dialog').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      $('detail-dialog').close();
    }
  });
  $('open-import').addEventListener('click', () => $('import-dialog').showModal());
  $('help').addEventListener('click', () => $('help-dialog').showModal());
  $('files').addEventListener('change', () => {
    files = [...($('files').files ?? [])];
    showFiles();
  });
  for (const type of ['dragover', 'dragleave', 'drop'] as const) {
    $('dropzone').addEventListener(type, (event) => {
      event.preventDefault();
      $('dropzone').classList.toggle('dragging', type === 'dragover');
      if (type === 'drop') {
        files = [...(event.dataTransfer?.files ?? [])];
        showFiles();
      }
    });
  }
  $('import-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const error = $('import-error'),
      button = $('submit-import');
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Reading data…';
    try {
      const pasted = $('paste').value.trim();
      if (files.length + Number(Boolean(pasted)) > 2)
        throw new Error('Choose up to two exports for one build.');
      if (new TextEncoder().encode(pasted).byteLength > bytesLimit)
        throw new Error('Use pasted analysis smaller than 180 MiB.');
      const parts: Build[] = [];
      for (const file of files) parts.push(parse(await readFile(file)));
      if (pasted) parts.push(parse(pasted));
      const build = combine(parts, $('build-name').value.trim());
      session.add(build, files[0]?.name.replace(/\.(?:jsonl?|ndjson)(?:\.gz)?$/i, '') ?? '');
      $('search').value = '';
      files = [];
      $('import-form').reset();
      showFiles();
      $('import-dialog').close();
      refresh(true);
    } catch (failure) {
      error.textContent = errorMessage(failure);
    } finally {
      button.disabled = false;
      button.textContent = 'Import build';
    }
  });
  let editedObserved = false;
  let editedPrefetch = false;
  let editedInteraction = false;
  let selectedTrace: AttachedTrace | undefined;
  $('interaction').addEventListener('input', () => {
    editedInteraction = true;
    selectedTrace = undefined;
    $('trace-provenance').textContent = 'Requests edited manually.';
    showMatchReport(
      explainAssetMatches(current.target.route, nonEmptyLines($('interaction').value)),
      '',
      'interaction-match-preview',
    );
  });
  $('prefetch').addEventListener('input', () => {
    editedPrefetch = true;
    selectedTrace = undefined;
    $('trace-provenance').textContent = 'Requests edited manually.';
  });
  $('observed').addEventListener('input', () => {
    editedObserved = true;
    selectedTrace = undefined;
    $('trace-provenance').textContent = 'Requests edited manually.';
    try {
      showMatchReport(
        explainAssetMatches(current.target.route, observedAssets($('observed').value)),
      );
    } catch (error) {
      showMatchReport(null, errorMessage(error));
    }
  });
  $('evidence').addEventListener('click', () => {
    const { build, route, saved } = current.target;
    $('evidence-route').textContent = build.name + ' · ' + route.path;
    $('patterns').value = saved.patterns;
    $('observed').value = saved.observed.join('\n');
    $('prefetch').value = (saved.prefetch ?? []).join('\n');
    $('interaction').value = (saved.interaction ?? []).join('\n');
    editedObserved = false;
    editedPrefetch = false;
    editedInteraction = false;
    selectedTrace = undefined;
    const trace = attachedTraces.find(
      (item) => item.captureId === build.capture?.id && item.route === route.path,
    );
    $('use-attached-trace').hidden = !trace;
    const provenance = trace ?? saved.trace;
    $('trace-provenance').textContent = provenance
      ? 'Trace window: ' +
        provenance.observationMs +
        ' ms · ' +
        provenance.policy +
        (provenance.blockedExternalRequests
          ? ' · ' +
            provenance.blockedExternalRequests +
            ' external requests blocked; results may be unrepresentative.'
          : '') +
        (provenance.interaction
          ? ' · click window ' + provenance.interaction.observationMs + ' ms'
          : '')
      : '';
    showMatchReport(saved.matchReport ?? null);
    showMatchReport(saved.interactionReport ?? null, '', 'interaction-match-preview');
    $('absent').value = saved.absent.join('\n');
    $('evidence-error').textContent = '';
    $('evidence-dialog').showModal();
  });
  $('use-attached-trace').addEventListener('click', () => {
    const { build, route } = current.target;
    selectedTrace = attachedTraces.find(
      (item) => item.captureId === build.capture?.id && item.route === route.path,
    );
    if (!selectedTrace) return;
    $('observed').value = selectedTrace.assets.join('\n');
    $('prefetch').value = (selectedTrace.prefetchAssets ?? []).join('\n');
    $('interaction').value = (selectedTrace.interactionAssets ?? []).join('\n');
    editedObserved = true;
    editedPrefetch = true;
    editedInteraction = true;
    showMatchReport(explainAssetMatches(route, selectedTrace.assets));
    showMatchReport(
      explainAssetMatches(route, selectedTrace.interactionAssets ?? []),
      '',
      'interaction-match-preview',
    );
  });
  $('evidence-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const selection = current.target;
    try {
      const report =
        editedObserved || !selection.saved.matchReport
          ? explainAssetMatches(selection.route, observedAssets($('observed').value))
          : selection.saved.matchReport;
      const network = networkAssets($('observed').value);
      const prefetch = explainAssetMatches(selection.route, [
        ...network.prefetch,
        ...nonEmptyLines($('prefetch').value),
      ]).matches.flatMap((match) => (match.asset ? [match.asset] : []));
      const interactionReport = explainAssetMatches(selection.route, [
        ...network.interaction,
        ...nonEmptyLines($('interaction').value),
      ]);
      const interaction = interactionReport.matches.flatMap((match) =>
        match.asset ? [match.asset] : [],
      );
      session.saveEvidence(selection, {
        interaction: unique(interaction),
        interactionReport,
        prefetch: unique(prefetch),
        patterns: $('patterns').value.trim(),
        observed: unique(report.matches.flatMap((match) => (match.asset ? [match.asset] : []))),
        matchReport: report,
        absent: nonEmptyLines($('absent').value),
        overrides: selection.saved.overrides,
        ...(selectedTrace
          ? { trace: selectedTrace }
          : !editedObserved && !editedPrefetch && !editedInteraction && selection.saved.trace
            ? { trace: selection.saved.trace }
            : {}),
      });
      $('evidence-dialog').close();
      refresh();
    } catch (failure) {
      $('evidence-error').textContent = errorMessage(failure);
    }
  });
  $('export-evidence').addEventListener('click', () => {
    const { build, route, saved } = current.target;
    if (!saved.matchReport) return;
    const data = {
      schemaVersion: 1,
      captureId: build.capture?.id ?? null,
      route: route.path,
      matchedAssets: saved.observed,
      prefetchAssets: saved.prefetch ?? [],
      interactionAssets: saved.interaction ?? [],
      interactionCounts: {
        matched: saved.interactionReport?.matched ?? 0,
        unmatched: saved.interactionReport?.unmatched ?? 0,
        ambiguous: saved.interactionReport?.ambiguous ?? 0,
      },
      counts: {
        matched: saved.matchReport.matched,
        unmatched: saved.matchReport.unmatched,
        ambiguous: saved.matchReport.ambiguous,
      },
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'route-evidence.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  for (const side of SIDES) {
    let request = 0;
    $(`${side}-build`).addEventListener('change', async () => {
      const id = $(`${side}-build`).value;
      const sequence = ++request;
      try {
        if (!session.builds.some((build) => build.id === id)) {
          $('load-status').textContent = 'Loading selected build…';
          const response = await fetch('/api/builds/' + encodeURIComponent(id), {
            cache: 'no-store',
          });
          if (!response.ok) throw new Error('Unable to load the selected build.');
          session.registerSnapshot(id, normalize(await response.json()));
        }
        if (sequence !== request) return;
        session.selectBuild(side, id);
        $('load-status').textContent = 'Build loaded.';
        refresh(true);
      } catch (error) {
        if (sequence !== request) return;
        $('load-status').textContent = errorMessage(error);
        $(`${side}-build`).value = state[side];
      }
    });
    $(`${side}-route`).addEventListener('change', () => {
      session.selectRoute(side, $(`${side}-route`).value);
      if (side === 'target' && state.mode === 'compare') {
        const path = referenceRoute(state.targetRoute, activePairs());
        const baseline = session.select().baseline;
        if (baseline?.build.routes.some((route) => route.path === path))
          session.selectRoute('baseline', path);
      }
      refresh(true);
    });
  }
  $('inspect-mode').addEventListener('click', () => {
    session.setMode('inspect');
    refresh(true);
  });
  $('compare-mode').addEventListener('click', () => {
    session.setMode('compare');
    const path = referenceRoute(state.targetRoute, activePairs());
    if (session.select().baseline?.build.routes.some((route) => route.path === path))
      session.selectRoute('baseline', path);
    dataView = 'routes';
    refresh(true);
  });
  $('swap').addEventListener('click', () => {
    session.swap();
    refresh(true);
  });
  $('metric').addEventListener('change', () => {
    const value = choice(METRICS, $('metric').value);
    if (value) {
      session.setView({ metric: value });
      persist();
      refresh(true);
    }
  });
  $('scope').addEventListener('change', () => {
    const value = choice(SCOPES, $('scope').value);
    if (value) {
      session.setView({ scope: value });
      persist();
      renderStats(current, state);
      renderChart(current, state);
      attributionPage = 0;
      renderActiveView();
    }
  });
  $('search').addEventListener('input', () => {
    session.setView({ search: $('search').value });
    repage();
  });
  $('sort').addEventListener('change', () => {
    const value = choice(SORTS, $('sort').value);
    if (value) {
      session.setView({ sort: value });
      repage();
    }
  });
  $('routes-search').addEventListener('input', () => {
    persist();
    renderRoutes(current, state, $('routes-search').value, attachedTraces, activePairs());
  });
  $('attribution-search').addEventListener('input', () => {
    persist();
    attributionPage = 0;
    renderActiveView();
  });
  $('attribution-category').addEventListener('change', () => {
    persist();
    attributionPage = 0;
    renderActiveView();
  });
  $('show-suspects').addEventListener('click', () => {
    dataView = 'chunks';
    renderActiveView();
    session.setView({ filter: 'suspect', search: '' });
    $('search').value = '';
    repage();
    $('explorer').scrollIntoView({ block: 'start' });
    document.querySelector<HTMLElement>('[data-filter="suspect"]')?.focus({ preventScroll: true });
  });
  $('contributor-details').addEventListener('toggle', () => {
    if (($('contributor-details') as HTMLDetailsElement).open)
      renderContributors(current, state, activePairs());
  });
  $('contributor-kind').addEventListener('change', () =>
    renderContributors(current, state, activePairs()),
  );
  const location = decodeLocation(window.location.search);
  if (location) {
    const target = session.builds.find(
      (build) => build.capture?.id === location.target || build.id === location.target,
    );
    const linkedReference = session.builds.find(
      (build) => build.capture?.id === location.reference || build.id === location.reference,
    );
    if (location.reference && !linkedReference) {
      $('load-status').textContent =
        'This local link refers to a reference capture that is unavailable.';
    } else if (target?.routes.some((route) => route.path === location.route)) {
      session.selectBuild('target', target.id);
      session.selectRoute('target', location.route);
      if (
        linkedReference &&
        location.referenceRoute &&
        linkedReference.routes.some((route) => route.path === location.referenceRoute)
      ) {
        session.selectBuild('baseline', linkedReference.id);
        session.setMode('compare');
        session.selectRoute('baseline', location.referenceRoute);
      }
      session.setView({ metric: location.metric, scope: location.scope });
      dataView = location.view;
    } else
      $('load-status').textContent =
        'This local link refers to a capture or route that is not loaded.';
  }
  $('copy-location').addEventListener('click', () => {
    const selected = session.select();
    const view = INVESTIGATION_VIEWS.find((item) => item === dataView) ?? 'routes';
    const query = encodeLocation({
      target: selected.target.build.capture?.id ?? selected.target.build.id,
      route: selected.target.route.path,
      metric: state.metric,
      scope: state.scope,
      view,
      ...(selected.baseline
        ? {
            reference: selected.baseline.build.capture?.id ?? selected.baseline.build.id,
            referenceRoute: selected.baseline.route.path,
          }
        : {}),
      ...(inspector?.modulePath ? { module: inspector.modulePath } : {}),
    });
    const url = window.location.origin + window.location.pathname + query;
    if (!navigator.clipboard) {
      window.prompt('Copy local link', url);
      return;
    }
    void navigator.clipboard.writeText(url).then(
      () => {
        $('load-status').textContent = 'Local link copied. It requires the same loaded captures.';
      },
      () => window.prompt('Copy local link', url),
    );
  });
  let indexedBuild: Build | null = null;
  let indexedScope: 'all' | 'initial' = 'all';
  let index: SearchEntry[] = [];
  initializePalette(
    () => {
      if (indexedBuild !== current.target.build || indexedScope !== state.scope) {
        indexedBuild = current.target.build;
        indexedScope = state.scope;
        index = searchIndex(indexedBuild, indexedScope);
      }
      return index;
    },
    (entry) => {
      session.selectRoute('target', entry.route);
      if (entry.kind === 'package' || entry.kind === 'module') {
        dataView = entry.kind === 'package' ? 'packages' : 'modules';
        $('attribution-search').value = entry.label;
        $('attribution-category').value = 'all';
      } else dataView = entry.kind === 'route' ? 'routes' : 'chunks';
      refresh(true);
      if (entry.kind === 'chunk') {
        const row = current.rows.find((item) => item.target?.file === entry.chunk);
        if (row) openDetail(row.index, 'target');
      } else
        $(dataView === 'routes' ? 'routes-view' : 'attribution-title').scrollIntoView({
          block: 'start',
        });
    },
  );
  $('next-action').addEventListener('click', () => {
    if (lead.kind === 'regression') {
      session.selectRoute('target', lead.route);
      dataView = 'routes';
      refresh(true);
      $('routes-view').scrollIntoView({ block: 'start' });
    } else if (lead.kind === 'eager' && lead.module) {
      const row = current.rows.find((item) => item.target?.file === lead.chunk);
      if (row) {
        openDetail(row.index, 'target', lead.module);
        const chain = $('detail-modules').querySelector<HTMLDetailsElement>(
          '.detail-module[open] .import-chain',
        );
        if (chain) chain.open = true;
      }
    } else if (lead.kind === 'unverified') {
      $('evidence').click();
    } else {
      dataView = 'packages';
      renderActiveView();
      $('attribution-title').scrollIntoView({ block: 'start' });
    }
  });
  $('copy-investigation').addEventListener('click', () => {
    const brief = investigationBrief(lead);
    const status = $('investigation-status');
    if (!navigator.clipboard) {
      window.prompt('Copy investigation brief', brief);
      return;
    }
    void navigator.clipboard.writeText(brief).then(
      () => {
        status.textContent = 'Brief copied';
      },
      () => {
        window.prompt('Copy investigation brief', brief);
      },
    );
  });
  document.addEventListener('click', (event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('button, [data-row]')
        : null;
    if (!button) return;
    if (button.dataset.copySource) {
      const path = button.dataset.copySource;
      void navigator.clipboard?.writeText(path).then(
        () => {
          button.textContent = 'Copied';
        },
        () => {
          window.prompt('Copy source path', path);
        },
      );
      if (!navigator.clipboard) window.prompt('Copy source path', path);
    }
    if (button.hasAttribute('data-close')) button.closest('dialog')?.close();
    const view = choice(
      [
        'landscape',
        'trend',
        'heatmap',
        'waterfall',
        'boundaries',
        'versions',
        'opportunities',
        'treemap',
        'routes',
        'packages',
        'modules',
        'chunks',
      ] as const,
      button.dataset.dataView,
    );
    if (view) {
      dataView = view;
      attributionPage = 0;
      renderActiveView();
    }
    if (button.dataset.attributionPage === '1' || button.dataset.attributionPage === '-1') {
      attributionPage += Number(button.dataset.attributionPage);
      renderActiveView();
    }
    if (button.dataset.boundary !== undefined) {
      const boundary = current.target.route.boundaries?.[Number(button.dataset.boundary)];
      const chunk = boundary ? locateModule(current.target.route, boundary.path) : undefined;
      const row = chunk ? current.rows.find((candidate) => candidate.target === chunk) : undefined;
      if (row && boundary) openDetail(row.index, 'target', boundary.path);
    }
    if (button.dataset.versionPackage !== undefined && button.dataset.versionIndex !== undefined) {
      const conflict = dependencyVersions(current.target.build, state.scope)[
        Number(button.dataset.versionPackage)
      ];
      const version = conflict?.versions[Number(button.dataset.versionIndex)];
      const route = version?.routes[0];
      if (conflict && version && route) {
        session.selectRoute('target', route);
        dataView = 'packages';
        $('attribution-search').value = conflict.name;
        $('attribution-category').value = 'all';
        refresh(true);
      }
    }
    if (button.dataset.contributor !== undefined && current.baseline) {
      const kind = button.dataset.contributorKind === 'module' ? 'module' : 'package';
      const item = contributorRegressions(
        current.baseline.build,
        current.target.build,
        kind,
        state.scope,
        activePairs(),
      )[Number(button.dataset.contributor)];
      if (item) {
        session.selectRoute('target', item.route);
        dataView = kind === 'module' ? 'modules' : 'packages';
        $('attribution-search').value = item.name;
        $('attribution-category').value = 'all';
        refresh(true);
      }
    }
    if (button.dataset.opportunity !== undefined) {
      const item = opportunities(
        current.target.build,
        state.scope,
        session.evidenceFor(current.target.build.id),
      ).slice(0, 100)[Number(button.dataset.opportunity)];
      const route = item?.routes[0];
      if (item && route) {
        session.selectRoute('target', route);
        dataView = 'modules';
        $('attribution-search').value = item.modulePath ?? item.name;
        $('attribution-category').value = 'all';
        refresh(true);
      }
    }
    if (button.id === 'treemap-back') {
      treePackage = null;
      renderActiveView();
      const source = treeReturnFocus;
      if (source) {
        const container = source.legend ? '#treemap-legend' : '#treemap';
        document
          .querySelector<HTMLElement>(container + ' [data-tree-index="' + source.index + '"]')
          ?.focus();
      }
      treeReturnFocus = null;
    }
    if (button.dataset.treeIndex !== undefined) {
      const group = treemapGroups(current, state, treePackage)[Number(button.dataset.treeIndex)];
      if (!group) return;
      if (!treePackage) {
        treeReturnFocus = {
          index: button.dataset.treeIndex,
          legend: button.classList.contains('tree-key'),
        };
        treePackage = group.package.key;
        renderActiveView();
        $('treemap-back').focus();
      } else {
        const occurrence = group.occurrences.toSorted(
          (a, b) => (b.bytes ?? -1) - (a.bytes ?? -1),
        )[0];
        const row = current.rows.find((candidate) => candidate.target === occurrence?.chunk);
        if (row && occurrence) openDetail(row.index, 'target', occurrence.module.path);
      }
    }
    if (button.dataset.route !== undefined) {
      const path = button.dataset.route;
      if (button.dataset.routeSide === 'baseline' && current.baseline) {
        session.selectRoute('baseline', path);
        session.swap();
        session.setMode('inspect');
      }
      session.selectRoute('target', path);
      const baselinePath = referenceRoute(path, activePairs());
      if (current.baseline?.build.routes.some((route) => route.path === baselinePath))
        session.selectRoute('baseline', baselinePath);
      else if (current.baseline) session.setMode('inspect');
      dataView = 'modules';
      refresh(true);
    }
    const filter = choice(FILTERS, button.dataset.filter);
    if (filter) {
      session.setView({ filter });
      repage();
    }
    if (button.dataset.row !== undefined)
      openDetail(
        Number(button.dataset.row),
        choice(SIDES, button.dataset.side),
        button.dataset.module,
      );
    if (button.dataset.chainPath) {
      const chainSide = choice(SIDES, button.dataset.chainSide);
      const selection = chainSide ? current[chainSide] : null;
      const chunk = selection ? locateModule(selection.route, button.dataset.chainPath) : undefined;
      const row = chunk
        ? current.rows.find((candidate) => candidate[chainSide ?? 'target'] === chunk)
        : undefined;
      if (row && chainSide) openDetail(row.index, chainSide, button.dataset.chainPath);
    }
    const side = choice(SIDES, button.dataset.detailSide);
    if (side && inspector && current.rows[inspector.index]?.[side]) {
      inspector.side = side;
      renderDetail(current, state, inspector, sourceRoot);
      document.querySelector<HTMLElement>('[data-detail-side="' + side + '"]')?.focus();
    }
    if (button.dataset.page === '1' || button.dataset.page === '-1') {
      session.setView({ page: state.page + Number(button.dataset.page) });
      session.setView({ page: renderRows(current, state) });
    }
  });
  $('detail').addEventListener(
    'toggle',
    (event) => {
      const details = event.target;
      if (
        !(details instanceof HTMLDetailsElement) ||
        !details.open ||
        !details.dataset.chainSource ||
        details.dataset.loaded === 'true'
      )
        return;
      const side = choice(SIDES, details.dataset.chainSide);
      const selection = side ? current[side] : null;
      if (!side || !selection) return;
      details.insertAdjacentHTML(
        'beforeend',
        importChainContents(selection.route, details.dataset.chainSource, side),
      );
      details.dataset.loaded = 'true';
    },
    true,
  );
  $('detail').addEventListener('input', (event) => {
    if (
      !inspector ||
      !(event.target instanceof HTMLInputElement) ||
      event.target.id !== 'detail-search'
    )
      return;
    inspector.query = event.target.value;
    renderModules(current, inspector, sourceRoot);
  });
  $('detail').addEventListener('change', (event) => {
    if (!inspector || !(event.target instanceof HTMLSelectElement)) return;
    const path = event.target.dataset.renderPath;
    if (!path) return;
    const rendered =
      event.target.value === 'absent' ? false : event.target.value === 'rendered' ? true : null;
    const selection = current[inspector.side];
    if (!selection) return;
    session.recordRenderStatus(selection, path, rendered);
    inspector.modulePath = path;
    refresh();
    renderModules(current, inspector, sourceRoot);
    [...$('detail-modules').querySelectorAll<HTMLSelectElement>('[data-render-path]')]
      .find((select) => select.dataset.renderPath === path)
      ?.focus({ preventScroll: true });
  });
  refresh();
  if (location?.module) {
    const selection = session.select();
    const chunk = locateModule(selection.target.route, location.module);
    const row = compareSelections(selection, state.metric).rows.find(
      (item) => item.target === chunk,
    );
    if (row) openDetail(row.index, 'target', location.module);
  }
}

try {
  const response = await fetch('/api/build-index', { cache: 'no-store' });
  if (!response.ok) throw new Error('Unable to load analyzer snapshot index.');
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.length) throw new Error('Unexpected snapshot index.');
  const index = data as BuildIndexEntry[];
  const preferences = await fetch('/api/preferences', { cache: 'no-store' });
  const settings = preferences.ok ? record(await preferences.json()) : {};
  const traces: AttachedTrace[] = [];
  if (Array.isArray(settings.attachedTraces))
    for (const trace of settings.attachedTraces) traces.push(decodeAttachedTrace(trace));
  const linked = decodeLocation(window.location.search);
  const ids =
    (linked ? linkedBuildIds(index, linked.target, linked.reference) : null) ??
    initialBuildIds(index, typeof settings.reference === 'string' ? settings.reference : null);
  const builds = await Promise.all(
    ids.map(async (id) => {
      const buildResponse = await fetch('/api/builds/' + encodeURIComponent(id), {
        cache: 'no-store',
      });
      if (!buildResponse.ok) throw new Error('Unable to load analyzer snapshot.');
      return normalize(await buildResponse.json());
    }),
  );
  mount(
    builds,
    typeof settings.reference === 'string' ? settings.reference : null,
    typeof settings.sourceRoot === 'string' ? settings.sourceRoot : null,
    typeof settings.defaultRoute === 'string' ? settings.defaultRoute : null,
    traces,
    settings.compareReference === true,
    index,
    ids,
    settings.trendsAvailable === true,
    settings.routePairs === undefined ? [] : decodeRoutePairs(settings.routePairs),
  );
} catch (error) {
  $('context').textContent = 'Unable to start the explorer: ' + errorMessage(error);
  $('context').setAttribute('role', 'alert');
}
