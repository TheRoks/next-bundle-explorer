# Usage guide

[← Back to project](../README.md) · [Architecture](architecture.md)

Next.js Bundle Explorer is a local companion to the official Turbopack analyzer. Use it to compare builds, understand client JavaScript composition, and investigate unexpected initial requests for dynamically imported components in the App Router.

![Bundle Explorer comparing two builds of the products route, showing a 56 KiB increase, two suspect modules and the chunk table](images/dashboard.png)

_The screenshots throughout this guide use fictional, reproducible example builds. The byte counts and component names illustrate the workflow; they are not results measured from a real application._

## Contents

- [Install the CLI](#1-install-the-cli)
- [Capture or select builds](#2-capture-or-select-builds)
- [Compare routes and builds](#3-compare-routes-and-builds)
- [Investigate unexpectedly eager imports](#4-investigate-unexpectedly-eager-imports)
- [Inspect chunks and importers](#5-inspect-chunks-and-importers)
- [Import existing analysis data](#6-import-existing-analysis-data)
- [Understand the evidence](#understand-the-evidence)
- [CLI reference](#cli-reference)
- [Troubleshooting](#privacy-and-troubleshooting)
- [Reproduce the example](#reproduce-the-example)

## 1. Install the CLI

**Requirements:** Node.js 22.12 or newer, a Next.js 16.5.x application using Turbopack, and the pnpm version pinned in this project's `package.json` when building from source.

Install the published package from your application's directory:

```sh
pnpm add -D next-bundle-explorer
# or npm install --save-dev next-bundle-explorer
pnpm exec next-bundle-explorer --help
```

### Build from source

Alternatively, build an installable tarball from the source repository:

```sh
git clone https://github.com/TheRoks/next-bundle-explorer.git
cd next-bundle-explorer
pnpm install --frozen-lockfile
pnpm pack
```

Then, from your Next.js application directory, install the resulting tarball as a development dependency. Set the path to the file produced by `pnpm pack`:

```sh
PACKAGE_TARBALL=/absolute/path/to/next-bundle-explorer.tgz
pnpm add -D "$PACKAGE_TARBALL"
pnpm exec next-bundle-explorer --help
```

No configuration changes or production instrumentation are needed. The explorer uses your application's installed Next.js executable and runs alongside, rather than inside, your application.

## 2. Capture or select builds

From your application directory, capture and inspect the current build:

```sh
pnpm exec next-bundle-explorer analyze
pnpm exec next-bundle-explorer reference set
```

After making a change, run `analyze` again and select **Compare builds or routes**. Managed captures remain in the local, gitignored `.bundle-explorer/` directory. Run `history` to list them and `serve` to reopen them.

If you already have native analyzer snapshots, you can also select them directly. Capture a baseline using the native Next.js analyzer:

```sh
pnpm exec next analyze --output --snapshot before
```

Make your application change, then capture a second snapshot under a different name:

```sh
pnpm exec next analyze --output --snapshot after
```

Start the explorer with the snapshots in comparison order (baseline first, target second):

```sh
pnpm exec next-bundle-explorer --snapshot before --snapshot after
```

The CLI exports the selected snapshots and starts a loopback-only server. It prints a URL such as `http://127.0.0.1:4001/` and opens your default browser. Use the actual URL printed by the CLI; the port is dynamically selected unless specified. The CLI stays running until you press `Ctrl+C`.

To discover existing snapshots or simply open the two most recent ones:

```sh
pnpm exec next-bundle-explorer list
pnpm exec next-bundle-explorer
```

The dashboard starts in Inspect build mode, showing only the current build and its route. Select Compare builds or routes to enable an explicit reference (including another route of the same snapshot). After recording another native snapshot, rerun the CLI to load it.

### Add convenient package scripts

In your application's `package.json`:

```json
{
  "scripts": {
    "analyze:capture": "next-bundle-explorer analyze --capture-only",
    "analyze:list": "next-bundle-explorer history",
    "analyze:explore": "next-bundle-explorer serve"
  }
}
```

Run `pnpm analyze:capture --snapshot before` or `pnpm analyze:explore --snapshot before --snapshot after`.

## 3. Compare routes and builds

Select **Compare builds or routes** to enable the **Reference build** and **Current build** selectors. The selectors are independent. Compare the same route across two builds to evaluate a code change, or select two routes in the same build to investigate route-specific dependencies. Use the swap button to reverse the comparison.

For a before/after study:

1. Select the baseline build and route, for example `Before change` and `/products`.
2. Select the target build and the same route, `After change` and `/products`.
3. Choose a size metric and keep the same metric throughout the comparison.
4. In **Bundle composition**, choose **All client JS** to examine all listed client JavaScript, or **Initial candidates** to focus on observed, first-load and bootstrap chunks.

The summary reports the applicable baseline and target totals, comparable change, matched/added/removed chunks, and suspect count. Click a segment of the composition chart to open the corresponding chunk. Orange segments highlight chunks containing suspect modules; they are not necessarily entirely avoidable.

In the example above, all listed client JavaScript grows from 501.0 KiB to 557.0 KiB (+56.0 KiB, or 11.2%). That is an increase in listed uncompressed output, **not** an increase in measured network transfer or a guaranteed optimization opportunity.

![Route comparison showing reference and current totals and the measurement basis](images/route-comparison.png)

Hashed chunk names can change even when their contents remain related. The explorer first matches file paths, then explicit stable keys or unambiguous module sets, avoiding guesses when multiple matches are possible.

## 4. Investigate unexpectedly eager imports

The graph can identify asynchronous import relationships and output groups, but it does not prove which files the browser requested, or whether a component actually rendered. Combine build data with route-specific observations.

### Capture a cold navigation

1. Run the application from the same build as the target snapshot or an equivalent build with matching chunk paths and configuration.
2. Open browser DevTools, select **Network**, disable the cache, clear the request list, and navigate directly to the target URL in a fresh session. Preserve only the relevant initial navigation requests.
3. Wait for the initial rendering to settle without scrolling, clicking or triggering lazy features. Account for prefetching and any application-specific automatic requests. Record which components are absent in this exact content and render state.
4. Copy the initial chunk filenames or URLs, or export the relevant network entries as a HAR (HTTP Archive). Prefer a sanitized HAR; it may contain sensitive URLs, headers or response data.

The explorer does not infer a pre-interaction window from HAR timestamps. **You** define that window by capturing only the requests you verified as initial. Successful HTTP responses (2xx or 304) are matched to known chunks. Explicit prefetch headers and chunk paths found in available prefetched Flight responses identify background prefetch candidates. Parser-initiated scripts take precedence. HAR exports often omit response bodies or initiator details, so some prefetches may remain unclassified. Review the Background prefetches field before applying evidence.

### Add evidence

Open **Route evidence** while the intended target build and route are selected.

![Route evidence dialog containing expected lazy component names, four initial chunk paths, and two exact absent module paths](images/route-evidence.png)

| Field                                     | What to provide                                                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Expected lazy component paths             | Comma-separated path fragments or component names. These supplement graph-based async import evidence; a pattern match alone is a hypothesis. |
| Observed initial requests                 | A HAR copied as JSON, or one verified initial chunk filename or URL per line.                                                                 |
| Background prefetches                     | Optional background chunk paths, separated from observed initial requests.                                                                    |
| Loaded after interaction                  | Optional verified post-click chunk paths, excluded from initial observations.                                                                 |
| Components absent from the rendered route | One exact module path, component name or explicit component label per line. Record only components known to be absent in that capture.        |

Select **Apply evidence**. The target's observed chunks and suspect ranking update together. Evidence is associated with the selected build and route; changing the target does not apply the annotations to unrelated routes. To annotate the other side, swap the comparison first.

In this example, `ProductGallery` is dynamically imported, absent from the rendered route, and its containing chunk was recorded as an initial request. `PriceHistoryChart` is also absent, but its render-dependent chunk was not recorded in the request list. The gallery is therefore the higher-priority investigation, while the chart needs network verification.

> Do not assume a component is absent merely because it is not visible on screen. Verify the actual rendered state, including conditional and hidden content.

## 5. Inspect chunks and importers

Select **View all** in **Biggest suspects** or the **Suspects** tab to narrow the chunk table to flagged target chunks. The other tabs show all chunks, initial candidates or other phases. Search by chunk filename, module path or importer; sort by largest size, biggest increase or filename.

![Chunk explorer filtered to the gallery and charts chunks, with distinct load phases and before/after sizes](images/suspect-filter.png)

Open a chunk by clicking its row or a chart segment. You can also click a suspect in the summary to open its inspector. Switch between **Baseline** and **Target** inside the inspector to examine each side of the match.

![Chunk inspector for gallery-c92a.js showing ProductGallery, asynchronous importers and the Absent render-state selection](images/chunk-inspector.png)

Expand a module to inspect its source path, available module size, lazy-import evidence and direct importers. The `ProductGallery` example points to `src/components/registry.ts`; inspect the analogous relationship in your own source code and follow its import chain. You can also set a module's render status to **Absent**, **Rendered**, or **Unknown**. A rendered component is excluded from the suspect ranking for that route. **Unknown** explicitly records an unverified render status for that module in this route.

Use these findings to choose a focused code change. Recapture the build, repeat the cold navigation under the same conditions, and compare the results. A chunk may contain multiple modules or shared dependencies, so removing one import will not necessarily remove the full chunk.

## 6. Import existing analysis data

Native snapshots are the recommended input. When sharing an analysis between developer machines or investigating an older build, export it explicitly from the Next.js application:

```sh
pnpm exec next analyze export --snapshot after > after.jsonl
```

Large exports may be compressed with `gzip -k after.jsonl` where gzip is available.

With the dashboard running, choose **Import data**, enter an optional build name, and choose a file, drop it onto the dialog, or paste the export. Select **Import build**. The imported build becomes the current build. In inspect mode, the previous current build is available as the reference when entering comparison; in comparison mode, the selected reference is retained.

![Import build dialog with a selected example JSON file, paste field and supported format help](images/import-build.png)

Supported inputs:

| Input                              | What it provides                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------ |
| Next.js Turbopack graph v1 (JSONL) | Route membership, module attribution, output groups and import relationships.              |
| Next.js route-bundle-stats JSON    | Reported first-load assets and route totals; limited module/import evidence on its own.    |
| Webpack client stats JSON          | Compatibility input for asset and module inspection; phase evidence depends on the export. |
| Normalized Explorer JSON           | Portable route and chunk fixtures, such as the [included examples](examples/).             |

JSON/JSONL files may be gzip-compressed. Each import accepts at most two exports (files and pasted data combined): a primary analysis plus optional matching route diagnostics. Each export, including its decompressed content, must be below 180 MiB. The import dialog includes format help.

### Attach route diagnostics

When available, combine the graph with `.next/diagnostics/route-bundle-stats.json` from the exact same build, using matching asset paths. Add the file alongside the graph export in the import dialog, or select precisely one native snapshot with the CLI:

```sh
pnpm exec next-bundle-explorer --snapshot after \
  --diagnostics .next/diagnostics/route-bundle-stats.json
```

Do not attach diagnostics from a newer or unrelated build to a saved snapshot. Their byte counts and chunk paths may otherwise misrepresent a route.

## Understand the evidence

### Size metrics

Available metrics depend on the input. They measure different things and must not be used interchangeably.

| Metric                | Interpretation                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Uncompressed output   | Raw emitted asset sizes when provided by the input; route diagnostics can supply a separate reported initial total. |
| Gzip                  | Gzip-compressed size when provided; not an actual browser transfer measurement.                                     |
| Attributed raw        | Turbopack raw byte attribution to graph modules and output groups.                                                  |
| Attributed compressed | Turbopack compressed byte attribution, not necessarily gzip file size or observed network transfer.                 |
| Webpack asset size    | Asset size reported by Webpack stats.                                                                               |

An em dash (`—`) indicates unavailable data, not zero. Partial totals show the known portion and may be lower bounds. The explorer suppresses deltas if totals are incomplete or their measurement bases differ. Initial route diagnostics totals can differ from sums of attributed chunks.

### Chunk phases

| Phase            | Meaning                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| Observed initial | A chunk was matched to the initial requests you supplied.                                                   |
| First-load list  | The build input lists the chunk as first-load.                                                              |
| Bootstrap        | The build graph associates it with bootstrap output.                                                        |
| Render-dependent | The group may be needed during rendering or later; verify the request.                                      |
| Async group      | The build classifies the output as asynchronous; this alone does not establish when the browser fetched it. |
| Unknown          | The supplied input does not establish a load phase.                                                         |

The **Initial candidates** scope is not a network-waterfall measurement. It includes observed initial requests and build-listed first-load/bootstrap assets, with diagnostic totals used when applicable. Render-dependent chunks are lower-confidence candidates unless observed.

### Suspect ranking

The explorer ranks eligible modules by evidence strength, then available module size:

- **Observed eager** — affirmative lazy-import evidence, recorded initial chunk request, and component known to be absent from the render.
- **Absent · review evidence** — component known to be absent and chunk associated with initial candidates, but one or more pieces of the highest-confidence evidence are missing.
- **Render unknown** / **Render-dependent · verify request** — candidates to investigate, not proof of unexpected eager loading.

A path pattern does not establish an async import. Explicit eager declarations and recorded rendered components are excluded. The biggest-suspects panel shows the containing chunk size, not the isolated module size or potential savings. Inspect the module and repeat the actual navigation to confirm a performance improvement.

## CLI reference

| Command or option                 | Purpose                                                                  |
| --------------------------------- | ------------------------------------------------------------------------ |
| `next-bundle-explorer` or `serve` | Serve recent native snapshots.                                           |
| `next-bundle-explorer list`       | List retained snapshot names, versions, dates and route counts.          |
| `--snapshot NAME`                 | Select explicit snapshots; repeat for baseline and target.               |
| `--project DIR`                   | Resolve Next.js and snapshots from a specific application.               |
| `--dist-dir DIR`                  | Read a custom build output directory, relative to the app or absolute.   |
| `--route /path`                   | Restrict exported route records; Next.js still exports the module graph. |
| `--diagnostics FILE`              | Merge matching diagnostics with exactly one selected snapshot.           |
| `--port NUMBER`                   | Choose a local port instead of an automatically assigned one.            |
| `--no-open`                       | Print the URL without opening the default browser.                       |
| `--help`                          | Display CLI help.                                                        |

For a pnpm workspace or Nx monorepo, capture from the application and start the explorer in that same application:

```sh
pnpm --filter my-next-app exec next analyze --output --snapshot before
pnpm --filter my-next-app exec next-bundle-explorer --snapshot before
```

Alternatively, from the workspace root with the CLI accessible there:

```sh
pnpm exec next-bundle-explorer --project apps/web --dist-dir .next-custom \
  --snapshot before --route /products --port 4001 --no-open
```

## Privacy and troubleshooting

The dashboard binds to `127.0.0.1` and makes no external network requests. Browser imports and annotations remain in the current page; reload clears them. Managed captures and attached traces remain on disk. Keep proprietary analysis data and network captures out of public issues, screenshots and commits.

| Problem                             | Check                                                                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No snapshots found                  | Run `next analyze --output --snapshot before` in the app, then `next-bundle-explorer list`. Confirm the project and build output directory.                 |
| Unsupported Next.js version         | Check `pnpm exec next --version` in the application. The native integration targets 16.5.x.                                                                 |
| A route is missing                  | Check the snapshot covers that route and that `--route` has not restricted it away.                                                                         |
| Size or change is unavailable       | Select a metric supported by both inputs. Missing data or different measurement bases prevent comparable totals.                                            |
| Expected lazy module is not flagged | Search the module in all chunks; inspect its phase, direct importers and render status. Add a precise path pattern and matching initial requests if needed. |
| Initial requests do not match       | Ensure the capture and analysis refer to the same build and route, including the chunk hash. Supply known chunk paths or URLs, not source module filenames. |
| Diagnostics do not match            | Recreate them from the same source and build configuration; do not combine unrelated captures.                                                              |
| Browser does not open               | Use `--no-open` and copy the printed loopback URL into a browser on the machine running the CLI.                                                            |

## Reproduce the example

The screenshots are based on two synthetic normalized exports, [before.json](examples/before.json) and [after.json](examples/after.json). With an explorer session already running, import each file in that order, select `/products` on both sides, choose **Uncompressed output** and **All client JS**, then enter these values in **Route evidence** for the target:

**Expected lazy component paths**

```text
ProductGallery, PriceHistoryChart
```

**Observed initial requests**

```text
static/chunks/runtime-a29f.js
static/chunks/framework-b910.js
static/chunks/products-77ce.js
static/chunks/gallery-c92a.js
```

**Components absent from the rendered route**

```text
src/components/ProductGallery.tsx
src/components/PriceHistoryChart.tsx
```

Maintainers can regenerate all seven screenshots from the actual application without using any native build data:

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm docs:screenshots
```

The capture script starts the packaged dashboard with the example fixtures, performs the documented interactions, asserts the size increase and observed eager finding, and writes seven images to `docs/images/`. It writes files only after all checks pass. Set `DOCS_SCREENSHOT_DIR` to an absolute or relative directory to generate a separate review copy. Use the same Chromium version and operating system for the most consistent results. See the [contributing guide](../CONTRIBUTING.md) to submit documentation changes.

## Managed capture history

For routine local development use `next-bundle-explorer analyze`. It invokes the installed native Next.js analyzer with a unique snapshot name, exports the graph into normalized local data, and opens the current build. Add `--capture-only` to save without opening a server. Capture history lives in `.bundle-explorer/captures/` in the selected application, independently of `.next`; the directory has its own gitignore. Treat the saved data as sensitive source metadata.

```sh
pnpm exec next-bundle-explorer analyze
pnpm exec next-bundle-explorer reference set
# Change the application, then capture again.
pnpm exec next-bundle-explorer analyze
pnpm exec next-bundle-explorer history
pnpm exec next-bundle-explorer reference clear
```

Choose Compare builds or routes to use the pinned reference. `reference set <id>` pins a specific saved capture; `serve --capture <id>` opens older captures; repeat `--capture` for a custom comparison. Native `--snapshot` and `list` still work. Captures contain branch, commit and working-tree status when Git is available, analyzer options, a timestamp, Next version and a hash of selected project/workspace configuration files. The fingerprint is advisory: transitive configuration, environment variables and source edits are not all covered. It never contains environment values. No source switching, resetting, or CI build is performed.

## Packages and modules

The Packages tab groups source attribution by installed package (including a version when the pnpm path identifies one); Modules groups by source path. Filter by framework, third-party, application, workspace path or runtime, and inspect a source's largest contributing chunk. Workspace classifications are based on conventional `packages/` and `libs/` paths when manifests are unavailable. Module sizes are the data supplied by the analyzer, not a byte-for-byte allocation of network transfers. Repeated source attribution inside the same Turbopack output is counted once; emitted appearances in distinct outputs count separately. Missing sizes remain unknown. The Chunks tab retains detailed output and comparison inspection.

## Route overview

The Routes tab ranks the current build's routes by the selected size metric and scope. Inspect a route to open its package analysis. Shared size counts assets also listed on another route, using normalized asset paths within the same build. Shared totals are not additive across routes and do not establish browser request timing. Missing size values remain unavailable.

## Interactive treemap

Open Treemap to explore reported module attribution by area. Select a package to see its modules, then select a module to inspect its largest contributing chunk. The legend provides keyboard-accessible alternatives for small tiles. Zero and unavailable sizes are omitted. The largest 100 entries are shown when a view contains more, and the caption indicates the limit. Areas do not represent measured network transfer.

## Optimization opportunities

Opportunities ranks observed eager imports, unverified lazy candidates, shared sources and application sources. Each lead includes its evidence, affected routes and an investigation action. Inspect route opens the source list for the first affected route. The size is reported module attribution (the largest route for shared sources), never a guaranteed saving. Capture again and verify the actual network requests to measure impact.

## Import chains

Expand a module in the chunk inspector and select Explore import chains to follow recorded importers. Select a path to inspect the corresponding chunk when it is listed for the route. Chains are bounded to 12 steps and five paths, and identify cycles and missing graph edges. A chain ending at an unavailable importer does not prove a route entry point or client boundary.

## Source comparisons

In comparison mode, Packages and Modules show size changes using source identities across builds. Renamed chunks can therefore retain a source match. Removed sources are listed separately. Deltas remain unavailable when attribution is missing or partial. These values describe reported module attribution and can differ from emitted file or network sizes.

## Record local browser requests

Start the application locally, then install Playwright and its Chromium browser in the app if they are not already available.

```sh
pnpm add -D playwright
pnpm exec playwright install chromium
pnpm exec next-bundle-explorer trace --url http://127.0.0.1:3000/products --output products-trace.json
```

Open the matching build and route, then paste the trace JSON into **Route evidence**. The trace records same-origin script responses through two seconds after DOMContentLoaded. It uses prefetch headers and available prefetched Flight responses to separate associated background chunks. This is best-effort attribution, and shared chunks or missing response details can make the origin uncertain. Use `--wait 5000` to change the observation window. Requests to other origins are blocked, and query strings, headers and bodies are omitted. The output is a minimal HAR-compatible request list, and an existing output file is never overwritten.

A trace alone cannot establish whether a component rendered. Verify render status separately. Repeat with representative routes and the same wait window when comparing changes.

## Enforce route budgets in CI

Generate a starter file from the latest saved capture after running
`analyze --capture-only`.

```sh
pnpm exec next-bundle-explorer budget init
pnpm exec next-bundle-explorer budget init --capture <id> --headroom 15 --metric gzip --scope all --output budgets-gzip.json
```

The default is a 10% allowance above each complete raw initial measurement. Only
page routes with complete measurements receive absolute limits. Skipped routes
and their reasons are printed to stderr. Existing files are never overwritten.
Review the generated limits before committing them.

To include a per-route growth cap in bytes, add `--max-increase`:

```sh
pnpm exec next-bundle-explorer budget init --max-increase 20000 --output budgets-with-growth.json
pnpm exec next-bundle-explorer report --budget budgets-with-growth.json --capture <current-id> --baseline <main-id>
```

The generated `maxIncrease` is an absolute byte allowance above the selected
baseline for each route. `--headroom` still controls the separate absolute size
limit. Capture main with matching configuration and import or pin it first.
Without a comparable baseline, growth checks are unavailable. Omit
`--max-increase` to generate size limits only.

Save a budget configuration such as `bundle-budgets.json` in the application.

```json
{
  "schemaVersion": 1,
  "rules": [
    { "route": "/", "metric": "raw", "scope": "all", "maxBytes": 500000 },
    { "route": "/products", "metric": "raw", "scope": "initial", "maxIncrease": 20000 }
  ]
}
```

```sh
pnpm exec next-bundle-explorer analyze --capture-only
pnpm exec next-bundle-explorer report --budget bundle-budgets.json --json
```

The report uses the newest local capture and the pinned reference for increase limits. Set `--capture <id>` and `--baseline <id>` to select explicitly. CI needs both captures in the same application history for increase rules. Use an artifact from the reference build or capture the reference in a separate checkout with a shared history directory. Exit codes are 0 for pass, 1 for an exceeded limit, and 2 for invalid configuration or unavailable measurements. Only complete measurements with matching bases can be compared. Build-listed initial candidates remain distinct from observed browser requests.

Each configured limit is evaluated independently. Reports include the actual value, limit,
measurement basis and status for each check. An unavailable baseline never hides a known
absolute breach. Exit code `0` means all checks passed, `1` means at least one confirmed
breach, and `2` means invalid input or unavailable checks without a confirmed breach.

### Retrieve a CI baseline

Install and authenticate GitHub CLI (`gh`) and download from a successful push
workflow that uploaded an artifact containing `baseline.json` at its root.
Export that file with `capture export <id> --output baseline.json`. Use the
exact base commit and workflow filename when importing.

```sh
pnpm exec next-bundle-explorer capture fetch --repo owner/repo --run 123456 \
  --commit FULL_BASE_SHA --workflow bundle-baseline.yml
```

The command verifies the run's push event, success, branch (default `main`),
workflow and commit, then checks the archive's clean commit. It imports the
capture without pinning it. Select the printed ID with `--baseline` or pin it
explicitly. Override `--branch` and `--artifact` when needed. GitHub access
requires permission to read Actions artifacts. Captures contain full graph
data and should only be stored in trusted repositories.

## Dependency versions

The Versions tab lists packages with multiple identified versions in the selected build and scope. Inspect a version to open the package list for one affected route. Version identification depends on analyzer paths such as pnpm's version-qualified store. Unversioned paths are listed separately where a conflict is known. Multiple versions may be intentional, and the reported attribution does not establish duplicate bytes.

## Open source in your editor

Expand a module in the chunk inspector to open its source in VS Code or copy the local path. Project-relative analyzer paths are resolved under the application directory. In a monorepo, set the Turbopack project root explicitly when it differs from the app directory.

```sh
pnpm exec next-bundle-explorer serve --project apps/web --source-root ../..
```

The explorer only creates links for safe relative paths. Paths outside the configured root and generated identifiers are left as plain text. Your browser may ask permission to open VS Code.

## View preferences

Choose System, Light or Dark in the header. The browser remembers the theme, scope, metric, filters and search text for the current origin. Use a consistent port such as `serve --port 4317` to retain settings across CLI runs. Settings stay in browser storage and can be removed by clearing site data for that loopback origin.

## Large analysis graphs

Source groupings and import indexes are reused for immutable routes during a session. Import chains are calculated when opened. The inspector displays at most 100 matching modules at once, and the treemap displays at most 100 groups. Narrow the source filter to inspect entries outside those limits.

## Client boundaries

The Boundaries tab lists client-reference proxies reachable from the selected route when the analyzer reports exact route entries. Select a source to inspect its client chunk. Importers come from recorded graph edges. Exports without this coverage show an unavailable state.

## Discover applications in a monorepo

Run the following from the workspace root to list Next.js applications up to six directories deep.

```sh
pnpm exec next-bundle-explorer apps
pnpm exec next-bundle-explorer apps --json
pnpm exec next-bundle-explorer analyze --project headapps/apps/web --source-root ../../..
```

Discovery reads package manifests and skips dependency, build and hidden directories and symlinks. Each application keeps its own capture history. The listed Next.js version range is declared in the manifest. Analysis validates the installed version.

The Opportunities view incorporates the route evidence entered during the current session. Changing an observation or render status updates the ranking for that build.

## Command help and machine-readable output

Use `next-bundle-explorer <command> --help` to see the options accepted by a command.
Unsupported options fail explicitly. The `history`, `list`, `apps`, and `report` commands
support `--json` for machine-readable stdout. An empty history can be populated with
`next-bundle-explorer analyze --capture-only`.

Regression budgets check capture provenance, application name, Next.js version, analyzer format
and configuration fingerprint. If these differ, the increase is unavailable. Use
`--allow-incompatible-baseline` for an intentional provenance override. Measurement
basis and completeness must still match.

### Choose the opening route

The dashboard opens on `/` when available, then a regular page, a dynamic page, an API route or an internal route. Route selectors group these categories separately. To start on a specific route, pass its exact analyzer path.

```bash
pnpm exec next-bundle-explorer serve --default-route '/products/[id]'
```

The same option works with `analyze`. The route must exist in at least one selected build.

The composition chart also offers a **Ranked chunk list** for keyboard navigation. Each entry identifies its load phase and whether it is flagged. Open an entry to inspect the chunk.

### Capture provenance in workspaces

Managed captures fingerprint selected configuration files in the application, nearest package-manager workspace and Git root. The capture records role-relative file names covered by the fingerprint. Environment files and environment values are excluded. A changed lockfile or relevant configuration can make regression budgets incompatible, so review the capture before overriding the guard.

### Discover applications in a monorepo

`apps` identifies candidates using Nx application metadata, Next.js configuration files and route directories. Explicit Nx libraries are excluded. The output shows the declared Next.js range (including `catalog:`) and the installed version separately when resolvable.

```bash
pnpm exec next-bundle-explorer apps --project .
pnpm exec next-bundle-explorer apps --project . --include-unconfirmed --json
```

Dependency-only packages appear as unconfirmed when requested. An unavailable installed version may mean dependencies have not been installed or are not resolvable from that package.

### Inspect capture identity

Expand **Capture details and comparison settings** to see the application, branch, commit, working-tree state, Next.js version, capture time, pinned status and fingerprint coverage. Comparisons explain recorded configuration differences. The copyable command reopens the selected managed captures and current route from the application directory. Select **Compare builds or routes** to view the reference again.

### Follow an investigation

The dashboard opens on Routes and offers a **Next investigation** action. Use Packages, Modules and Chunks to inspect the selected route. Additional diagnostics contain Opportunities, Treemap, Boundaries and Versions. Opportunity labels distinguish observed evidence, inferred attribution and unverified loading.

### Compare route regressions

Selecting **Compare builds or routes** opens Routes with reference and current totals ranked by the largest comparable increase. Added and removed routes are labelled separately. The basis column and warning explain unavailable changes or missing provenance. Select a route to inspect its modules. These totals describe the selected size metric and scope. Module attribution is available in Packages and Modules.

### Review evidence matches

The route evidence dialog previews matched, unmatched and ambiguous requests. Only unambiguous matches are applied. The summary remains visible after applying evidence. Export sanitized evidence to save the route, optional capture ID, matched asset paths and counts. Unmatched URLs, query strings and raw HAR data are excluded. Review asset paths before sharing.

### Inspect chunk changes

In comparison mode, Chunks provides Added, Removed and Uncertain filters with separately reported known sizes. **Biggest increase** includes confirmed additions. File-only or ambiguous identity matches remain uncertain and should be inspected before treating them as changes.

### Move a managed capture between environments

```bash
pnpm exec next-bundle-explorer capture export <id> --output baseline.json
pnpm exec next-bundle-explorer capture import baseline.json
pnpm exec next-bundle-explorer reference set <id>
```

Run these commands from the application directory, or pass `--project`. Archives contain the full graph and may include proprietary module paths. Store and transfer them securely. Imports validate the schema and capture ID, reject duplicates, and leave the pinned reference unchanged. Export refuses to overwrite an existing file.

### Manage capture retention

```bash
pnpm exec next-bundle-explorer history label <id> "approved baseline"
pnpm exec next-bundle-explorer history prune --keep 10 --json
pnpm exec next-bundle-explorer history prune --keep 10 --apply
pnpm exec next-bundle-explorer history unlabel <id>
```

Pruning defaults to a dry run. The newest retained captures, labelled captures and pinned reference are protected. Damaged metadata is reported in history output and skipped during pruning. Inspect and repair damaged entries manually.

### Attach a local browser trace

Install Playwright Chromium in the application and start its local server. Record a cold navigation against a saved capture using the exact analyzer route. A concrete URL may match a dynamic route.

```bash
pnpm exec playwright install chromium
pnpm exec next-bundle-explorer trace --url http://localhost:3000/products/123 \
  --capture <id> --route '/products/[id]' --wait 2000
pnpm exec next-bundle-explorer serve --capture <id>
```

Open **Route evidence** and select **Use attached trace**. The attachment is stored locally with the capture and contains initial and background-prefetch script paths, the observation window and the blocked-request count. External requests and service workers are blocked, which can make the observation unrepresentative. Query strings, headers and response bodies are not stored. Add `--output trace.json` for a separate sanitized HAR-like file.

### Compare navigation with an interaction

Record a cold navigation followed by an explicit click on a safe local page.

```bash
pnpm exec next-bundle-explorer trace --url http://localhost:3000/products/123 \
  --capture <id> --route '/products/[id]' --click '[data-testid="open-gallery"]' \
  --wait 2000 --after-wait 2000
pnpm exec next-bundle-explorer serve --capture <id>
```

Open **Route evidence**, choose **Use attached trace**, and apply it. In Chunks, select **After interaction** to inspect the later requests alongside their sizes and modules. The initial and background-prefetch evidence remains separate. The dialog also lists unmatched or ambiguous interaction requests when the route graph cannot identify them. You can also paste a trace produced with `--output` or enter verified later chunk paths manually.

![Chunk explorer filtered to the SearchDialog chunk requested after interaction](images/interaction-chunks.png)

The click is executed in a fresh local browser and can change application state. Choose a safe interaction. The selector and query strings are not saved. Requests in the post-click window are time-correlated with the click and may include unrelated asynchronous work; repeat the trace to verify causality. Previously cached or preloaded chunks will not appear as new requests.

### Diagnose setup

```bash
pnpm exec next-bundle-explorer doctor --project . --json
```

Doctor checks the application, installed Next.js version, output permissions and saved history. Browser tracing is optional and appears as information by default. Run `doctor --tracing` to require Playwright and Chromium readiness. Install them with `pnpm add -D playwright` and `pnpm exec playwright install chromium`. The command exits with status 1 when a required check fails.

### Emitted file sizes

When raw or gzip sizes are missing, the CLI looks for matching JavaScript filenames under the application's build directory, such as `.next/static/chunks`. Next's analyzer output may omit these files on a fresh checkout. Run a production build of the same source and configuration before analyzing to make them available. The chunk inspector identifies values measured from local files. Verify that the build and analyzer describe the same source. Gzip uses Node's default gzip settings and represents local compression, not actual HTTP transfer. Older snapshots are never measured against current files. Missing or inaccessible files remain unknown. Managed captures retain the measurements made at capture time.

### Prepare a pull request summary

Use `--format pr` for a collapsible comment with a stable marker suitable for
updating an existing bot comment. Route names remain anonymized unless explicitly
requested.

```sh
pnpm exec next-bundle-explorer summary --format pr --budget bundle-budgets.json --output pr-report.md
```

```bash
pnpm exec next-bundle-explorer summary --capture <id> --baseline <id> \
  --budget bundle-budget.json --output summary.md
```

The Markdown includes route changes, measurement coverage, optional budget checks and up to five lazy-import leads. Route identifiers are anonymized by default. Source names, capture names and filesystem paths are excluded. Use `--include-routes` to disclose sanitized route paths after reviewing them. Omit `--output` to print the report. The output command refuses to overwrite an existing file.

The selected metric and scope default to `raw` and `initial`. Set `--metric gzip` or `--scope all` to change them. A report without a pinned reference or `--baseline` contains current coverage and leads only.

## Next.js compatibility testing

Stable support remains Next.js 16.5.x. A non-blocking GitHub Actions job tests
the latest canary graph export and lazy-import evidence weekly and on relevant
pull requests. Canary results provide early warning and do not establish
production support. Run `pnpm test:canary` after `pnpm build` to reproduce
the check in a temporary example app. It requires registry access.

### Unsupported Next.js versions

The CLI accepts stable 16.5.x releases. Prereleases and other minor versions
require compatibility testing before support is widened. Run `doctor` to see
the installed version and recovery guidance. Canary testing does not change
the package's peer dependency contract.

### Summary route coverage

The summary counts page measurements separately from API, internal and metadata
routes. Unrecognized file-like routes are listed as unclassified. Classification
uses route paths, so review custom route handlers when interpreting coverage.
No non-page route is assumed to have a measured size of zero.

### Command help

Run `next-bundle-explorer <command> --help` for the options and a working
example for that command, such as `next-bundle-explorer budget --help`.

Mistyped flags are checked against the selected command. When a close match
exists, the CLI suggests it and points to command-specific help.

### When no leads appear

A missing lead does not establish that a route is optimal. Check that the
export includes module relationships, record a cold navigation and annotate
rendered components in Route evidence before drawing conclusions.

### Analyzer output

Managed captures preserve Next.js build output and replace its known
interactive-mode hint with the command for reopening the saved results.

### Open the pinned comparison directly

After pinning a capture with `reference set <id>`, run
`analyze --compare-reference` to capture the current source and open comparison
mode. Use `serve --compare-reference` to compare existing captures. The pinned
reference must differ from the latest capture.

### Label captures when analyzing

Give a capture a descriptive name when it is created:

```bash
npx next-bundle-explorer analyze --capture-only --label before-routing-change
```

Labels are stored locally, appear in history, and protect the capture from
`history prune`. Use `history label <id> <label>` or `history unlabel <id>`
to change this later. Labels must be one line, up to 120 characters.

### Track route size over time

```bash
npx next-bundle-explorer trend --route / --metric gzip --scope initial --limit 20 --output trend.html
npx next-bundle-explorer trend --route / --json
```

The optional offline HTML chart includes an accessible data table. Samples are
ordered by capture time and labeled with commits when available. Missing routes,
incomplete measurements and incompatible provenance appear as gaps. Only
samples comparable to the newest complete measurement are plotted. The command
reads at most 100 captures and skips damaged entries with a warning on stderr.
The output file must not already exist. Keep the report local if route names or
commit IDs are sensitive.

### Share project defaults

Place `next-bundle-explorer.config.json` in the application directory, or pass
`--config <file>` relative to `--project`. All fields are optional.

```json
{
  "metric": "gzip",
  "scope": "initial",
  "keep": 20,
  "defaultRoute": "/",
  "budget": "bundle-budgets.json"
}
```

Defaults apply only to commands supporting the corresponding option. Explicit
CLI options take precedence. Unknown keys and invalid values fail with a
configuration error. The file contains settings only and is never executed.

### Dashboard loading

The dashboard initially loads the current build and its reference. Selecting
another build fetches its graph on demand. A status message announces loading
or errors. The local aggregate endpoint remains available for local clients.

To compare serialized payload sizes on a synthetic 20-build fixture, run
`pnpm build && node scripts/benchmark-build-index.mjs` from the source
repository. Results depend on graph size and do not measure browser rendering.

### Investigation overview

The overview names the selected route and summarizes the available browser
evidence. The next investigation links to the strongest lead. An absence of
recorded browser evidence leaves loading unverified.

![Investigation overview with route and evidence status](images/investigation-overview.png)

### Chunk load waterfall

Choose **Load waterfall** to group current-route chunks by observed requests,
build phases, background prefetch and interaction evidence. Select a row to
inspect its chunk. Bar lengths encode the selected size metric on a common
scale. The lane order is conceptual and does not establish request timing.

![Load waterfall with evidence lanes](images/load-waterfall.png)

### Compare chunk changes with a heatmap

Enable **Compare builds or routes**, then choose **Diff heatmap**. Cells show
matched size changes, confirmed additions and removals, and unavailable or
uncertain matches. Select a cell to inspect it. Changes use the selected size
metric and describe whole chunks.

![Chunk change heatmap](images/diff-heatmap.png)

### Treemap exploration

The treemap uses a squarified layout and stable package colors. Select a
package to see its modules, then select a module to inspect its chunk. The
location label and Back button return to packages. The ranked legend provides
a keyboard-friendly alternative for small tiles. Areas represent reported
module attribution and cannot establish transfer size or potential savings.

![Package treemap and ranked legend](images/treemap-exploration.png)

### Persistent chunk inspector

Select a chunk to open the non-modal side inspector. You can continue
selecting chunks and changing the workspace while it is open. Close it with
the close button or Escape. Keyboard focus returns to the original control
when that control remains in the workspace.

![Persistent chunk inspector](images/persistent-inspector.png)

### Historical size charts

Choose **Size history** to chart the selected route across the latest 20
managed captures. Change the metric or scope to update the chart. The table
shows commits and changes between consecutive comparable samples. Missing
routes, incomplete measurements and differing provenance leave gaps. Native
snapshots without managed history cannot show this view.

![Route size history](images/size-history.png)

### Optional 3D package landscape

Choose **3D landscape** to explore the largest 60 positive package attribution
groups. Block height represents reported module bytes. Select a block or use
the keyboard-accessible package list to open package attribution. Rotate view
changes the camera angle. WebGL is optional, and the list remains available
when the renderer cannot start. The Three.js bundle loads only when this view
is opened and is disposed when you leave it.

![Optional package landscape](images/package-landscape.png)

### Symlinked project directories

Capture fingerprints use canonical filesystem paths when locating the app,
workspace and Git root. A project reached through a symlink now has the same
fingerprint as its physical path. Captures created with older versions through
symlinks may need to be recreated before comparing regression budgets.

### Git context with `--project`

Git metadata is read from the selected application, even when the CLI is launched
from another checkout or a Git hook. Repository-specific Git environment
variables are cleared for these read-only commands so they cannot redirect the
capture to the caller's repository. If the selected project is outside Git,
commit and branch metadata remain unavailable.

### Missing production build output

`doctor` warns when the selected output directory lacks production build markers
or static files. `analyze` also warns on stderr when client chunks still lack raw
or gzip sizes after capture. Run `pnpm exec next build` in the app, then analyze
the same source and configuration. Pass `--dist-dir` for a custom output folder.
Warnings do not prevent capture. Existing output may be stale, so verify it
matches the source being analyzed.

## Production build provenance

The default capture runs `next analyze`. If a production output directory exists,
missing analyzer sizes may be filled from its emitted JavaScript. Those files
can belong to an older build. The CLI warns and marks the capture as unverified.

For a linked production build and analyzer snapshot, use

```sh
pnpm exec next-bundle-explorer analyze --build --capture-only
```

This runs `next build --analyze` in the selected application and measures files
from that invocation. Do not run another build in the same output directory at
the same time. It executes your Next.js build and its configuration, so use the
same environment you normally use for production builds. Set `--dist-dir` to
the directory configured by Next.js if it differs from `.next`.

To retain the lighter analysis workflow while excluding unverified file
measurements, use `analyze --require-matching-build --capture-only`. Combine it
with `--build` to collect linked file sizes. Analyzer-provided values remain
available either way. Missing sizes remain unknown and can make budgets
unavailable. The linkage covers the build invocation, not the equivalence of
external services or environment values.

## Growth limits when initializing budgets

Use a fixed allowance such as `budget init --max-increase 10kb`. Units are
case-insensitive. `kb` means 1,000 bytes and `KiB` means 1,024 bytes.
Bare integers remain bytes. Fractional values must resolve to whole bytes.

To derive per-route growth allowances from a saved baseline, use

```sh
pnpm exec next-bundle-explorer budget init --baseline <capture-id> --increase-percent 10
```

The allowance is rounded up from the baseline size. Routes without a complete,
comparable baseline are skipped. Fixed and percentage allowances cannot be
combined. Review generated limits before committing them.

### Investigate a shared regression

Select a reference in **Compare builds or routes**, then open **Routes**. The
regression starting point ranks the largest comparable page increase and its
matched output chunks. Shared output increases list how many pages contain the
same chunk pair. Count each shared chunk once. Route totals overlap and cannot
be added together. Added or uncertain chunks remain available in Chunks.

PR summaries include anonymized shared-output leads. Route names remain
redacted unless you explicitly enable route disclosure.

### Review build provenance

Use `analyze --profile production-ci` to record a short, non-secret build
profile, or set it on `build run --profile production-ci` when reusing a
verified build. A profile is a declaration and does not verify environment
variables. Never put secrets in profile labels.

In **Capture details and comparison settings**, expand **Recorded file
changes** to see changed, added, removed, unchanged and unchecked inputs.
Older captures without file hashes show unchecked coverage. Different declared
profiles block regression checks. A profile recorded on only one side produces
a warning. Configuration and dependency changes remain reviewable unless
strict provenance is enabled. Environment values and transitive configuration
are not collected.

### Repeat browser observations across captures

Add a reusable scenario to `next-bundle-explorer.config.json` in the app.
Use a non-secret local path and selector. The route may contain Next.js
dynamic segments.

```json
{
  "scenarios": {
    "product-details": {
      "route": "/products/[id]",
      "path": "/products/123",
      "wait": 2000,
      "click": "[data-testid=details]",
      "afterWait": 2000
    }
  }
}
```

With the corresponding production app running on loopback, run the same
scenario for each capture:

```bash
pnpm exec next-bundle-explorer trace --scenario product-details \\
  --url http://127.0.0.1:3000 --capture <capture-id>
```

Open the two captures in comparison mode and select the route in **Routes**.
Browser observations show added and removed scripts and encoded response-body
bytes for initial, prefetch and interaction windows separately. They exclude
headers and non-script requests. Missing sizes remain unavailable. Browser
observations are separate from build estimates and can vary with caching and
blocked external requests. Scenario definitions and selectors stay in the local
configuration. Attachments store a name and a fingerprint, not the selector or
concrete URL. A changed definition or observation policy requires a new
comparable pair. Each capture and route keeps its most recent attachment.

### Explain first-load coverage

Expand **First-load measurement coverage** in Bundle composition to inspect each
build's initial, render-dependent, async and unknown chunks. The table shows
known bytes and missing size counts for the selected metric. Observed initial
requests take precedence over a build phase. Unknown phases or incomplete group
coverage make the initial estimate partial. An empty bucket is zero and a
bucket with no known sizes is unavailable.

All listed client JavaScript includes deferred chunks. It can grow while the
initial candidate total falls. Neither value establishes actual browser transfer
without a trace. Route diagnostics totals use their own basis. The CLI summary
includes per-route coverage for initial-scope reports, with route names redacted
by default.

### Pair renamed routes

For a migration, add directional route pairs to the application configuration.

```json
{
  "routePairs": [{ "reference": "/[[...path]]", "current": "/[site]/[locale]/[[...path]]" }]
}
```

The reference is the older build and the current route is the newer build.
Routes, summaries, shared regression leads and growth budgets use the same
mapping. The dashboard labels the reference route and selects it when you open
the current route. Exact paths remain the default. Each side must be unique.
Missing endpoints remain unmatched. A mapping is a developer assertion of
equivalence, so verify that the routes serve comparable content and conditions.
Budget rules still use the current route path. Reversing the selected builds in
the dashboard reverses the mapping.

### Compare a branch in one command

From a Git checkout with the app's dependencies installed, run

```bash
pnpm exec next-bundle-explorer compare --ref main --project apps/web
```

The command resolves the local reference to an exact commit, creates a
temporary detached worktree, installs its locked dependencies and runs
`next build --analyze` there and in the current app. It saves both captures in
the current app's history and opens the dashboard in comparison mode. The
current branch is preserved. Uncommitted changes are included in the current
build. The current app's production output is rebuilt and Next.js build scripts
may update generated files in the current checkout.

Use `--capture-only` to save both captures without starting the dashboard,
or `--no-open` to print its loopback URL. `--profile production-ci` records a
non-secret profile on both captures. Use `--dist-dir` for a custom Next.js
output directory inside the app. Route pairs from the current app's
configuration apply to the comparison.

The reference must already exist locally. Fetch it with Git first if needed.
The worktree must contain the same app path and a pnpm or npm lockfile.
Installations use `pnpm install --frozen-lockfile --ignore-scripts` or
`npm ci --ignore-scripts`. If dependencies require lifecycle scripts, pass
`--allow-scripts` after reviewing the reference. Both Next.js builds execute
project code, so compare trusted references only. The temporary worktree does
not copy untracked files or local environment files. Provide required build
settings through your environment. No environment values are stored in the
capture metadata.

The worktree is removed after the reference capture, including on failure or
interruption. If Git cannot remove it, the error identifies the worktree and
the recovery command. Builds and dependency installation can take time and
consume disk space.

### Guided investigation

The **Next investigation** panel prioritizes observed eager imports, then
comparable route increases, then unverified candidates. Inspect the suggested
import, review the route comparison, or add evidence as directed. **Copy fix
brief** copies the selected finding and its local source paths for a developer
or coding agent. Review the brief before sharing it. A brief is a starting
point for verification and does not promise a byte saving.

### Manage the production server for a trace

For a clean, committed checkout, create and seal the production build, then
capture its verified graph and run a configured scenario.

```sh
pnpm exec next-bundle-explorer build run --profile production
pnpm exec next-bundle-explorer analyze --from-build --capture-only
pnpm exec next-bundle-explorer trace run --capture <id> --scenario product-details
```

The command verifies the saved graph against the sealed output, starts Next.js
on loopback, attaches the sanitized trace and stops the server. Playwright
Chromium must be installed. The scenario path must match its route. External
requests are blocked, and the scenario runs project code locally. Use the
existing `trace --url` command for an already running server or an unsealed
capture. Run from a trusted checkout.

### Attribute a regression to sources

In **Routes**, enable comparison and expand **Package and module regression
attribution**. Choose a grouping and inspect a contributor on its largest
affected route. The ranking uses complete reported source attribution and
shows the maximum increase per route. Shared routes overlap, so the values
cannot be added. Known importers are taken from the supplied graph.

### Search the current build

![Command palette searching for a gallery module](images/command-search.png)

Press **Cmd+K** or **Ctrl+K**, or select **Search**. Search routes, packages,
modules and chunks in the selected build. Use the arrow keys to navigate,
Enter to open a result and Escape to close the dialog. Results retain route
context and are limited to 50. Search stays local.

### Copy a local investigation link

**Copy local link** records the selected captures, routes, view, metric and
open module in a loopback URL. The receiving session must have the same captures
loaded. Links may contain local route and module names. Use capture export/import
to transfer captures separately and review links before sharing.

### Inspect request timing

![Synthetic script requests positioned on a navigation-relative timeline](images/timed-waterfall.png)

Attach a local trace using `trace run` or `trace --url`, then open **Load
waterfall** for the matching capture and route. Timed traces show script request
start and duration from navigation, phase and encoded body size. Unknown
durations remain unknown. Older traces and builds without timing show size
lanes. Timing is local browser evidence and can vary between runs.

### Publish an interactive CI artifact

`summary --capture <id> --baseline <id> --format html --output bundle-report.html`
creates a self-contained, script-free report with expandable route and budget
details. Upload the file with the GitHub Actions artifact action. Routes are
anonymized by default. Use `--include-routes` only when disclosure is appropriate.
The output file must not already exist.

### Investigate duplicate dependencies

![Two versions of an example dependency and their route evidence](images/duplicate-dependencies.png)

**Versions** lists known installed versions, the routes where they overlap,
and available importer paths. Use the suggested `pnpm why` command to
investigate dependency ownership. Multiple versions can be intentional and
their attributed sizes do not establish deduplication savings.

### Recommend limits from history

`budget recommend --limit 10 --headroom 10 --metric gzip` previews a JSON
recommendation using the highest complete comparable value in recent captures.
At least three comparable samples are required per page. Review the suggested
rules before copying them into a budget file. The command never changes an
existing budget. Use `--output` to create a new recommendation file.

### Compare client boundaries

![Client boundary changes between synthetic builds](images/boundary-comparison.png)

In comparison mode, **Boundaries** shows added, removed and changed client
references and their recorded importer changes. Missing graph coverage makes
the comparison unavailable. A graph reference alone does not establish a
browser request or rendering.

### Run an optional browser lab

With Playwright Chromium installed and a local production server running,
`lab --url http://127.0.0.1:3000/ --runs 3 --wait 2000` prints JSON samples
and median, minimum and maximum values. Each run uses a fresh browser context.
Only same-origin requests are allowed. FCP, observed LCP and long-task
blocking time describe this local observation window. These values depend on
the machine and page activity and are not field metrics or an INP measurement.
Use `--output` to save a new local file.

### Validate compatibility

`doctor` checks the installed Next.js support range and local prerequisites.
Use `doctor --analyzer` to export and parse the latest analyzer snapshot,
including route and chunk counts. This invokes the installed Next.js CLI.
Use `doctor --tracing` to check optional Chromium readiness. Both checks can
be combined with `--json` for automation. A successful parse validates the
available snapshot and does not guarantee that its build is current.

When reopening a link, the explorer loads the referenced captures on demand
from the current server's index. Captures absent from that index and temporary
browser imports cannot be restored by a link.

### Follow the next investigation

![Suggested next action for a synthetic route](images/guided-investigation.png)

The next-action panel links to the strongest available lead. Its evidence label
distinguishes observed requests from build-based candidates. **Copy fix brief**
copies a local investigation summary for a developer to review.

Regenerate the investigation images from synthetic fixtures after installing
Playwright Chromium.

```sh
pnpm exec playwright install chromium
pnpm docs:roadmap-screenshots
```

Set `DOCS_SCREENSHOT_DIR` to write the images to a different directory.
