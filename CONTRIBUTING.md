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

The CLI is a local developer tool. Do not add analytics, external asset requests or a non-loopback listener. Follow the evidence distinctions documented in the README when changing rankings or classifications.
