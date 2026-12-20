import { copyFile, chmod } from 'node:fs/promises';
for (const name of ['index.html', 'styles.css', 'icon.svg']) {
  await copyFile(
    new URL('../ui/' + name, import.meta.url),
    new URL('../dist/ui/' + name, import.meta.url),
  );
}
await chmod(new URL('../dist/bin/next-bundle-explorer.js', import.meta.url), 0o755);
