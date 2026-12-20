# Next.js Bundle Explorer

[![CI](https://github.com/TheRoks/next-bundle-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/TheRoks/next-bundle-explorer/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An installable developer CLI for Next.js 16.5.x applications using Turbopack. It replays the official Next.js analyzer's saved snapshots and serves a local interactive dashboard for comparing routes, builds, chunk contents and suspect lazy component imports.

## Requirements

- Node.js 22.12+ (tested with Node.js 24)
- Next.js 16.5.x installed in the application
- Turbopack analyzer snapshots captured by Next.js

The package has no runtime dependencies other than the application's Next.js installation. It runs outside the application and requires no Next.js configuration changes or production instrumentation.

## Install from a local package

The package is not yet published to npm. Build an installable tarball:

```sh
git clone https://github.com/TheRoks/next-bundle-explorer.git
cd next-bundle-explorer
pnpm install --frozen-lockfile
pnpm pack
```

From your Next.js application:

```sh
pnpm add -D /absolute/path/next-bundle-explorer-0.3.0.tgz
```

For local development, build the source first with `pnpm build`, then use `pnpm add -D /absolute/path/to/next-bundle-explorer`. Use an absolute path to the package or tarball in a monorepo. The CLI resolves Next.js from the application directory, so run from the app (or use `--project`).

## Capture and explore

Next.js owns the capture step. Give before/after captures distinct names.

```sh
pnpm exec next analyze --output --snapshot before
pnpm exec next-bundle-explorer
```

The explorer discovers retained snapshots in `.next/diagnostics/analyze/history/history.json`, exports them using the app's own `next analyze export` command, and automatically loads the two most recent snapshots into the dashboard (or the only available snapshot on both sides). No manual JSONL export is needed.

After changing your application, capture again and run the CLI:

```sh
pnpm exec next analyze --output --snapshot after
pnpm exec next-bundle-explorer --snapshot before --snapshot after
```

The CLI prints a loopback URL and opens your default browser. Stop it with Ctrl+C. Rerun after creating a new snapshot. You can compare two routes within one snapshot using the route selectors.

Add optional scripts to your Next.js app's package.json:

```json
{
  "scripts": {
    "analyze:capture": "next analyze --output",
    "analyze:explore": "next-bundle-explorer",
    "analyze:list": "next-bundle-explorer list"
  }
}
```

Then run `pnpm analyze:capture --snapshot before` and `pnpm analyze:explore`.

## Commands

| Command                          | Behavior                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------- |
| `next-bundle-explorer` / `serve` | Load recent saved snapshots and start the dashboard                                 |
| `next-bundle-explorer list`      | List retained snapshot names, versions, dates and route counts                      |
| `--snapshot NAME`                | Select explicit snapshots, baseline first and target last (repeatable)              |
| `--project DIR`                  | Resolve Next.js and snapshots from a specific app, useful from an Nx workspace root |
| `--dist-dir DIR`                 | Read custom build output directory, relative to app or absolute                     |
| `--route /path`                  | Restrict exported route records (the analyzer still exports the whole module graph) |
| `--diagnostics FILE`             | Merge matching route-bundle-stats.json with exactly one selected snapshot           |
| `--port 4001`                    | Use a particular local port (default: dynamically selected)                         |
| `--no-open`                      | Print URL only                                                                      |
| `--help`                         | Show help                                                                           |

Example for an Nx monorepo:

```sh
pnpm --filter my-next-app exec next analyze --output --snapshot before
pnpm --filter my-next-app exec next-bundle-explorer --snapshot before
```

For a custom distDir: `pnpm exec next-bundle-explorer --project apps/my-app --dist-dir .next-custom`.

## Dashboard

- Compare named builds or routes, including hashed chunks matched by unambiguous module sets.
- Inspect chunk group types, module membership, source attribution and direct importers.
- Search module paths and filenames, filter by load phase or suspects, and sort by size or delta.
- Inspect lazy imports across Next.js server/client module variants. The parser follows indexed asynchronous targets through actual same-source synchronous edges and limits import evidence to route-reachable modules when the route has typed roots.
- Focus on expected lazy component paths using comma-separated fragments in **Route evidence**.
- Paste a cold-navigation HAR (or initial chunk URLs) and identify components absent from the render. The ranking distinguishes observed eager loads, build-listed candidates, and render-dependent candidates. You can set render status in the module inspector.
- Import additional Next.js graph JSONL (including gzip), matching route diagnostics, Webpack client stats or normalized Explorer JSON through the UI.

### Interpreting results

The official graph describes attributed bytes and emitted output groups. Bootstrap membership is build evidence, and render-dependent membership can be needed during first rendering or later. A dynamically imported module in an emitted output needs a matching cold-navigation observation and evidence that it is absent from the render before it can be considered an observed eager suspect. Chunk sizes are not estimates of achievable savings. The compressed attribution metric is not observed transfer or gzip file size.

If available, merge `.next/diagnostics/route-bundle-stats.json` from the exact same source, build configuration and matching chunk paths. The CLI requires explicit selection for the merge so that it does not silently attach a current build's diagnostics to historical captures.

The CLI binds only to 127.0.0.1, serves only its packaged UI and the selected normalized snapshots, and checks the request origin/host. It makes no external network requests. Additional browser imports and annotations live in the current page; reload clears them. Saved Next.js snapshots remain on disk.

## Development

```sh
pnpm install
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm test:integration 16.5.3
pnpm pack
```

Tests cover domain invariants, malformed inputs, graph reachability, Webpack compatibility, route-scoped evidence, snapshot selection, architecture boundaries, the HTTP server, and browser interactions. The integration recipe in `examples/smoke-app/` reproduces the Next.js 16.5.3 scenario.

## Next.js compatibility

The supported range is `>=16.5.0 <16.6.0`. The CLI uses the installed Next.js executable and exported graph v1 rather than decoding private analyzer binary files. See the [official Next.js analyze CLI documentation](https://nextjs.org/docs/app/api-reference/cli/next#next-analyze-options). The installed graph schema is at `next/analyze/graph-v1.schema.json`.

## Architecture

The explorer is organized around an immutable bundle-analysis domain. The CLI and dashboard are two delivery mechanisms for the same model.

```text
bin/                  CLI composition root
ui/                   Browser composition root and view components
  components/         Summary, chart, table, inspector, suspects
src/
  domain/             Bundle, route, chunk, module and evidence model;
                      comparison, attribution totals and suspect rules
  application/        Snapshot-source port, load-builds use case,
                      session aggregate and comparison read models
  infrastructure/
    formats/          JSON/JSONL, Turbopack, Webpack, diagnostics and HAR adapters
    node/             Next.js process adapter, loopback HTTP and browser launcher
test/                 Unit, architecture and browser regression tests
examples/smoke-app/   Synthetic Next.js App Router application
```

Dependency direction is inward: the domain has no framework, filesystem, network or browser dependency; the application depends only on the domain; adapters translate external data into the normalized model. See [docs/architecture.md](docs/architecture.md) for invariants, extension points and testing practices.

The package uses strict TypeScript with separate environment-specific compiler configurations. The lightweight dashboard is bundled with esbuild at build time; there are no added runtime packages. Only compiled JavaScript and static assets are packaged. No user snapshots or application data are included.

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and the [changelog](CHANGELOG.md). Released under the [MIT license](LICENSE).
