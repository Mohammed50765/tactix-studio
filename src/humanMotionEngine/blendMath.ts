/**
 * Pure helper to advance weighted cross-fade blend values toward one active clip
 * (usable in unit tests without Babylon runtime).
 */
export function computeNormalizedBlendWeights(
  currentWeights: Record<string, number>,
  clipNames: string[],
  targetClipName: string | null,
  dtSec: number,
  blendDurationSec: number
): Record<string, number> {
  const next: Record<string, number> = {};
  if (clipNames.length === 0) return next;

  const rate = blendDurationSec <= 0.001 ? 1 : Math.min(1, dtSec / blendDurationSec);
  let sum = 0;

  for (const name of clipNames) {
    const prev = currentWeights[name] ?? 0;
    const goal = name === targetClipName ? 1 : 0;
    const updated = prev + (goal - prev) * rate;
    const clamped = updated < 0.005 && goal === 0 ? 0 : Math.max(0, Math.min(1, updated));
    next[name] = clamped;
    sum += clamped;
  }

  if (sum > 0.0001) {
    for (const name of clipNames) {
      next[name] = (next[name] ?? 0) / sum;
    }
  } else if (targetClipName && clipNames.includes(targetClipName)) {
    next[targetClipName] = 1;
  }

  return next;
}
