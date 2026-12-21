import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeRoutePairs, type RoutePair } from '../../domain/route-pairs.js';
import { decodeTraceScenarios, type TraceScenario } from '../../domain/trace-scenario.js';
import { isMetric, isScope } from '../../domain/budget.js';
import type { Metric, Scope } from '../../domain/bundle.js';

export interface ProjectConfig {
  readonly metric?: Metric;
  readonly scope?: Scope;
  readonly keep?: number;
  readonly defaultRoute?: string;
  readonly budget?: string;
  readonly routePairs?: readonly RoutePair[];
  readonly scenarios?: Readonly<Record<string, TraceScenario>>;
}

export function decodeProjectConfig(input: unknown): ProjectConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('Project configuration must be a JSON object.');
  const value = input as Record<string, unknown>;
  const keys = ['metric', 'scope', 'keep', 'defaultRoute', 'budget', 'scenarios', 'routePairs'];
  for (const key of Object.keys(value))
    if (!keys.includes(key)) throw new Error('Unknown configuration key: ' + key);
  if (value.metric !== undefined && !isMetric(value.metric))
    throw new Error('Invalid config metric.');
  if (value.scope !== undefined && !isScope(value.scope)) throw new Error('Invalid config scope.');
  if (value.keep !== undefined && (!Number.isSafeInteger(value.keep) || Number(value.keep) < 1))
    throw new Error('Config keep must be a positive integer.');
  if (
    value.defaultRoute !== undefined &&
    (typeof value.defaultRoute !== 'string' || !value.defaultRoute.startsWith('/'))
  )
    throw new Error('Config defaultRoute must start with /.');
  if (value.budget !== undefined && (typeof value.budget !== 'string' || !value.budget.trim()))
    throw new Error('Config budget must be a nonempty path.');
  if (value.routePairs !== undefined) decodeRoutePairs(value.routePairs);
  if (value.scenarios !== undefined) decodeTraceScenarios(value.scenarios);
  return value as ProjectConfig;
}

export async function loadProjectConfig(
  project: string,
  explicit?: string,
): Promise<ProjectConfig> {
  const path = resolve(project, explicit ?? 'next-bundle-explorer.config.json');
  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch (error) {
    if (
      !explicit &&
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    )
      return {};
    throw new Error('Cannot read project configuration ' + path + ': ' + String(error), {
      cause: error,
    });
  }
  try {
    return decodeProjectConfig(JSON.parse(content));
  } catch (error) {
    throw new Error('Invalid project configuration ' + path + ': ' + String(error), {
      cause: error,
    });
  }
}
