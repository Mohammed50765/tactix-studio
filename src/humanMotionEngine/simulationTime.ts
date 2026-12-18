/**
 * Shared guards for simulation clocks.
 *
 * Invalid browser-frame deltas must never poison locomotion, animation, inverse kinematics,
 * ball physics, or timeline state. Large deltas are bounded to avoid giant catch-up steps.
 */
export const DEFAULT_MAX_SIMULATION_DELTA_SEC = 0.05;

export function sanitizeSimulationDeltaSeconds(
  dtSec: number,
  maxDeltaSec = DEFAULT_MAX_SIMULATION_DELTA_SEC
): number {
  if (!Number.isFinite(dtSec) || dtSec <= 1e-6) return 0;
  const safeMax =
    Number.isFinite(maxDeltaSec) && maxDeltaSec >= 0.001
      ? maxDeltaSec
      : DEFAULT_MAX_SIMULATION_DELTA_SEC;
  return Math.max(0.001, Math.min(safeMax, dtSec));
}

export function clampFiniteTimeSeconds(timeSec: number, durationSec: number): number {
  const safeDuration = Number.isFinite(durationSec) ? Math.max(0, durationSec) : 0;
  if (!Number.isFinite(timeSec)) return 0;
  return Math.max(0, Math.min(safeDuration, timeSec));
}
