import { EVIDENCE_STRENGTH, type Chunk, type Suspect, type RenderStatus } from './bundle.js';
import { firstLoad, phaseOf } from './assets.js';

export function findSuspects(
  chunk: Chunk,
  evidence: Readonly<Record<string, RenderStatus>> = {},
  pattern = '',
): Suspect[] {
  if (!firstLoad(chunk) && chunk.phase !== 'render') return [];
  const results = new Map<string, Suspect>();
  const all = String(pattern)
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  for (const module of chunk.modules) {
    const match = all.some(
      (p) => module.path.toLowerCase().includes(p) || module.component.toLowerCase().includes(p),
    );
    const recorded = Object.hasOwn(evidence, module.path) ? evidence[module.path] : undefined;
    const rendered = typeof recorded === 'boolean' ? recorded : module.rendered;
    if (rendered === true || module.lazy === false || (!module.lazy && !match)) continue;
    const strength =
      chunk.observed && rendered === false && module.lazy
        ? EVIDENCE_STRENGTH.observed
        : rendered === false && firstLoad(chunk)
          ? EVIDENCE_STRENGTH.absent
          : EVIDENCE_STRENGTH.candidate;
    const existing = results.get(module.path);
    if (!existing || strength > existing.strength)
      results.set(module.path, { module, rendered, strength, phase: phaseOf(chunk) });
  }
  return [...results.values()].toSorted(
    (a, b) => b.strength - a.strength || (b.module.size ?? -1) - (a.module.size ?? -1),
  );
}
