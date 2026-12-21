export const COMMAND_OPTIONS = {
  build: ['project', 'dist-dir', 'profile'],
  ci: ['project', 'app', 'budget', 'revision', 'dry-run'],
  compare: [
    'project',
    'ref',
    'dist-dir',
    'profile',
    'allow-scripts',
    'capture-only',
    'source-root',
    'default-route',
    'port',
    'no-open',
  ],
  analyze: [
    'project',
    'dist-dir',
    'capture-only',
    'build',
    'require-matching-build',
    'from-build',
    'profile',
    'label',
    'compare-reference',
    'source-root',
    'default-route',
    'port',
    'no-open',
  ],
  serve: [
    'project',
    'dist-dir',
    'compare-reference',
    'snapshot',
    'capture',
    'route',
    'diagnostics',
    'source-root',
    'default-route',
    'port',
    'no-open',
  ],
  list: ['project', 'dist-dir', 'json'],
  history: ['project', 'json', 'keep', 'apply'],
  capture: [
    'project',
    'output',
    'repo',
    'run',
    'commit',
    'workflow',
    'branch',
    'artifact',
    'baseline-wait',
  ],
  apps: ['project', 'json', 'include-unconfirmed'],
  reference: ['project'],
  doctor: ['project', 'dist-dir', 'json', 'tracing', 'analyzer'],
  summary: [
    'project',
    'capture',
    'baseline',
    'no-reference',
    'budget',
    'output',
    'metric',
    'scope',
    'include-routes',
    'format',
  ],
  lab: ['project', 'url', 'runs', 'wait', 'output'],
  trace: [
    'project',
    'dist-dir',
    'url',
    'output',
    'wait',
    'capture',
    'route',
    'click',
    'after-wait',
    'scenario',
  ],
  budget: [
    'limit',
    'project',
    'capture',
    'output',
    'headroom',
    'max-increase',
    'increase-percent',
    'baseline',
    'metric',
    'scope',
  ],
  trend: ['project', 'route', 'metric', 'scope', 'limit', 'output', 'json'],
  report: [
    'project',
    'budget',
    'capture',
    'baseline',
    'allow-incompatible-baseline',
    'strict-provenance',
    'json',
  ],
} as const;
export type Command = keyof typeof COMMAND_OPTIONS;
export function isCommand(value: string): value is Command {
  return Object.hasOwn(COMMAND_OPTIONS, value);
}

/** Check explicitly supplied options, ignoring parser defaults. */
export function validateCommandOptions(command: Command, supplied: readonly string[]): void {
  const allowed: readonly string[] = [...COMMAND_OPTIONS[command], 'config', 'help', 'version'];
  for (const option of supplied)
    if (!allowed.includes(option))
      throw new Error(
        '--' + option + ' is not supported by ' + command + '. Use ' + command + ' --help.',
      );
}

const EXAMPLES: Record<Command, string> = {
  build: 'build run --profile production-ci',
  ci: 'ci init --project . --app apps/web --budget bundle-budgets.json --revision <sha> --dry-run',
  compare: 'compare --ref main --project apps/web',
  analyze: 'analyze --project apps/web --capture-only',
  serve: 'serve --capture <id> --no-open',
  list: 'list --json',
  history: 'history prune --keep 10',
  capture: 'capture export <id> --output baseline.json',
  apps: 'apps --project . --json',
  reference: 'reference set <id>',
  doctor: 'doctor --json',
  summary: 'summary --format pr --output report.md',
  lab: 'lab --url http://127.0.0.1:3000/ --runs 3',
  trace: 'trace --url http://127.0.0.1:3000/ --output trace.json',
  budget: 'budget init --headroom 10 --max-increase 20000',
  trend: 'trend --route / --output trend.html',
  report: 'report --budget bundle-budgets.json --json',
};

export function commandHelp(command: Command): string {
  const subcommands: Partial<Record<Command, string>> = {
    build: ' run',
    ci: ' init',
    reference: ' [set [id]|clear]',
    history: ' [prune|label <id> <label>|unlabel <id>]',
    budget: ' init',
    capture: ' <export <id>|import <file>|fetch>',
    trace: ' [run]',
  };
  return (
    'Usage: next-bundle-explorer ' +
    command +
    (subcommands[command] ?? '') +
    ' [options]\nOptions: ' +
    [...COMMAND_OPTIONS[command], 'config', 'help', 'version']
      .map((name) => '--' + name)
      .join(', ') +
    '\nExample: next-bundle-explorer ' +
    EXAMPLES[command]
  );
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++)
      next.push(
        Math.min(
          (next[j] ?? 0) + 1,
          (row[j + 1] ?? 0) + 1,
          (row[j] ?? 0) + (a[i] === b[j] ? 0 : 1),
        ),
      );
    row = next;
  }
  return row[b.length] ?? Infinity;
}

/** Replace Node's positional-argument advice for misspelled options. */
export function cliErrorMessage(error: unknown, args: readonly string[]): string {
  if (
    !(error instanceof Error) ||
    !('code' in error) ||
    error.code !== 'ERR_PARSE_ARGS_UNKNOWN_OPTION'
  )
    return error instanceof Error ? error.message : String(error);
  const option = /Unknown option '([^']+)'/.exec(error.message)?.[1];
  if (!option) return 'Unknown option. Use --help.';
  const command = args[0] && isCommand(args[0]) ? args[0] : 'serve';
  const name = option.replace(/^-+/, '');
  const candidates = [...COMMAND_OPTIONS[command], 'config', 'help', 'version']
    .map((candidate) => ({ candidate, distance: distance(name, candidate) }))
    .toSorted((a, b) => a.distance - b.distance);
  const best = candidates[0];
  const suggestion = best && best.distance <= 3 ? ' Did you mean --' + best.candidate + '?' : '';
  return 'Unknown option ' + option + '.' + suggestion + ' Use ' + command + ' --help.';
}
