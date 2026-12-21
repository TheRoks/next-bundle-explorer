export const COMMAND_OPTIONS = {
  analyze: [
    'project',
    'dist-dir',
    'capture-only',
    'source-root',
    'default-route',
    'port',
    'no-open',
  ],
  serve: [
    'project',
    'dist-dir',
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
  capture: ['project', 'output', 'repo', 'run', 'commit', 'workflow', 'branch', 'artifact'],
  apps: ['project', 'json', 'include-unconfirmed'],
  reference: ['project'],
  doctor: ['project', 'dist-dir', 'json'],
  summary: [
    'project',
    'capture',
    'baseline',
    'budget',
    'output',
    'metric',
    'scope',
    'include-routes',
    'format',
  ],
  trace: ['project', 'url', 'output', 'wait', 'capture', 'route', 'click', 'after-wait'],
  budget: ['project', 'capture', 'output', 'headroom', 'metric', 'scope'],
  report: ['project', 'budget', 'capture', 'baseline', 'allow-incompatible-baseline', 'json'],
} as const;
export type Command = keyof typeof COMMAND_OPTIONS;
export function isCommand(value: string): value is Command {
  return Object.hasOwn(COMMAND_OPTIONS, value);
}

/** Check explicitly supplied options, ignoring parser defaults. */
export function validateCommandOptions(command: Command, supplied: readonly string[]): void {
  const allowed: readonly string[] = [...COMMAND_OPTIONS[command], 'help', 'version'];
  for (const option of supplied)
    if (!allowed.includes(option))
      throw new Error(
        '--' + option + ' is not supported by ' + command + '. Use ' + command + ' --help.',
      );
}

export function commandHelp(command: Command): string {
  return (
    'Usage: next-bundle-explorer ' +
    command +
    (command === 'reference'
      ? ' [set [id]|clear]'
      : command === 'history'
        ? ' [prune|label <id> <label>|unlabel <id>]'
        : command === 'budget'
          ? ' init'
          : command === 'capture'
            ? ' <export <id>|import <file>>'
            : '') +
    ' [options]\nOptions: ' +
    [...COMMAND_OPTIONS[command], 'help', 'version'].map((name) => '--' + name).join(', ')
  );
}
