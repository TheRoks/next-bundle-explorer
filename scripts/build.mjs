import { execFileSync } from 'node:child_process';
import { rm, copyFile, chmod } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const root = fileURLToPath(new URL('../', import.meta.url));
await rm(new URL('../dist/', import.meta.url), { recursive: true, force: true });
const compiler = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));
for (const config of ['tsconfig.core.json', 'tsconfig.browser.json', 'tsconfig.build.json']) {
  execFileSync(process.execPath, [compiler, '-p', config], { cwd: root, stdio: 'inherit' });
}
await build({
  entryPoints: ['ui/app.ts'],
  outfile: 'dist/ui/app.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2023',
  sourcemap: true,
  absWorkingDir: root,
  plugins: [
    {
      name: 'optional-landscape',
      setup(plugin) {
        plugin.onResolve({ filter: /landscape-scene\.js$/ }, () => ({
          path: './landscape-scene.js',
          external: true,
        }));
      },
    },
  ],
});
// Keep WebGL and Three.js out of the initial dashboard bundle.
await build({
  entryPoints: ['ui/landscape-scene.ts'],
  outfile: 'dist/ui/landscape-scene.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2023',
  sourcemap: true,
  absWorkingDir: root,
});
for (const name of ['index.html', 'styles.css', 'icon.svg'])
  await copyFile(
    new URL('../ui/' + name, import.meta.url),
    new URL('../dist/ui/' + name, import.meta.url),
  );
for (const name of ['bundle-baseline.yml', 'bundle-pr.yml', 'bundle-comment.yml']) {
  const { mkdir } = await import('node:fs/promises');
  await mkdir(new URL('../dist/examples/github-actions/', import.meta.url), { recursive: true });
  await copyFile(
    new URL('../examples/github-actions/' + name, import.meta.url),
    new URL('../dist/examples/github-actions/' + name, import.meta.url),
  );
}
await chmod(new URL('../dist/bin/next-bundle-explorer.js', import.meta.url), 0o755);
