# Contributing

Issues and pull requests are welcome. Use Node.js 24 and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
pnpm format:check
pnpm pack
```

For changes in the Next.js adapter, also run the real snapshot integration test:

```sh
pnpm test:integration 16.5.3
```

Keep the public CLI compatible with 16.5.x, use strict TypeScript, and add tests for bug fixes. Do not include proprietary source paths, analyzer output, HAR files, credentials or other sensitive project data in issues, fixtures, or pull requests. Use the synthetic smoke app for reproductions.

The CLI is a local developer tool. Do not add analytics, external asset requests or a non-loopback listener. Follow the evidence distinctions documented in the [usage guide](docs/usage.md#understand-the-evidence) when changing rankings or classifications.

## Documentation and screenshots

The [usage guide](docs/usage.md) uses actual dashboard screenshots created from the synthetic fixtures in `docs/examples/`. When a change affects the UI or workflow, update the guide and regenerate the screenshots:

```sh
pnpm exec playwright install chromium
pnpm docs:screenshots
```

The script builds the package, starts the local server, exercises the dashboard with the fixtures, and saves PNGs to `docs/images/`. Review the generated screenshots and commit them alongside the relevant documentation changes. Never use real application snapshots or HAR captures for public documentation.

## Releases

For user-facing fixes and features, run `pnpm release` and commit the generated changeset with your PR. The release PR is generated automatically after merge; merging that release PR triggers the verified npm publication. See the [release guide](docs/releasing.md).
