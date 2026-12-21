# Next.js Bundle Explorer

[![CI](https://github.com/TheRoks/next-bundle-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/TheRoks/next-bundle-explorer/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A local, installable CLI for understanding the client JavaScript in your Next.js App Router application. Compare routes and builds using the official Turbopack analyzer snapshots, inspect chunk contents and import relationships, and investigate lazy components that may be loaded earlier than expected.

[Usage guide](docs/usage.md) · [Design system](docs/design-system.md) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Release guide](docs/releasing.md) · [PR visual evidence](docs/pr-artifacts.md) · [GitHub Action](docs/github-action.md) · [CI integration](docs/ci.md) · [Roadmap](docs/roadmap.md)

[![Bundle Explorer dashboard comparing two builds and highlighting lazy-import suspects using synthetic data](https://raw.githubusercontent.com/TheRoks/next-bundle-explorer/main/docs/images/dashboard.png)](docs/usage.md)

_Synthetic example showing a build comparison and route-specific evidence. See the [illustrated usage guide](docs/usage.md) to reproduce it._

## Why Bundle Explorer?

A bundle graph shows which modules belong to output groups, but that does not necessarily reveal when the browser requests them. Bundle Explorer combines build data with route-specific observations, so you can prioritize potential performance issues without treating every dynamic import as a confirmed regression.

- Compare named builds or routes, including hashed chunks matched by unambiguous module sets.
- Visualize bundle composition and inspect size changes, phase, module membership and direct importers.
- Filter initial-load candidates, search chunk and module paths, and rank suspect lazy imports.
- Combine analyzer evidence with cold-navigation, background-prefetch and post-interaction traces, plus verified render status.
- Import Next.js graph JSONL (including gzip), matching route diagnostics, Webpack client stats or normalized Explorer JSON.
- Keep analysis local: no accounts, analytics or uploads required.

## Quick start

**Requirements:** Node.js 22.12+, Next.js 16.5.x and Turbopack analyzer snapshots. No Next.js configuration changes or production instrumentation are required.

Install from npm in your Next.js application:

```sh
pnpm add -D next-bundle-explorer
# or npm install --save-dev next-bundle-explorer
```

To build from source, see the [usage guide](docs/usage.md#1-install-the-cli).

Capture the current build and open the explorer:

```sh
pnpm exec next-bundle-explorer analyze
```

Pin a reference with `pnpm exec next-bundle-explorer reference set`, make a change, and run `analyze` again. Choose **Compare builds or routes** in the dashboard. Captures are saved locally in the application's gitignored `.bundle-explorer/` directory. Use `history` to list captures. Native snapshot workflows remain available:

Capture a baseline using the official analyzer, make your application change, and capture the target:

```sh
pnpm exec next analyze --output --snapshot before
# Make your application change.
pnpm exec next analyze --output --snapshot after
pnpm exec next-bundle-explorer --snapshot before --snapshot after
```

Your browser opens in **Inspect build** mode for the newest selected snapshot. Choose **Compare builds or routes** to explicitly compare a reference and current build, or two routes in the same build. Use **Route evidence** to add observations from a cold navigation and the **Chunk explorer** to inspect individual modules.

Run `pnpm exec next-bundle-explorer list` to see retained snapshots or `pnpm exec next-bundle-explorer` to automatically load the two most recent ones. Stop the local server with `Ctrl+C`.

**[Read the usage guide →](docs/usage.md)** for screenshots, a complete example, import formats, CLI options, monorepo support, evidence interpretation and troubleshooting.

## Compatibility and privacy

The supported Next.js range is `>=16.5.0 <16.6.0`. The CLI uses your application's installed Next.js executable and exported graph v1 rather than decoding private analyzer binary files. See the [official Next.js analyze CLI documentation](https://nextjs.org/docs/app/api-reference/cli/next#next-analyze-options). The installed graph schema is at `next/analyze/graph-v1.schema.json`.

Build-listed and render-dependent output groups are evidence, not proof of initial network requests. Attributed compressed bytes are not measured transfer sizes, and the containing chunk size of a suspect is not a potential savings estimate. See [Understanding the evidence](docs/usage.md#understand-the-evidence) before drawing conclusions.

The CLI binds only to `127.0.0.1`, serves its packaged UI and selected normalized snapshots, and checks the request origin and host. It makes no external network requests. Browser imports and annotations live in the current page; reload clears them. Managed captures and explicitly attached local traces remain on disk.

See the [upgrade guide](docs/upgrading.md) for capture compatibility and pnpm release-age policies.

## Development

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm test:integration 16.5.3
pnpm format:check
pnpm pack
```

The project uses strict TypeScript and a dependency-free runtime. The immutable bundle-analysis domain is shared by the CLI and dashboard. Environment-specific adapters handle external formats, processes and browser interactions. See the [architecture guide](docs/architecture.md) for boundaries, invariants and extension points.

The tests cover domain invariants, parser compatibility, malformed inputs, graph reachability, route evidence, snapshot selection, architecture boundaries, the local HTTP server and browser interactions. The integration recipe in `examples/smoke-app/` reproduces the Next.js 16.5.3 scenario.

Regenerate documentation screenshots from synthetic data with `pnpm docs:screenshots` after installing Chromium. The [example application](examples/smoke-app/README.md) demonstrates real Next.js routes and lazy loading.

## Contributing and license

Issues and pull requests are welcome. Read the [contributing guide](CONTRIBUTING.md) before submitting changes and the [security policy](SECURITY.md) for vulnerability reporting. This project is released under the [MIT license](LICENSE).

## AI agent skills

Install the bundled skills with pnpm or APM. See the [agent skills guide](docs/agent-skills.md).
