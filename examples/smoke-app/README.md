# Smoke application

Use this minimal app to verify server-to-client lazy import detection. From the package root, run `pnpm pack`, then from this example:

```sh
pnpm install
pnpm add -D ../../next-bundle-explorer-0.3.0.tgz
pnpm capture --snapshot before
pnpm explore --snapshot before
```

On / the widget is dynamically imported by a server component and is not rendered unless SHOW_WIDGET=yes. On /insurance it is directly imported and rendered. Look for LazyWidget in the render-dependent group for /. The generated graph alone does not establish a browser request.

For a second capture, replace app/page.js with a home page that omits the Widget import entirely, then run `pnpm capture --snapshot after` and `pnpm explore --snapshot before --snapshot after`.

The fixture combines App Router pages, a dynamic route and a Pages Router route. The home and product routes use a conditional dynamic import while the insurance and legacy routes import the same component directly. The compatibility smoke test exports the real Next.js graph and checks route coverage and lazy evidence.
