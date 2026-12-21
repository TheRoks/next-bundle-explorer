# Changelog

## 0.6.0

### Minor Changes

- f84027b: Retrieve and validate baseline captures from successful GitHub Actions push runs.
- 1ad6878: Add budget initialization from complete captured page measurements with configurable headroom.
- 788712e: Allow labeling and protecting captures at creation with analyze --label.
- 4a21a63: Open a pinned baseline comparison directly with --compare-reference.
- 0d5414c: Add a chunk comparison heatmap with explicit change and uncertainty labels.
- 5b621af: Add a reusable GitHub composite action for capture, budget checks and redacted PR reports.
- 1e4ae2d: Add a route-focused investigation overview with explicit browser evidence status.
- d327055: Load dashboard build graphs on demand using a lightweight build index.
- 5ffab7a: Add an interactive size-scaled load-phase waterfall with chunk inspection.
- 033c293: Add an optional lazy-loaded Three.js package landscape with a keyboard-accessible list fallback.
- cff831f: Keep the chunk inspector open as a non-modal side panel with keyboard dismissal and focus return.
- 77e3f6e: Add a collapsible pull request summary format with a stable comment marker.
- b457f08: Support validated project JSON defaults with command-line overrides.
- bb77fc4: Add route trends with an offline, accessible HTML chart and JSON output.
- dbd91fa: Add an on-demand route size history chart backed by local managed captures.
- b7e16b8: Improve treemap proportions, stable package colors and drill-down context.

### Patch Changes

- 30ecffa: Replace Next.js's interactive analyzer hint during managed captures while preserving build output.
- 2b0ce58: Add a non-blocking Next.js canary graph compatibility check.
- c03fe3b: Include a command-specific example in CLI help.
- 84d4b8c: Refresh dashboard typography, surfaces, spacing and accessible theme tokens.
- 4cf7c08: Explain unsupported Next.js versions and prereleases with actionable compatibility guidance.
- 21f1b2f: Explain missing investigation leads and suggest evidence to collect next.
- 924168a: Suggest valid command options when a flag is misspelled.
- ec5be3e: Make tracing readiness informational by default and add an explicit doctor --tracing check.
- 34a9d27: Separate page, API, internal, metadata and unclassified routes in summary coverage.
- a525fe6: Document capture compatibility, upgrade checks and pnpm release-age policies.

## 0.5.0

### Minor Changes

- 7dded48: Add chunk change filters and size summaries for additions, removals and uncertain matches.
- cb4a636: Add a read-only doctor command with actionable setup checks and capture-stage recovery messages.
- cb4d0a0: Measure missing raw and gzip sizes from the latest snapshot's emitted client files and identify measured values in the inspector.
- 8232ad5: Explain matched, unmatched and ambiguous request evidence and allow a sanitized route evidence export.
- 37640fa: Add capture labels and dry-run retention pruning with pinned-reference protection and damaged-entry reporting.
- 01a3833: Record an optional local click and inspect post-interaction chunks separately from navigation and background prefetches.
- 05d0aa5: Add validated local capture export and import for moving baselines between environments.
- cbee86f: Separate background route prefetch candidates from observed initial requests using request headers and available prefetched Flight responses.
- ffedc70: Generate a redacted Markdown summary of route changes, coverage, budget checks and investigation leads.
- d23a5dc: Rank route regressions in comparison mode, show added and removed routes and measurement context, and drill into affected modules.
- 456b220: Attach sanitized browser traces to a specific capture and route, with observation policy and blocked-request provenance.

### Patch Changes

- 43041c9: Add a ranked keyboard-accessible chart list with phase and flag labels, and remove duplicate table actions.
- d213b70: Check baseline provenance before evaluating regression budgets, with an explicit override.
- 44483de: Expose capture identity, configuration coverage and differences in the dashboard, with a copyable reopening command.
- a258b5b: Evaluate absolute and regression budgets independently, including measurement details and failure-first exit codes.
- 270cfc8: Lead with route investigation, group diagnostics, and surface an evidence-aware next action.
- d393361: Open a meaningful page by default, group API and internal routes, and support `--default-route` for explicit selection.
- 2076e63: Expose measurement coverage and suppress charts and deltas for incompatible or partial totals.
- 2eb756c: Keep narrow dashboards within the viewport and preserve keyboard focus when drilling into and back out of the treemap.
- 134a905: Expand the real Next.js compatibility fixture to cover dynamic App Router and Pages Router routes alongside conditional imports.
- 1eb267d: Validate options per command and add JSON output for history and native snapshots.
- 8339f8c: Distinguish Next.js applications from libraries using workspace signals and report declared and installed versions separately.
- 8c517b7: Fingerprint configuration at the application, package-manager workspace and Git root, recording the files covered without storing their contents.

## 0.4.0

### Minor Changes

- f1cf10b: Add configurable route budgets and a CI-friendly JSON report command.
- b1fecf5: Show graph-confirmed client-reference boundaries and their importers per route.
- 8a5e9b3: Identify packages with multiple known versions and inspect their affected routes.
- b908ae5: Add bounded, navigable import chains to the chunk inspector.
- 98eeb1f: Add an interactive package and module treemap with accessible drill-down to chunks.
- 694cf65: Add managed local analyzer captures, durable per-application history, Git and configuration metadata, and explicit pinned reference commands.
- ac901bf: Add an optional local Playwright script-request trace command for route evidence.
- 54b7de2: Rank actionable optimization leads using lazy-import evidence and shared source attribution.
- 407740c: Add package and module attribution views, including version-qualified pnpm package identities, source categories, initial candidates and chunk drill-down.
- d3be00a: Add an application-wide route overview with shared chunk attribution and route drill-down.
- 7614a16: Open the dashboard in single-build inspection mode and enable reference comparisons explicitly. Show current-route initial and total client JavaScript without artificial comparison deltas.
- 481f003: Compare package and module attribution across builds, including removed sources and unavailable measurements.
- c45efb0: Open project source files in VS Code or copy their local paths from the inspector.
- 70d2f00: Add light, dark and system themes with locally saved view filters and searches.
- ac1a425: Discover Next.js applications in nested workspaces with the apps command.

### Patch Changes

- 9ac2a8d: Include session route evidence when ranking optimization opportunities.
- b2ad465: Reuse route attribution indexes and calculate import chains on demand for large graphs.
- 75989c8: Support a dedicated GitHub credential for release pull requests so their normal CI can run.

## 0.3.1

### Patch Changes

- 4f7004f: Automate versioning and changelog updates through Changesets release pull requests, with verified npm trusted publishing after merge.

## 0.3.0 — 2026-12-20

- Add illustrated usage documentation and reproducible screenshots.
- Add validated npm release automation with trusted publishing.
- Separate immutable bundle domain, application use cases and platform-specific adapters.
- Decode untrusted exports through validated, format-specific boundaries with discriminated graph records.
- Enforce strict indexed access, exact optional properties, unused-code checks and environment-specific type checking.
- Split dashboard components, isolate session state and extract pure read models.
- Add Oxlint correctness and suspicious-code checks, including bans on explicit any and non-null assertions.
- Add architecture, malformed-input, comparison, and evidence regression coverage.
- Fix clearing blank observations and distinguish explicit unknown render annotations.
- Use framework- and vendor-neutral examples and documentation.

## 0.2.0

- Port the executable, analyzer adapter, HTTP server and browser dashboard to strict TypeScript.
- Add a reproducible build, browser tests, Next.js compatibility smoke tests and GitHub Actions CI.
- Document architecture, contribution workflow, privacy and limitations of lazy-import detection.

## 0.1.0

- Initial local CLI for Next.js 16.5.x analyzer snapshots.
- Compare routes and builds, search and inspect chunks, join route diagnostics, and investigate lazy imports using graph and optional browser evidence.
