import { createHash } from 'node:crypto';
import type { TraceScenario } from '../../domain/trace-scenario.js';

/** The digest detects changed instructions without storing selectors or concrete URLs in traces. */
export function scenarioFingerprint(scenario: TraceScenario): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        scenario.route,
        scenario.path,
        scenario.wait ?? 2000,
        scenario.click ?? null,
        scenario.afterWait ?? 2000,
      ]),
    )
    .digest('hex');
}
