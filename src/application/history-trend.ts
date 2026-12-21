import type { HistoryStore } from './history.js';
import type { Build, Metric, Scope } from '../domain/bundle.js';
import { routeTrend, type RouteTrend } from '../domain/route-trend.js';

/** Read a bounded history on demand. Damaged captures do not hide healthy ones. */
export async function historyTrend(
  history: HistoryStore,
  route: string,
  metric: Metric,
  scope: Scope,
  limit = 20,
): Promise<RouteTrend> {
  const entries = (await history.list()).slice(0, Math.min(100, Math.max(1, limit))).toReversed();
  const builds: Build[] = [];
  for (const entry of entries) {
    try {
      builds.push((await history.load(entry.id)).build);
    } catch {
      /* A damaged capture is reported by history --json. */
    }
  }
  return routeTrend(builds, route, metric, scope);
}
