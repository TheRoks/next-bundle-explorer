import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const workflows = ['bundle-baseline.yml', 'bundle-pr.yml', 'bundle-comment.yml'] as const;
const pins: Readonly<Record<string, string>> = {
  'actions/checkout@v7': 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
  'pnpm/action-setup@v6': 'pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115',
  'actions/setup-node@v7': 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
  'actions/upload-artifact@v4': 'actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02',
  'actions/download-artifact@v4':
    'actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093',
};

export interface CiSetupOptions {
  readonly app: string;
  readonly budget: string;
  readonly revision: string;
}
function safeRelative(value: string): boolean {
  return (
    value === '.' ||
    /^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/.test(value)
  );
}

/** Render reviewed templates with immutable action revisions. */
export function renderCiTemplate(template: string, options: CiSetupOptions): string {
  if (
    !safeRelative(options.app) ||
    !safeRelative(options.budget) ||
    options.budget === '.' ||
    !/^[a-f0-9]{40}$/.test(options.revision)
  )
    throw new Error(
      'Provide safe relative app and budget paths and a reviewed 40-character explorer SHA.',
    );
  let result = template;
  for (const [tag, pin] of Object.entries(pins)) result = result.replaceAll(tag, pin);
  return result
    .replaceAll(
      'TheRoks/next-bundle-explorer@main # Replace with a reviewed full SHA',
      'TheRoks/next-bundle-explorer@' + options.revision,
    )
    .replaceAll('${{ vars.EXPLORER_REVISION }}', options.revision)
    .replace('          project: .', '          project: ' + JSON.stringify(options.app))
    .replace(
      '          budget: bundle-budgets.json',
      '          budget: ' + JSON.stringify(options.budget),
    )
    .replace('      - name: Capture main', '      - name: Capture main')
    .replace(
      '        run: pnpm exec next-bundle-explorer analyze --capture-only',
      '        env:\n          APP: ' +
        JSON.stringify(options.app) +
        '\n        run: pnpm --dir "$APP" exec next-bundle-explorer analyze --build --require-matching-build --capture-only',
    )
    .replace(
      '        run: |\n          ID=',
      '        env:\n          APP: ' +
        JSON.stringify(options.app) +
        '\n        run: |\n          ID=',
    )
    .replaceAll(
      'pnpm exec next-bundle-explorer history',
      'pnpm --dir "$APP" exec next-bundle-explorer history',
    )
    .replaceAll(
      'pnpm exec next-bundle-explorer capture export',
      'pnpm --dir "$APP" exec next-bundle-explorer capture export',
    );
}

export async function setupCi(root: string, options: CiSetupOptions, dryRun: boolean) {
  const directory = resolve(root, '.github/workflows');
  const files = await Promise.all(
    workflows.map(async (name) => ({
      name,
      content: renderCiTemplate(
        await readFile(
          new URL('../../../examples/github-actions/' + name, import.meta.url),
          'utf8',
        ),
        options,
      ),
    })),
  );
  if (!dryRun) {
    await mkdir(directory, { recursive: true });
    // Preflight all destinations so an existing workflow cannot cause a partial overwrite.
    const { access } = await import('node:fs/promises');
    for (const file of files) {
      try {
        await access(join(directory, file.name));
        throw new Error('Workflow already exists: ' + file.name);
      } catch (error) {
        if (!(
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'ENOENT'
        ))
          throw error;
      }
    }
    for (const file of files)
      await writeFile(join(directory, file.name), file.content, { flag: 'wx' });
  }
  return files;
}
