import { baselineCompatibility } from './baseline-compatibility.js';
import type { Build, Metric, RouteTotal, Scope } from './bundle.js';
import { comparableTotals, routeTotals } from './totals.js';

export interface TrendPoint {
  readonly id: string;
  readonly commit: string | null;
  readonly createdAt: string;
  readonly measurement: RouteTotal | null;
  readonly bytes: number | null;
  readonly excluded: string | null;
}
export interface RouteTrend {
  readonly route: string;
  readonly metric: Metric;
  readonly scope: Scope;
  readonly points: readonly TrendPoint[];
}

/** Compare history to the newest complete sample, retaining gaps and provenance. */
export function routeTrend(
  builds: readonly Build[],
  route: string,
  metric: Metric,
  scope: Scope,
): RouteTrend {
  const samples = builds.map((build) => {
    if (!build.capture) throw new Error('Trend samples require managed capture metadata.');
    const match = build.routes.find((item) => item.path === route);
    return {
      build,
      capture: build.capture,
      measurement: match ? routeTotals(match, metric, scope) : null,
    };
  });
  const anchor = samples.findLast(
    (sample) => sample.measurement?.exact && sample.measurement.size !== null,
  );
  const points = samples.map(({ build, capture, measurement }): TrendPoint => {
    const excluded = !measurement
      ? 'Route absent.'
      : !measurement.exact || measurement.size === null
        ? 'Measurement incomplete.'
        : !anchor?.measurement
          ? 'No complete reference sample.'
          : !baselineCompatibility(build, anchor.build).compatible
            ? 'Capture provenance differs.'
            : !comparableTotals(measurement, anchor.measurement)
              ? 'Measurement basis differs.'
              : null;
    return {
      id: capture.id,
      commit: capture.commit,
      createdAt: capture.createdAt,
      measurement,
      bytes: excluded ? null : (measurement?.size ?? null),
      excluded,
    };
  });
  return { route, metric, scope, points };
}
