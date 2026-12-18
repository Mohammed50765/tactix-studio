/**
 * Shared guards for simulation clocks.
 *
 * Invalid deltas must never poison simulation state. Each subsystem chooses its own
 * catch-up ceiling and minimum step so timeline playback and animation scrubbing retain
 * long-step behavior while frame-based solvers stay bounded.
 */
export const DEFAULT_MAX_SIMULATION_DELTA_SEC = 0.05;

export function sanitizeSimulationDeltaSeconds(
  dtSec: number,
  maxDeltaSec = Number.POSITIVE_INFINITY,
  minDeltaSec = 0
): number {
  if (!Number.isFinite(dtSec) || dtSec <= 1e-6) return 0;
  const safeMax =
    Number.isFinite(maxDeltaSec) && maxDeltaSec >= 0
      ? maxDeltaSec
      : Number.POSITIVE_INFINITY;
  const safeMin =
    Number.isFinite(minDeltaSec) && minDeltaSec >= 0
      ? Math.min(minDeltaSec, safeMax)
      : 0;
  return Math.max(safeMin, Math.min(safeMax, dtSec));
}

export function clampFiniteTimeSeconds(timeSec: number, durationSec: number): number {
  const safeDuration = Number.isFinite(durationSec) ? Math.max(0, durationSec) : 0;
  if (!Number.isFinite(timeSec)) return 0;
  return Math.max(0, Math.min(safeDuration, timeSec));
}
