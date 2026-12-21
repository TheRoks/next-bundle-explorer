# Bundle Explorer example lab

A small, local Next.js App Router application with intentional loading scenarios. The lab uses synthetic content and makes no external requests.

![Example lab before opening the gallery](../../docs/images/example-navigation.png)

![Example lab after opening the gallery](../../docs/images/example-interaction.png)

## Run from the repository root

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir examples/smoke-app install --ignore-workspace --lockfile=false
node dist/bin/next-bundle-explorer.js analyze --project examples/smoke-app --capture-only
pnpm --dir examples/smoke-app build
pnpm --dir examples/smoke-app start
```

The analyzer and production build must use the same source and configuration. Run the analyzer again after building if the output filenames differ. Next.js serves the production app at `http://localhost:3000`. Use a second terminal for the commands below.

```sh
node dist/bin/next-bundle-explorer.js trace --project examples/smoke-app \
  --url http://localhost:3000/ --capture <id> --route / \
  --click '[data-testid="open-gallery"]' --wait 2000 --after-wait 1000
node dist/bin/next-bundle-explorer.js serve --project examples/smoke-app --capture <id>
```

Replace `<id>` with the ID printed by `analyze` or listed by `history`. Open **Route evidence**, choose **Use attached trace**, and apply it. In **Chunks**, select **After interaction** to inspect the gallery. Use the same origin and build for each observation.

## What to investigate

| Route                | Scenario                                                                      |
| -------------------- | ----------------------------------------------------------------------------- |
| `/`                  | Conditional server import, click-to-load gallery and a prefetched route link. |
| `/insurance`         | Direct import of the shared widget.                                           |
| `/products/featured` | Dynamic App Router route with a conditional import.                           |
| `/prefetch`          | Target of the home page's explicitly prefetched link.                         |
| `/legacy`            | Pages Router comparison.                                                      |

The initial browser trace can include background prefetch. Classification uses available request signals and Flight references, so review the result. A post-click request is time-correlated with the click and may include other asynchronous work.

To compare builds, capture once, change a component import, and capture again. Pin the first capture with `reference set <id> --project examples/smoke-app`. Restart the production server after rebuilding and record another trace for the new capture. Use the dashboard's **Compare builds or routes** mode.

## Regenerate the lab screenshots

Install Chromium with `pnpm exec playwright install chromium`, then run `pnpm docs:example-screenshots` from the repository root. The script builds a temporary copy, verifies the click and writes both screenshots to `docs/images/`. This requires network access to install the example dependencies.

## Compatibility checks

From the repository root, `pnpm test:integration 16.5.3` copies this fixture into a temporary directory, installs dependencies, runs the native analyzer and checks the exported routes and lazy-import evidence. The CI matrix also exercises the supported lower version.
