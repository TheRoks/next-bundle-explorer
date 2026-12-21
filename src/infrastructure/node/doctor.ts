import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { errorMessage } from '../formats/json.js';
import { fileHistory } from './history.js';
import { resolveNext } from './next.js';
import { inspectBuildOutput } from './build-diagnostics.js';
import { resolveChromium } from './trace.js';

export interface DoctorCheck {
  readonly stage: 'project' | 'next' | 'output' | 'build' | 'history' | 'playwright';
  readonly status: 'ok' | 'info' | 'warning' | 'error';
  readonly detail: string;
  readonly recovery?: string;
}

async function writableAncestor(path: string): Promise<void> {
  let current = path;
  for (;;) {
    try {
      if (!(await stat(current)).isDirectory()) throw new Error('Output path is not a directory.');
      await access(current, constants.W_OK);
      return;
    } catch (error) {
      if (
        typeof error !== 'object' ||
        error === null ||
        !('code' in error) ||
        error.code !== 'ENOENT' ||
        dirname(current) === current
      )
        throw error;
      current = dirname(current);
    }
  }
}

/** Inspect local prerequisites without modifying the project or starting a browser. */
export async function diagnose(
  project: string,
  distDir: string,
  tracing = false,
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];
  try {
    if (!(await stat(project)).isDirectory()) throw new Error('Project is not a directory.');
    await access(project, constants.R_OK);
    checks.push({ stage: 'project', status: 'ok', detail: 'Project directory is readable.' });
  } catch (error) {
    checks.push({
      stage: 'project',
      status: 'error',
      detail: errorMessage(error),
      recovery: 'Run apps --project <workspace> and select an existing application.',
    });
    return checks;
  }
  try {
    const next = resolveNext(project);
    checks.push({ stage: 'next', status: 'ok', detail: 'Next.js ' + next.version });
  } catch (error) {
    checks.push({
      stage: 'next',
      status: 'error',
      detail: errorMessage(error),
      recovery:
        'Check the installed Next.js version against the compatibility guide, then run doctor again.',
    });
  }
  for (const [name, path] of [
    ['analyzer output', resolve(project, distDir)],
    ['capture history', resolve(project, '.bundle-explorer')],
  ] as const) {
    try {
      await writableAncestor(path);
      checks.push({ stage: 'output', status: 'ok', detail: name + ' is writable.' });
    } catch (error) {
      checks.push({
        stage: 'output',
        status: 'error',
        detail: name + ': ' + errorMessage(error),
        recovery: 'Check directory permissions or choose a writable project/output directory.',
      });
    }
  }
  try {
    const output = await inspectBuildOutput(project, distDir);
    const ready = output.buildId && output.staticFiles;
    checks.push({
      stage: 'build',
      status: ready ? 'ok' : 'warning',
      detail: ready
        ? 'Production build markers and static output are present. Verify they match the source being analyzed.'
        : 'No complete production build output found. Missing analyzer sizes may remain unavailable.',
      ...(!ready
        ? {
            recovery:
              'Run pnpm exec next build in the selected app, then analyze the same source. Set --dist-dir for a custom output directory.',
          }
        : {}),
    });
  } catch (error) {
    checks.push({
      stage: 'build',
      status: 'warning',
      detail: 'Cannot inspect production build output: ' + errorMessage(error),
      recovery: 'Check the output directory and its permissions.',
    });
  }
  try {
    const history = fileHistory(project);
    const issues = await history.issues();
    const reference = await history.reference();
    if (reference) await history.load(reference);
    checks.push({
      stage: 'history',
      status: issues.length ? 'warning' : 'ok',
      detail: issues.length ? issues.length + ' damaged metadata entries.' : 'History is readable.',
      ...(issues.length ? { recovery: 'Run history --json to inspect damaged entries.' } : {}),
    });
  } catch (error) {
    checks.push({
      stage: 'history',
      status: 'warning',
      detail: errorMessage(error),
      recovery: 'Inspect history and the pinned reference before capturing again.',
    });
  }
  if (!tracing) {
    checks.push({
      stage: 'playwright',
      status: 'info',
      detail: 'Browser tracing is optional. Run doctor --tracing to check readiness.',
    });
  } else {
    try {
      const chromium = await resolveChromium(project);
      await access(chromium.executablePath(), constants.X_OK);
      checks.push({
        stage: 'playwright',
        status: 'ok',
        detail: 'Chromium executable is available.',
      });
    } catch (error) {
      checks.push({
        stage: 'playwright',
        status: 'error',
        detail: 'Browser tracing is unavailable: ' + errorMessage(error),
        recovery: 'Install playwright and run pnpm exec playwright install chromium.',
      });
    }
  }
  return checks;
}
