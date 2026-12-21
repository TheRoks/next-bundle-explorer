export interface LabSample {
  readonly fcpMs: number | null;
  readonly lcpMs: number | null;
  /** Sum of long-task time above 50 ms during the observation window. */
  readonly longTaskBlockingMs: number | null;
}
export interface LabMetricSummary {
  readonly median: number | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly measured: number;
}

/** Preserve unsupported metrics and expose spread across independent runs. */
export function summarizeLab(
  samples: readonly LabSample[],
): Record<keyof LabSample, LabMetricSummary> {
  const summarize = (key: keyof LabSample): LabMetricSummary => {
    const values = samples
      .flatMap((sample) => (sample[key] === null ? [] : [sample[key]]))
      .toSorted((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    const high = values[middle];
    const low = values[middle - 1];
    return {
      median: high === undefined ? null : values.length % 2 ? high : ((low ?? high) + high) / 2,
      min: values[0] ?? null,
      max: values.at(-1) ?? null,
      measured: values.length,
    };
  };
  return {
    fcpMs: summarize('fcpMs'),
    lcpMs: summarize('lcpMs'),
    longTaskBlockingMs: summarize('longTaskBlockingMs'),
  };
}
