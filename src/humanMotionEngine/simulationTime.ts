/**
 * Shared guards for simulation clocks.
 *
 * Invalid deltas must never poison simulation state. Each subsystem chooses its own
 * catch-up ceiling and minimum step so timeline playback and animation scrubbing retain
 * long-step behavior while frame-based solvers stay bounded.
 */
export const DEFAULT_MAX_SIMULATION_DELTA_SEC = 0.05;
export const FIXED_SIM_DT_SEC = 1 / 60;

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

/**
 * Advances a clamped fixed-timestep accumulator and returns how many deterministic
 * `fixedDtSec` substeps to execute this frame plus the leftover remainder.
 */
export function consumeFixedTimestepAccumulator(
  currentAccumulatorSec: number,
  deltaSec: number,
  fixedDtSec = FIXED_SIM_DT_SEC,
  maxAccumSec = 0.25
): { steps: number; nextAccumulatorSec: number } {
  const safeDt = sanitizeSimulationDeltaSeconds(deltaSec);
  const safeFixed = fixedDtSec > 1e-6 && Number.isFinite(fixedDtSec) ? fixedDtSec : FIXED_SIM_DT_SEC;
  const baseAcc = Number.isFinite(currentAccumulatorSec) ? Math.max(0, currentAccumulatorSec) : 0;
  const nextAcc = Math.min(maxAccumSec, baseAcc + safeDt);
  const steps = Math.floor((nextAcc + 1e-9) / safeFixed);
  const remaining = Math.max(0, nextAcc - steps * safeFixed);
  return { steps, nextAccumulatorSec: remaining };
}

