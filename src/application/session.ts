import type { Build, RenderStatus } from '../domain/bundle.js';
import { applyEvidence, EMPTY_EVIDENCE, type RouteEvidence } from '../domain/evidence.js';
import { preferredRoute } from '../domain/route-selection.js';
import type { BuildEntry, Selected, Selection, Side, State, ViewMode } from './explorer.js';

/** A session aggregate owns imported builds, route selection and per-route observations. */
export class ExplorerSession {
  readonly #builds: BuildEntry[];
  readonly #reference: string | null;
  readonly #defaultRoute: string | null;
  readonly #evidence = new Map<string, RouteEvidence>();
  readonly #state: { -readonly [K in keyof State]: State[K] };

  constructor(
    builds: readonly Build[],
    reference?: string | null,
    defaultRoute?: string | null,
    compareReference = false,
    ids?: readonly string[],
  ) {
    this.#reference = reference ?? null;
    this.#defaultRoute = defaultRoute ?? null;
    if (ids && (ids.length !== builds.length || new Set(ids).size !== ids.length))
      throw new Error('Build IDs must be distinct and match the supplied builds.');
    this.#builds = builds.map((build, index) => ({
      ...build,
      id: ids?.[index] ?? 'snapshot-' + index,
    }));
    if (this.#builds.some((build) => !build.routes.length))
      throw new Error('A build must contain at least one route.');
    const first = this.#builds[0],
      last = this.#builds.at(-1);
    if (!first || !last) throw new Error('No snapshots were loaded.');
    this.#state = {
      mode: 'inspect',
      baseline:
        this.#builds.find((build) => reference && build.capture?.id === reference)?.id ?? first.id,
      target: last.id,
      baselineRoute: this.#defaultRoute ?? '/',
      targetRoute: this.#defaultRoute ?? '/',
      metric: 'raw',
      scope: 'all',
      filter: 'all',
      search: '',
      sort: 'size',
      page: 0,
    };
    if (compareReference) {
      if (
        !reference ||
        !this.#builds.some((build) => build.capture?.id === reference) ||
        this.#builds.at(-1)?.capture?.id === reference
      )
        throw new Error('A distinct pinned reference is required for comparison.');
      this.setMode('compare');
    }
  }
  get state(): State {
    return this.#state;
  }
  get builds(): readonly BuildEntry[] {
    return this.#builds;
  }
  setMode(mode: ViewMode): void {
    if (mode === this.#state.mode) return;
    this.#state.mode = mode;
    if (mode === 'compare') {
      this.#state.baselineRoute = this.selection('target').route.path;
    } else if (this.#state.sort === 'delta') {
      this.#state.sort = 'size';
    }
    if (mode === 'inspect' && ['added', 'removed', 'uncertain'].includes(this.#state.filter))
      this.#state.filter = 'all';
    this.#state.page = 0;
  }
  selectBuild(side: Side, id: string): void {
    if (!this.#builds.some((build) => build.id === id)) throw new Error('Unknown build selection.');
    this.#state[side] = id;
    this.selection(side);
  }
  selectRoute(side: Side, path: string): void {
    const build = this.#builds.find((candidate) => candidate.id === this.#state[side]);
    if (!build?.routes.some((route) => route.path === path))
      throw new Error('Unknown route selection.');
    this.#state[`${side}Route`] = path;
  }
  setView(
    patch: Partial<Pick<State, 'metric' | 'scope' | 'filter' | 'search' | 'sort' | 'page'>>,
  ): void {
    Object.assign(this.#state, patch);
  }
  private key(build: string, path: string): string {
    return JSON.stringify([build, path]);
  }
  private selection(side: Side): Selection {
    const build = this.#builds.find((candidate) => candidate.id === this.#state[side]);
    if (!build) throw new Error('Unknown build selection.');
    const key = `${side}Route` as const;
    const route =
      build.routes.find((candidate) => candidate.path === this.#state[key]) ??
      preferredRoute(build.routes, this.#defaultRoute);
    if (!route) throw new Error('Selected build has no routes.');
    this.#state[key] = route.path;
    const saved = this.#evidence.get(this.key(build.id, route.path)) ?? EMPTY_EVIDENCE;
    return { build, saved, route: applyEvidence(route, saved) };
  }
  select(): Selected {
    return {
      baseline: this.#state.mode === 'compare' ? this.selection('baseline') : null,
      target: this.selection('target'),
    };
  }
  /** Register a lazily loaded server snapshot without changing the current selection. */
  registerSnapshot(id: string, build: Build): void {
    if (!/^snapshot-(0|[1-9]\d*)$/.test(id) || !build.routes.length)
      throw new Error('Invalid snapshot.');
    if (!this.#builds.some((entry) => entry.id === id)) this.#builds.push({ ...build, id });
  }
  add(build: Build, fallbackName: string): void {
    if (!build.routes.length) throw new Error('A build must contain at least one route.');
    const id = 'build-' + this.#builds.length;
    this.#builds.push({
      ...build,
      id,
      name: build.name || fallbackName || 'Build ' + (this.#builds.length + 1),
    });
    if (this.#state.mode === 'inspect' && !this.#reference) {
      this.#state.baseline = this.#state.target;
      this.#state.baselineRoute = this.#state.targetRoute;
    }
    this.#state.target = id;
    this.#state.filter = 'all';
    this.#state.search = '';
    this.#state.page = 0;
  }
  evidenceFor(buildId: string): ReadonlyMap<string, RouteEvidence> {
    const build = this.#builds.find((candidate) => candidate.id === buildId);
    const result = new Map<string, RouteEvidence>();
    for (const route of build?.routes ?? []) {
      const evidence = this.#evidence.get(this.key(buildId, route.path));
      if (evidence) result.set(route.path, evidence);
    }
    return result;
  }
  saveEvidence(selection: Selection, evidence: RouteEvidence): void {
    this.#evidence.set(this.key(selection.build.id, selection.route.path), evidence);
  }
  recordRenderStatus(selection: Selection, path: string, rendered: RenderStatus): void {
    this.saveEvidence(selection, {
      ...selection.saved,
      overrides: { ...selection.saved.overrides, [path]: rendered },
    });
  }
  swap(): void {
    const state = this.#state;
    if (state.mode !== 'compare') return;
    [state.baseline, state.target] = [state.target, state.baseline];
    [state.baselineRoute, state.targetRoute] = [state.targetRoute, state.baselineRoute];
  }
}
