import type { HistoryStore } from './history.js';

export interface RetentionPlan {
  readonly remove: readonly string[];
  readonly protected: readonly string[];
  readonly issues: readonly { id: string; reason: string }[];
}

/** Keep the newest captures, all labelled captures and the pinned reference. */
export async function planRetention(history: HistoryStore, keep: number): Promise<RetentionPlan> {
  if (!Number.isSafeInteger(keep) || keep < 1)
    throw new Error('Retention keep must be at least 1.');
  const [entries, reference, issues] = await Promise.all([
    history.list(),
    history.reference(),
    history.issues(),
  ]);
  const protectedIds = entries
    .filter((entry, index) => index < keep || entry.id === reference || entry.label)
    .map((entry) => entry.id);
  const protectedSet = new Set(protectedIds);
  return {
    remove: entries.filter((entry) => !protectedSet.has(entry.id)).map((entry) => entry.id),
    protected: protectedIds,
    issues,
  };
}

export async function pruneHistory(
  history: HistoryStore,
  keep: number,
  apply: boolean,
): Promise<RetentionPlan> {
  const plan = await planRetention(history, keep);
  if (apply) for (const id of plan.remove) await history.remove(id);
  return plan;
}
