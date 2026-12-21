import { readFile } from 'node:fs/promises';

export const CI_CONTRACT_VERSION = 1;
export const BUDGET_SCHEMA_VERSION = 1;

export async function producerVersion() {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  return manifest.version;
}

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const version = (value) => typeof value === 'string' && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(value);
const integer = (value) => Number.isSafeInteger(value);

/** Validate the untrusted artifact before a privileged workflow renders it. */
export function validateCiBudget(value, expectedProducer) {
  if (!object(value) || value.schemaVersion !== BUDGET_SCHEMA_VERSION)
    throw new Error(
      'Unsupported budget schema version. Pin capture and publisher to the same explorer revision.',
    );
  if (!object(value.ciContract) || value.ciContract.version !== CI_CONTRACT_VERSION)
    throw new Error(
      'Unsupported or missing CI contract. Upgrade the capture action and publisher together.',
    );
  if (
    !version(value.ciContract.producerVersion) ||
    (expectedProducer && value.ciContract.producerVersion !== expectedProducer)
  )
    throw new Error(
      'CI producer version mismatch. Pin capture and publisher to the same explorer revision.',
    );
  if (!Array.isArray(value.results) || value.results.length > 500)
    throw new Error('Invalid budget results.');
  for (const result of value.results) {
    if (
      !object(result) ||
      !/^B[0-9]{3,6}$/.test(result.routeId ?? '') ||
      !object(result.rule) ||
      typeof result.rule.route !== 'string' ||
      !Array.isArray(result.checks) ||
      result.checks.length > 2
    )
      throw new Error('Invalid budget result.');
    for (const check of result.checks) {
      if (
        !object(check) ||
        !['absolute', 'increase'].includes(check.kind) ||
        !['pass', 'exceeded', 'unavailable'].includes(check.status) ||
        !integer(check.limit) ||
        check.limit < 0 ||
        (check.actual !== null && !integer(check.actual))
      )
        throw new Error('Invalid budget check.');
    }
  }
  return value;
}

export function createCiBudget(report, producer) {
  const artifact = {
    ...report,
    ciContract: { version: CI_CONTRACT_VERSION, producerVersion: producer },
  };
  return validateCiBudget(artifact, producer);
}
