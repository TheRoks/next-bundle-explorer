export interface TraceScenario {
  readonly route: string;
  readonly path: string;
  readonly wait?: number;
  readonly click?: string;
  readonly afterWait?: number;
}

const label = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const path = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.startsWith('/') &&
  !value.startsWith('//') &&
  !/[?#\\\r\n]/.test(value);
const duration = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 30000;

/** Validate reusable local scenarios before launching a browser. */
export function decodeTraceScenarios(input: unknown): Readonly<Record<string, TraceScenario>> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Config scenarios must be an object.');
  for (const [name, raw] of Object.entries(input)) {
    if (!label.test(name) || !raw || typeof raw !== 'object' || Array.isArray(raw))
      throw new Error('Invalid trace scenario name or definition.');
    const scenario = raw as Record<string, unknown>;
    if (
      Object.keys(scenario).some(
        (key) => !['route', 'path', 'wait', 'click', 'afterWait'].includes(key),
      ) ||
      !path(scenario.route) ||
      !path(scenario.path) ||
      (scenario.wait !== undefined && !duration(scenario.wait)) ||
      (scenario.click !== undefined &&
        (typeof scenario.click !== 'string' ||
          !scenario.click.trim() ||
          scenario.click.length > 500)) ||
      (scenario.afterWait !== undefined && (!scenario.click || !duration(scenario.afterWait)))
    )
      throw new Error(
        'Invalid trace scenario ' + name + '. Use local paths and windows from 0 to 30000 ms.',
      );
  }
  return input as Readonly<Record<string, TraceScenario>>;
}
