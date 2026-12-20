import type {
  Build,
  Chunk,
  Comparison,
  Metric,
  Route,
  RouteTotal,
  Scope,
  Suspect,
} from './types.js';
type Side = 'baseline' | 'target';
const sides = ['baseline', 'target'] as const;
type BuildEntry = Build & { id: string };
type RenderStatus = boolean | null;
interface RouteEvidence {
  patterns: string;
  observed: string[];
  absent: string[];
  overrides: Record<string, RenderStatus>;
}
interface Selection {
  build: BuildEntry;
  saved: RouteEvidence;
  route: Route;
}
interface Row extends Comparison {
  index: number;
  left: number | null;
  right: number | null;
  delta: number | null;
  hits: Suspect[];
  baselineHits: Suspect[];
}
interface Ranked extends Suspect {
  row: Row;
}
type Selected = Record<Side, Selection>;
interface Current extends Selected {
  rows: Row[];
  ranked: Ranked[];
}
interface Inspector {
  index: number;
  side: Side;
  modulePath: string;
  query: string;
}
type Sort = 'size' | 'delta' | 'name';
interface State {
  baseline: string;
  target: string;
  baselineRoute: string;
  targetRoute: string;
  metric: Metric;
  scope: Scope;
  filter: string;
  search: string;
  sort: Sort;
  page: number;
}
type SelectId = `${Side}-build` | `${Side}-route` | 'metric' | 'scope' | 'sort';
type InputId = 'search' | 'files' | 'build-name' | 'patterns';
type TextareaId = 'paste' | 'observed' | 'absent';
type DialogId = 'import-dialog' | 'help-dialog' | 'detail-dialog' | 'evidence-dialog';
type FormId = 'import-form' | 'evidence-form';
type ButtonId = 'submit-import' | 'open-import' | 'show-suspects' | 'evidence' | 'help' | 'swap';
type ElementFor<T> = T extends SelectId
  ? HTMLSelectElement
  : T extends InputId
    ? HTMLInputElement
    : T extends TextareaId
      ? HTMLTextAreaElement
      : T extends DialogId
        ? HTMLDialogElement
        : T extends FormId
          ? HTMLFormElement
          : T extends ButtonId
            ? HTMLButtonElement
            : HTMLElement;
import {
  parse,
  combine,
  compare,
  routeTotals,
  phaseOf,
  firstLoad,
  findSuspects,
  phaseLabels,
  metricLabels,
  assetKey,
  moduleLabel,
} from './model.js';

function $<T extends string>(id: T): ElementFor<T> {
  const element = document.getElementById(id);
  if (!element) throw new Error('Missing dashboard element: ' + id);
  return element as ElementFor<T>;
}
const iconPaths = {
  layers: 'm12 2 10 5-10 5L2 7l10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  swap: 'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
  warning: 'M12 3 2 20h20L12 3Zm0 6v4m0 3v.1',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 12 4.5 4.5',
  clipboard: 'M9 4H5v17h14V4h-4M9 2h6v5H9zM8 12h8m-8 4h6',
  gauge: 'M4 17a9 9 0 1 1 16 0M12 13l4-4M4 19h16',
  cube: 'm12 3 9 5v9l-9 5-9-5V8l9-5ZM3 8l9 5 9-5m-9 5v9',
};
const icon = (name: keyof typeof iconPaths) =>
  '<span data-icon="' +
  name +
  '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  iconPaths[name] +
  '"/></svg></span>';
for (const placeholder of document.querySelectorAll<HTMLElement>('[data-icon]'))
  placeholder.innerHTML = icon(placeholder.dataset.icon as keyof typeof iconPaths).replace(
    /^<span[^>]*>|<\/span>$/g,
    '',
  );
const escape = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      (
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<
          string,
          string
        >
      )[c],
  );
const fmt = (value: number | null | undefined) => {
  if (value == null) return '—';
  if (value >= 1024 * 1024) return (value / (1024 * 1024)).toFixed(2) + ' MiB';
  if (value >= 1024) return (value / 1024).toFixed(1) + ' KiB';
  return value.toLocaleString('en-US') + ' B';
};
const signed = (n: number | null) =>
  n == null ? '—' : (n < 0 ? '−' : n > 0 ? '+' : '') + fmt(Math.abs(n));
const signClass = (n: number | null) =>
  n === null ? '' : n > 0 ? 'increase' : n < 0 ? 'decrease' : '';
const filename = (file: string) => file.split('/').pop() ?? file;
const unique = <T>(items: T[]) => [...new Set(items)];
const evidence = new Map<string, RouteEvidence>();
const response = await fetch('/api/builds', { cache: 'no-store' });
if (!response.ok) throw new Error('Unable to load analyzer snapshots.');
const localBuilds = (await response.json()) as Build[];
const builds: BuildEntry[] = localBuilds.map((item, i) => ({ ...item, id: 'snapshot-' + i }));
if (!builds.length) throw new Error('No snapshots were loaded.');
const state: State = {
  baseline: builds[0].id,
  target: builds.at(-1)!.id,
  baselineRoute: '/',
  targetRoute: '/',
  metric: 'raw',
  scope: 'all',
  filter: 'all',
  search: '',
  sort: 'size',
  page: 0,
};
let droppedFiles: File[] = [];
let current: Current;
let inspector: Inspector;
const pageSize = 35;
const renderLabel = (value: RenderStatus) =>
  value === false ? 'Absent from render' : value === true ? 'Rendered' : 'Render unknown';
const strengthLabel = ({ strength, rendered, phase }: Suspect) =>
  strength === 3
    ? 'Observed eager'
    : phase === 'render'
      ? 'Render-dependent · verify request'
      : rendered === false
        ? 'Absent · review evidence'
        : 'Render unknown';
const blankEvidence: RouteEvidence = { patterns: '', observed: [], absent: [], overrides: {} };

function getEvidence(build: string, path: string): RouteEvidence {
  return evidence.get(JSON.stringify([build, path])) ?? blankEvidence;
}

function withEvidence(route: Route, saved: RouteEvidence): Route {
  if (saved === blankEvidence) return route;
  const seen = new Set(saved.observed);
  const absent = new Set(saved.absent);
  return {
    ...route,
    chunks: route.chunks.map((chunk) => ({
      ...chunk,
      observed: chunk.observed || seen.has(assetKey(chunk.file)),
      modules: chunk.modules.map((module) => ({
        ...module,
        rendered: Object.hasOwn(saved.overrides, module.path)
          ? saved.overrides[module.path]
          : [module.path, module.component, moduleLabel(module.path)].some(
                (value) => value && absent.has(value),
              )
            ? false
            : module.rendered,
      })),
    })),
  };
}

function options(element: HTMLSelectElement, items: [string, string][], selected: string) {
  element.innerHTML = items
    .map(([value, label]) => '<option value="' + escape(value) + '">' + escape(label) + '</option>')
    .join('');
  element.value = selected;
}

function controls() {
  const selected = {} as Selected;
  const names: [string, string][] = builds.map((b) => [
    b.id,
    b.name + (b.nextVersion ? ' · Next ' + b.nextVersion : ''),
  ]);
  for (const side of sides) {
    options($(`${side}-build` as const), names, state[side]);
    const build = builds.find((b) => b.id === state[side])!;
    const routeKey = `${side}Route` as const;
    if (!build.routes.some((r) => r.path === state[routeKey]))
      state[routeKey] = build.routes[0].path;
    options(
      $(`${side}-route` as const),
      build.routes.map((r) => [r.path, r.path]),
      state[routeKey],
    );
    const saved = getEvidence(build.id, state[routeKey]);
    selected[side] = {
      build,
      saved,
      route: withEvidence(
        build.routes.find((r) => r.path === state[routeKey])!,
        saved,
      ),
    };
  }
  const available = (Object.keys(metricLabels) as Metric[]).filter((metric) =>
    Object.values(selected).some(
      ({ route }) =>
        (metric === 'raw' && route.total !== null) ||
        route.chunks.some((chunk) => chunk.sizes[metric] !== null),
    ),
  );
  if (!available.includes(state.metric)) state.metric = available[0] ?? 'raw';
  options(
    $('metric'),
    (available.length ? available : ['raw' as const]).map((m) => [m, metricLabels[m]]),
    state.metric,
  );
  $('context').innerHTML =
    '<span class="context-tag">LOCAL SNAPSHOTS</span><span>' +
    escape(unique(Object.values(selected).map((s) => s.build.format)).join(' / ')) +
    ' · ' +
    (selected.target.saved.observed.length
      ? selected.target.saved.observed.length + ' recorded initial requests matched'
      : 'Browser request evidence can be added per route') +
    '</span>';
  return selected;
}

function update(reset = false) {
  if (reset) state.page = 0;
  const { baseline, target } = controls();
  const { metric } = state;
  const rows = compare(baseline.route, target.route).map((row, index) => {
    const right = row.target?.sizes[metric] ?? null;
    const left = row.baseline?.sizes[metric] ?? null;
    const delta = left !== null && right !== null ? right - left : null;
    return {
      ...row,
      index,
      left,
      right,
      delta,
      hits: row.target ? findSuspects(row.target, {}, target.saved.patterns) : [],
      baselineHits: row.baseline ? findSuspects(row.baseline, {}, baseline.saved.patterns) : [],
    };
  });
  const suspects = rows
    .flatMap((row) => row.hits.map((hit) => ({ ...hit, row })))
    .sort(
      (a, b) =>
        b.strength - a.strength ||
        (b.module.size ?? b.row.right ?? -1) - (a.module.size ?? a.row.right ?? -1),
    );
  const ranked = [
    ...new Map(
      suspects
        .slice()
        .reverse()
        .map((hit) => [hit.module.path, hit]),
    ).values(),
  ].reverse();
  current = { baseline, target, rows, ranked };
  renderStats();
  renderChart();
  renderSuspects();
  renderRows();
}

function renderStats() {
  const { baseline, target, rows, ranked } = current;
  const { metric } = state;
  const a = routeTotals(baseline.route, metric, state.scope);
  const b = routeTotals(target.route, metric, state.scope);
  const compatible = a.basis === b.basis;
  const delta =
    a.size !== null && b.size !== null && a.exact && b.exact && compatible ? b.size - a.size : null;
  const foot = (total: RouteTotal) =>
    total.size === null
      ? 'Size unavailable for this metric'
      : !total.exact
        ? 'Partial · ' + total.label
        : total.label;
  const matched = rows.filter((row) => row.target && row.baseline).length;
  const removed = rows.filter((row) => !row.target).length;
  const added = rows.filter((row) => !row.baseline).length;
  const stat = (
    title: string,
    symbol: keyof typeof iconPaths,
    value: string | number,
    hint: string,
    cls = '',
    color = '',
  ) =>
    '<article class="stat ' +
    cls +
    '"><span class="stat-title">' +
    icon(symbol) +
    escape(title) +
    '</span><strong class="stat-value ' +
    color +
    '">' +
    escape(value) +
    '</strong><small>' +
    escape(hint) +
    '</small></article>';
  const sizeLabel = state.scope === 'all' ? 'client JS' : 'initial candidates';
  $('stats').innerHTML =
    stat('Baseline ' + sizeLabel, 'layers', fmt(a.size), foot(a)) +
    stat('Target ' + sizeLabel, 'gauge', fmt(b.size), foot(b)) +
    stat(
      'Change in ' + sizeLabel,
      'swap',
      signed(delta),
      delta === null
        ? 'Comparable totals unavailable'
        : (a.size && delta
            ? ((Math.abs(delta) / a.size) * 100).toFixed(1) +
              '% ' +
              (delta >= 0 ? 'increase' : 'decrease') +
              ' · '
            : '') +
            matched +
            ' matched · +' +
            added +
            ' / −' +
            removed,
      '',
      signClass(delta),
    ) +
    stat(
      'Suspect modules',
      'warning',
      ranked.length,
      ranked.length
        ? ranked.filter((x) => x.strength === 3).length +
            ' observed eager · ' +
            rows.filter((row) => row.hits.length).length +
            ' flagged chunks'
        : 'No matches in this target route',
      'risk',
    );
}

function renderChart() {
  const { baseline, target, rows } = current;
  const { scope, metric } = state;
  const totals = [
    routeTotals(baseline.route, metric, scope),
    routeTotals(target.route, metric, scope),
  ];
  const max = Math.max(1, ...totals.map((t) => t.size ?? 0));
  $('chart-caption').textContent =
    metricLabels[metric] +
    (scope === 'initial'
      ? ' · observed, first-load list, or bootstrap'
      : ' · all listed client JavaScript');
  const chartRows = sides.map((side, i) => {
    const total = totals[i];
    const inScope = (chunk: Chunk) =>
      scope === 'all' ||
      (total.basis === 'diagnostics' ? chunk.phase === 'initial' : firstLoad(chunk));
    const segments = rows
      .filter((row) => row[side] && inScope(row[side]) && (row[side]!.sizes[metric] ?? 0) > 0)
      .sort((a, b) => (b[side]!.sizes[metric] ?? 0) - (a[side]!.sizes[metric] ?? 0));
    const shown = segments.slice(0, 16);
    const remaining = Math.max(
      0,
      (total.size ?? 0) - shown.reduce((n, row) => n + (row[side]!.sizes[metric] ?? 0), 0),
    );
    const pieces = shown.map((row) => {
      const chunk = row[side]!;
      const tone = (side === 'baseline' ? row.baselineHits : row.hits).length
        ? 'suspect'
        : side === 'baseline'
          ? 'baseline'
          : 'normal';
      const label = filename(chunk.file) + ' · ' + fmt(chunk.sizes[metric]);
      return (
        '<button class="bar-piece tone-' +
        tone +
        '" style="width:' +
        ((chunk.sizes[metric] ?? 0) / max) * 100 +
        '%" data-row="' +
        row.index +
        '" data-side="' +
        side +
        '" title="' +
        escape(label) +
        '" aria-label="' +
        escape(label) +
        '"></button>'
      );
    });
    if (remaining)
      pieces.push(
        '<span class="bar-piece tone-other" style="width:' +
          (remaining / max) * 100 +
          '%" title="Remaining or unattributed size"></span>',
      );
    return (
      '<div class="bar-row"><strong>' +
      (i ? 'Target' : 'Baseline') +
      '</strong><div class="bar-track">' +
      pieces.join('') +
      '</div><output title="' +
      escape(total.label) +
      '">' +
      (total.size !== null && !total.exact ? '≥ ' : '') +
      fmt(total.size) +
      '</output></div>'
    );
  });
  $('chart').innerHTML =
    '<div class="chart">' +
    chartRows.join('') +
    '<div class="legend"><span><i class="tone-baseline"></i> Baseline chunks</span><span><i class="tone-normal"></i> Target chunks</span><span><i class="tone-suspect"></i> Flagged chunks</span><span><i class="tone-other"></i> Remaining size</span></div></div>';
}

function renderSuspects() {
  const { ranked } = current;
  $('suspect-caption').textContent = 'Target route · ranked by evidence, then module size';
  $('show-suspects').hidden = !ranked.length;
  $('suspect-list').innerHTML = ranked.length
    ? ranked
        .slice(0, 3)
        .map((hit, i) => {
          const label = hit.module.component || moduleLabel(hit.module.path);
          return (
            '<button class="suspect-row" data-row="' +
            hit.row.index +
            '" data-module="' +
            escape(hit.module.path) +
            '"><span class="rank">' +
            (i + 1) +
            '</span><span><strong class="suspect-title">' +
            escape(label) +
            '</strong><small class="suspect-sub">' +
            strengthLabel(hit) +
            ' · ' +
            escape(filename(hit.row.target!.file)) +
            '</small></span><span class="suspect-size" title="Containing chunk size">' +
            fmt(hit.row.right) +
            '</span></button>'
          );
        })
        .join('')
    : '<p class="empty">No initial or render-dependent chunk matched the lazy-import evidence. Add a route path pattern or import a graph with module data.</p>';
}

function renderRows() {
  const query = state.search.trim().toLowerCase();
  const rows = current.rows.filter((row) => {
    if (state.filter === 'suspect' && !row.hits.length) return false;
    if (state.filter === 'initial' && !(row.target && firstLoad(row.target))) return false;
    if (state.filter === 'deferred' && !(row.target && !firstLoad(row.target))) return false;
    if (!query) return true;
    return [row.target, row.baseline].some(
      (chunk) =>
        chunk &&
        [
          chunk.file,
          ...chunk.modules.flatMap((m) => [
            m.path,
            m.component,
            ...m.imports.map((edge) => edge.path),
          ]),
        ].some((value) => value.toLowerCase().includes(query)),
    );
  });
  const rowName = (row: Row) => filename((row.target ?? row.baseline)!.file);
  const sort: Record<Sort, (a: Row, b: Row) => number> = {
    name: (a, b) => rowName(a).localeCompare(rowName(b)),
    size: (a, b) =>
      (b.right ?? b.left ?? -1) - (a.right ?? a.left ?? -1) || rowName(a).localeCompare(rowName(b)),
    delta: (a, b) =>
      (b.delta ?? -Infinity) - (a.delta ?? -Infinity) || rowName(a).localeCompare(rowName(b)),
  };
  rows.sort(sort[state.sort]);
  const pages = Math.ceil(rows.length / pageSize);
  state.page = Math.max(0, Math.min(state.page, pages - 1));
  $('row-count').textContent = rows.length + ' of ' + current.rows.length + ' chunks';
  for (const button of document.querySelectorAll<HTMLElement>('[data-filter]')) {
    const active = button.dataset.filter === state.filter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  $('rows').innerHTML = rows.length
    ? rows
        .slice(state.page * pageSize, (state.page + 1) * pageSize)
        .map((row) => {
          const chunk = (row.target ?? row.baseline)!;
          const phase = row.target ? phaseOf(chunk) : null;
          const examples = unique(
            chunk.modules.slice(0, 4).map((m) => m.component || moduleLabel(m.path)),
          ).slice(0, 3);
          const caption = examples.length
            ? chunk.modules.length +
              (chunk.modules.length === 1 ? ' module · ' : ' modules · ') +
              examples.join(', ')
            : 'Module membership unavailable';
          return (
            '<tr><td><button class="chunk-link" data-row="' +
            row.index +
            '" title="' +
            escape(chunk.file) +
            '">' +
            escape(filename(chunk.file)) +
            '</button><small class="chunk-caption">' +
            escape(caption) +
            '</small></td>' +
            '<td><span class="badge ' +
            (phase ?? '') +
            '">' +
            (phase ? phaseLabels[phase] : 'Baseline only') +
            '</span>' +
            (row.hits.length ? '<span class="badge sus">Suspect</span>' : '') +
            '</td>' +
            '<td class="num">' +
            fmt(row.left) +
            '</td><td class="num">' +
            fmt(row.right) +
            '</td><td class="num ' +
            signClass(row.delta) +
            '">' +
            (row.baseline && row.target ? signed(row.delta) : row.target ? 'Added' : 'Removed') +
            '</td><td><button data-row="' +
            row.index +
            '" class="text-button chevron" aria-label="Inspect ' +
            escape(filename(chunk.file)) +
            '">›</button></td></tr>'
          );
        })
        .join('')
    : '<tr><td colspan="6" class="table-empty">No chunks match these filters.</td></tr>';
  $('pagination').innerHTML =
    pages > 1
      ? '<button class="button" data-page="-1" ' +
        (state.page === 0 ? 'disabled' : '') +
        '>Previous</button><span>Page ' +
        (state.page + 1) +
        ' of ' +
        pages +
        '</span><button class="button" data-page="1" ' +
        (state.page === pages - 1 ? 'disabled' : '') +
        '>Next</button>'
      : '';
}

function openDetail(index: number, side?: Side, modulePath = '') {
  const row = current.rows[index];
  if (!row) return;
  const selectedSide = side && row[side] ? side : row.target ? 'target' : 'baseline';
  inspector = { index, side: selectedSide, modulePath, query: '' };
  renderDetail();
  if (!$('detail-dialog').open) $('detail-dialog').showModal();
  if (modulePath)
    $('detail-modules').querySelector('details[open]')?.scrollIntoView({ block: 'nearest' });
}

function renderDetail() {
  const { index, side, query } = inspector;
  const row = current.rows[index];
  const chunk = row[side]!;
  const label = phaseLabels[phaseOf(chunk)];
  $('detail').innerHTML =
    '<div class="dialog-head"><div><h2 class="detail-file">' +
    escape(filename(chunk.file)) +
    '</h2><p>' +
    escape(chunk.file) +
    '</p></div><button class="button icon-only" data-close aria-label="Close inspector">×</button></div>' +
    '<div class="detail-actions">' +
    (row.baseline && row.target
      ? ['baseline', 'target']
          .map(
            (s) =>
              '<button class="button ' +
              (s === side ? 'primary' : '') +
              '" data-detail-side="' +
              s +
              '">' +
              (s === 'baseline' ? 'Baseline' : 'Target') +
              '</button>',
          )
          .join('')
      : '') +
    '</div><div class="detail-grid"><div><small>Phase</small>' +
    escape(label) +
    '</div><div><small>' +
    escape(metricLabels[state.metric]) +
    '</small>' +
    fmt(chunk.sizes[state.metric]) +
    '</div>' +
    '<div><small>Comparison match</small>' +
    escape(row.match || 'No matching chunk') +
    '</div><div><small>Module coverage</small>' +
    escape(chunk.coverage) +
    '</div></div>' +
    (chunk.groups.length ? '<p>Build groups · ' + escape(chunk.groups.join(', ')) + '</p>' : '') +
    (chunk.loaders.length
      ? '<details><summary>Async loader targets (' +
        chunk.loaders.length +
        ')</summary><pre>' +
        escape(chunk.loaders.slice(0, 150).join('\n')) +
        '</pre></details>'
      : '') +
    '<h3>Modules (' +
    chunk.modules.length +
    ')</h3>' +
    (chunk.modules.length
      ? '<label><span class="sr">Filter inspector modules</span><input class="detail-search" id="detail-search" type="search" placeholder="Filter modules" value="' +
        escape(query) +
        '"></label>'
      : '<p>There is no module data for this chunk.</p>') +
    '<div id="detail-modules"></div>';
  renderModules();
}

function renderModules() {
  const { index, side, modulePath, query } = inspector;
  const row = current.rows[index];
  const chunk = row[side]!;
  const hits = new Map(
    (side === 'target' ? row.hits : row.baselineHits).map((hit) => [hit.module.path, hit]),
  );
  const modules = chunk.modules
    .filter((m) => (m.path + ' ' + m.component).toLowerCase().includes(query.toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.path === modulePath) - Number(a.path === modulePath) ||
        Number(hits.has(b.path)) - Number(hits.has(a.path)) ||
        (b.size ?? -1) - (a.size ?? -1) ||
        a.path.localeCompare(b.path),
    );
  $('detail-modules').innerHTML =
    modules
      .slice(0, 100)
      .map((m) => {
        const hit = hits.get(m.path);
        const render =
          m.rendered === false ? 'absent' : m.rendered === true ? 'rendered' : 'unknown';
        return (
          '<details class="detail-module" ' +
          (m.path === modulePath ? 'open' : '') +
          '><summary>' +
          escape(m.component || moduleLabel(m.path)) +
          (hit ? ' <span class="badge sus">' + escape(strengthLabel(hit)) + '</span>' : '') +
          '</summary><p>' +
          escape(m.path) +
          '</p><p>' +
          escape(renderLabel(m.rendered)) +
          ' · ' +
          (m.lazy === true
            ? escape(m.lazyEvidence || 'Dynamic import evidence')
            : m.lazy === false
              ? 'Declared eager'
              : 'Import intent unknown') +
          (m.size !== null ? ' · Module size ' + fmt(m.size) : '') +
          '</p>' +
          (m.imports.length
            ? '<ul aria-label="Direct importers">' +
              m.imports
                .slice(0, 100)
                .map((edge) => '<li>' + escape(edge.kind) + ' · ' + escape(edge.path) + '</li>')
                .join('') +
              '</ul>'
            : '<p>Direct importers unavailable.</p>') +
          '<label class="field">Record render status for this route <select data-render-path="' +
          escape(m.path) +
          '">' +
          [
            ['unknown', 'Unknown'],
            ['absent', 'Absent'],
            ['rendered', 'Rendered'],
          ]
            .map(
              ([value, label]) =>
                '<option value="' +
                value +
                '" ' +
                (value === render ? 'selected' : '') +
                '>' +
                label +
                '</option>',
            )
            .join('') +
          '</select></label></details>'
        );
      })
      .join('') +
    (modules.length > 100
      ? '<p>Showing the first 100 matching modules. Use the filter to narrow the list.</p>'
      : '');
}

const formats =
  '<ul class="formats">' +
  '<li><strong>Next.js 16.5.x Turbopack graph.</strong> Use the JSONL export for modules, direct importers, and chunk groups. Gzip files work too.<pre>pnpm exec next analyze --output --snapshot before\npnpm exec next analyze export --snapshot before &gt; before.jsonl</pre></li>' +
  '<li><strong>Next.js route diagnostics.</strong> Import <code>.next/diagnostics/route-bundle-stats.json</code> from a production build by itself, or alongside the graph from the same source and configuration. Paths must match. The diagnostic supplies a build-time route total and chunk list.</li>' +
  '<li><strong>Webpack client stats JSON.</strong> Use client compilation stats with <code>entrypoints</code>, <code>assets</code>, <code>chunks</code>, <code>modules</code>, and <code>reasons</code>. Export stats JSON from Webpack or use <code>generateStatsFile</code> in Webpack Bundle Analyzer.</li>' +
  '<li><strong>Explorer JSON.</strong> Each route has a path and a chunk array. Module entries can include <code>path</code>, <code>lazy</code>, <code>rendered</code>, <code>component</code>, <code>bytes</code>, and <code>imports</code>. A chunk can also include <code>key</code> for matching hashed filenames, <code>gzipBytes</code>, and <code>observed</code>.<pre>{ "name": "Build A", "routes": [{ "path": "/", "chunks": [{ "file": "static/chunks/widget.js", "bytes": 32000, "phase": "initial", "modules": [{ "path": "src/sitecore/Widget.tsx", "lazy": true, "rendered": false }] }] }] }</pre>Use phase <code>observed</code>, <code>initial</code>, <code>bootstrap</code>, <code>render</code>, <code>async</code>, or <code>unknown</code>.</li></ul>';
for (const element of document.querySelectorAll('[data-formats]')) element.innerHTML = formats;

const bytesLimit = 180 * 1024 * 1024;
async function readFile(file: File) {
  if (file.size > bytesLimit) throw Error('Use an export smaller than 180 MiB.');
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (header[0] === 31 && header[1] === 139) {
    if (!globalThis.DecompressionStream)
      throw Error(
        'This browser cannot decompress gzip. Decompress the file locally and import its JSONL.',
      );
    const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder();
    const parts = [];
    let length = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > bytesLimit)
          throw Error('The decompressed export exceeds 180 MiB. Try exporting a single route.');
        parts.push(decoder.decode(value, { stream: true }));
      }
      return parts.join('') + decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  return file.text();
}

function showFiles() {
  $('file-names').textContent = droppedFiles.map((file) => file.name).join(', ');
}

$('open-import').addEventListener('click', () => $('import-dialog').showModal());
$('help').addEventListener('click', () => $('help-dialog').showModal());
$('files').addEventListener('change', (event) => {
  droppedFiles = [...($('files').files ?? [])];
  showFiles();
});
for (const type of ['dragover', 'dragleave', 'drop'] as const)
  $('dropzone').addEventListener(type, (event) => {
    event.preventDefault();
    $('dropzone').classList.toggle('dragging', type === 'dragover');
    if (type === 'drop') {
      droppedFiles = [...(event.dataTransfer?.files ?? [])];
      showFiles();
    }
  });
$('import-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('import-error');
  const button = $('submit-import');
  error.textContent = '';
  button.disabled = true;
  button.textContent = 'Reading data…';
  try {
    const pasted = $('paste').value.trim();
    if (droppedFiles.length > 2) throw Error('Choose up to two files for one build.');
    if (pasted.length > bytesLimit) throw Error('Use pasted analysis smaller than 180 MiB.');
    const parts = [];
    for (const file of droppedFiles) parts.push(parse(await readFile(file)));
    if (pasted) parts.push(parse(pasted));
    const build = combine(parts, $('build-name').value.trim());
    const previous = builds.at(-1);
    const previousTarget = builds.find((item) => item.id === state.target);
    const id = 'build-' + builds.length;
    builds.push({
      ...build,
      id,
      name:
        build.name ||
        droppedFiles[0]?.name.replace(/\.(?:jsonl?|ndjson)(?:\.gz)?$/i, '') ||
        'Build ' + (builds.length + 1),
    });
    state.baseline = previousTarget?.id ?? previous?.id ?? id;
    state.target = id;
    state.baselineRoute = state.targetRoute;
    state.filter = 'all';
    state.search = '';
    $('search').value = '';
    droppedFiles = [];
    $('import-form').reset();
    showFiles();
    $('import-dialog').close();
    update(true);
  } catch (failure) {
    error.textContent = failure instanceof Error ? failure.message : 'Could not read the import.';
  } finally {
    button.disabled = false;
    button.textContent = 'Import build';
  }
});

$('evidence').addEventListener('click', () => {
  const { build, route, saved } = current.target;
  $('evidence-route').textContent = build.name + ' · ' + route.path;
  $('patterns').value = saved.patterns;
  $('observed').value = saved.observed.join('\n');
  $('absent').value = saved.absent.join('\n');
  $('evidence-error').textContent = '';
  $('evidence-dialog').showModal();
});
const lines = (text: string) =>
  unique(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((key): key is string => typeof key === 'string'),
  );
function observedAssets(text: string): string[] {
  if (!text.trim().startsWith('{')) return lines(text).map(assetKey);
  let har: { log?: { entries?: { request?: { url?: string }; response?: { status?: number } }[] } };
  try {
    har = JSON.parse(text);
  } catch {
    throw Error('The pasted HAR is invalid JSON.');
  }
  if (!Array.isArray(har?.log?.entries))
    throw Error('The pasted JSON is missing the HAR log.entries array.');
  return har.log.entries
    .filter((entry) => {
      const status = entry?.response?.status;
      return (
        typeof entry?.request?.url === 'string' &&
        (status === 304 || (status != null && status >= 200 && status < 300))
      );
    })
    .map((entry) => assetKey(entry.request!.url!));
}
$('evidence-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const { build, route, saved } = current.target;
  try {
    const keys = new Set(route.chunks.map((chunk) => assetKey(chunk.file)));
    const byName = new Map<string, string | null>();
    for (const key of keys) byName.set(filename(key), byName.has(filename(key)) ? null : key);
    const candidates = observedAssets($('observed').value);
    const observed = unique(
      candidates
        .map((key) => (keys.has(key) ? key : !key.includes('/') ? byName.get(key) : null))
        .filter((key): key is string => typeof key === 'string'),
    );
    if (candidates.length && !observed.length)
      throw Error('No request matched a chunk in the selected route.');
    evidence.set(JSON.stringify([build.id, route.path]), {
      patterns: $('patterns').value.trim(),
      observed,
      absent: lines($('absent').value),
      overrides: saved.overrides,
    });
    $('evidence-dialog').close();
    update();
  } catch (failure) {
    $('evidence-error').textContent = failure instanceof Error ? failure.message : String(failure);
  }
});

for (const side of sides) {
  $(`${side}-build` as const).addEventListener('change', (event) => {
    state[side] = (event.target as HTMLSelectElement).value;
    update(true);
  });
  $(`${side}-route` as const).addEventListener('change', (event) => {
    state[`${side}Route`] = (event.target as HTMLSelectElement).value;
    update(true);
  });
}
$('swap').addEventListener('click', () => {
  [state.baseline, state.target] = [state.target, state.baseline];
  [state.baselineRoute, state.targetRoute] = [state.targetRoute, state.baselineRoute];
  update(true);
});
$('metric').addEventListener('change', (event) => {
  state.metric = $('metric').value as Metric;
  update(true);
});
$('scope').addEventListener('change', (event) => {
  state.scope = $('scope').value as Scope;
  renderStats();
  renderChart();
});
$('search').addEventListener('input', (event) => {
  state.search = $('search').value;
  state.page = 0;
  renderRows();
});
$('sort').addEventListener('change', (event) => {
  state.sort = $('sort').value as Sort;
  state.page = 0;
  renderRows();
});
$('show-suspects').addEventListener('click', () => {
  state.filter = 'suspect';
  state.search = '';
  $('search').value = '';
  state.page = 0;
  renderRows();
  $('explorer').scrollIntoView({ block: 'start' });
  document.querySelector<HTMLElement>('[data-filter="suspect"]')?.focus({ preventScroll: true });
});
document.addEventListener('click', (event) => {
  const button = event.target instanceof Element ? event.target.closest('button') : null;
  if (!button) return;
  if (button.hasAttribute('data-close')) button.closest('dialog')?.close();
  if (button.dataset.filter) {
    state.filter = button.dataset.filter;
    state.page = 0;
    renderRows();
  }
  if (button.dataset.row !== undefined)
    openDetail(
      Number(button.dataset.row),
      button.dataset.side as Side | undefined,
      button.dataset.module,
    );
  if (button.dataset.detailSide) {
    inspector.side = button.dataset.detailSide as Side;
    renderDetail();
    document.querySelector<HTMLElement>('[data-detail-side="' + inspector.side + '"]')?.focus();
  }
  if (button.dataset.page) {
    state.page += Number(button.dataset.page);
    renderRows();
  }
});
$('detail').addEventListener('input', (event) => {
  if (!(event.target instanceof HTMLInputElement) || event.target.id !== 'detail-search') return;
  inspector.query = event.target.value;
  renderModules();
});
$('detail').addEventListener('change', (event) => {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const path = event.target.dataset.renderPath;
  if (!path) return;
  const { build, route, saved } = current[inspector.side];
  const rendered =
    ({ unknown: null, absent: false, rendered: true } as Record<string, RenderStatus>)[
      event.target.value
    ] ?? null;
  evidence.set(JSON.stringify([build.id, route.path]), {
    ...saved,
    overrides: { ...saved.overrides, [path]: rendered },
  });
  inspector.modulePath = path;
  update();
  renderModules();
  const replacement = [
    ...$('detail-modules').querySelectorAll<HTMLSelectElement>('[data-render-path]'),
  ].find((select) => select.dataset.renderPath === path);
  replacement?.focus({ preventScroll: true });
});
update();
