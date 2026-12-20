# Changelog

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
