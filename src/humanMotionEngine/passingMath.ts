import { BALL_RADIUS_M, clampToPitchBounds } from './locomotionMath';
import { MAYDAN_3D_PITCH_BOUNDS, PassLoftType, PitchZoneBounds } from './types';

export interface BallisticPassInput {
  fromX: number;
  fromZ: number;
  targetX?: number;
  targetZ?: number;
  receiver?: {
    x: number;
    z: number;
    vx: number;
    vz: number;
  } | null;
  passLoftType?: PassLoftType;
  desiredApexM?: number;
  explicitPowerMps?: number;
  explicitLoftMps?: number;
  explicitCurveSpin?: number;
  bounds?: PitchZoneBounds;
}

export interface BallisticPassSolution {
  targetX: number;
  targetZ: number;
  powerMps: number;
  loftMps: number;
  curveSpin: number;
  flightDurationSec: number;
  estimatedApexM: number;
  passLoftType: PassLoftType;
}

const GRAVITY_MPS2 = 9.81;
const AIR_DRAG_COEFF = 0.22;
const TURF_DRAG_COEFF = 1.55;
const MAX_RECEIVER_SPEED_MPS = 12;
const MAX_PASS_POWER_MPS = 30;
const MAX_PASS_LOFT_MPS = 12;
const MAX_PASS_CURVE_SPIN = 8;
const MAX_PASS_APEX_M = 6.4;
const PASS_LOFT_TYPES = new Set<PassLoftType>([
  'ground-short',
  'ground-medium',
  'ground-long',
  'one-touch',
  'through-ball',
  'wall-pass',
  'loft-chip',
  'loft-medium',
  'loft-switch',
  'loft-through',
  'loft-cross',
  'loft-high',
]);

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampFinite(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function resolveSafePitchBounds(bounds?: PitchZoneBounds): PitchZoneBounds {
  if (
    !bounds ||
    !Number.isFinite(bounds.halfWidthM) ||
    !Number.isFinite(bounds.halfLengthM) ||
    bounds.halfWidthM <= 0 ||
    bounds.halfLengthM <= 0
  ) {
    return MAYDAN_3D_PITCH_BOUNDS;
  }
  return {
    halfWidthM: clampFinite(bounds.halfWidthM, 1, 60),
    halfLengthM: clampFinite(bounds.halfLengthM, 1, 90),
  };
}

function defaultApexForType(type: PassLoftType, distM: number): number {
  switch (type) {
    case 'ground-short':
    case 'one-touch':
    case 'wall-pass':
      return 0.14;
    case 'ground-medium':
    case 'through-ball':
      return 0.16;
    case 'ground-long':
      return 0.24;
    case 'loft-chip':
      return Math.max(1.35, Math.min(2.6, 1.15 + distM * 0.08));
    case 'loft-medium':
      return Math.max(1.9, Math.min(3.4, 1.45 + distM * 0.08));
    case 'loft-through':
      return Math.max(2.2, Math.min(3.8, 1.65 + distM * 0.075));
    case 'loft-switch':
      return Math.max(2.9, Math.min(5.4, 1.9 + distM * 0.095));
    case 'loft-cross':
      return Math.max(2.5, Math.min(4.4, 1.75 + distM * 0.085));
    case 'loft-high':
      return Math.max(3.8, Math.min(6.4, 2.4 + distM * 0.1));
  }
}

export function isLoftedPassType(type?: PassLoftType): boolean {
  if (typeof type !== 'string' || !PASS_LOFT_TYPES.has(type)) return false;
  return type.startsWith('loft-');
}

/**
 * Closed-form + drag-compensated 3D ballistic pass solver supporting ground passes,
 * one-touch layoffs, weighted through-balls, lofted chips, cross-field switches, and
 * penalty-area crosses with dynamic moving-receiver lead targeting.
 */
export function solveBallisticPass(input: BallisticPassInput): BallisticPassSolution {
  const bounds = resolveSafePitchBounds(input.bounds);
  const from = clampToPitchBounds(
    finiteOr(input.fromX, 0),
    finiteOr(input.fromZ, -3.28),
    bounds
  );
  const rawReceiver = input.receiver;
  const receiver = rawReceiver &&
    Number.isFinite(rawReceiver.x) &&
    Number.isFinite(rawReceiver.z) &&
    Number.isFinite(rawReceiver.vx) &&
    Number.isFinite(rawReceiver.vz)
      ? {
          ...clampToPitchBounds(rawReceiver.x, rawReceiver.z, bounds),
          vx: clampFinite(rawReceiver.vx, -MAX_RECEIVER_SPEED_MPS, MAX_RECEIVER_SPEED_MPS),
          vz: clampFinite(rawReceiver.vz, -MAX_RECEIVER_SPEED_MPS, MAX_RECEIVER_SPEED_MPS),
        }
      : null;
  const safeExplicitLoftMps =
    input.explicitLoftMps !== undefined && Number.isFinite(input.explicitLoftMps)
      ? clampFinite(input.explicitLoftMps, 0, MAX_PASS_LOFT_MPS)
      : undefined;
  const rawPassLoftType = input.passLoftType;
  const passLoftType: PassLoftType = PASS_LOFT_TYPES.has(rawPassLoftType as PassLoftType)
    ? (rawPassLoftType as PassLoftType)
    : safeExplicitLoftMps !== undefined && safeExplicitLoftMps > 2.0
      ? 'loft-medium'
      : 'ground-medium';

  const rawTargetX = finiteOr(input.targetX, receiver?.x ?? from.x);
  const rawTargetZ = finiteOr(input.targetZ, receiver?.z ?? from.z + 8);
  const baseTarget = clampToPitchBounds(rawTargetX, rawTargetZ, bounds);
  const baseTargetX = baseTarget.x;
  const baseTargetZ = baseTarget.z;
  const initialDist = Math.hypot(baseTargetX - from.x, baseTargetZ - from.z);

  const requestedApexM = finiteOr(input.desiredApexM, defaultApexForType(passLoftType, initialDist));
  const apexM = clampFinite(requestedApexM, 0.14, MAX_PASS_APEX_M);
  const lofted = isLoftedPassType(passLoftType) || (input.desiredApexM !== undefined && Number.isFinite(input.desiredApexM) && input.desiredApexM > 0.65);

  let loftMps = safeExplicitLoftMps ?? 0.22;
  let estFlightSec = Math.max(0.25, Math.min(1.6, initialDist / 13.5));

  if (lofted) {
    const netRiseM = Math.max(0.45, apexM - BALL_RADIUS_M);
    loftMps = input.explicitLoftMps ?? Math.sqrt(2 * GRAVITY_MPS2 * netRiseM);
    const tUp = loftMps / GRAVITY_MPS2;
    // Return to comfortable foot/thigh trap height (~0.32m)
    const dropFromApexM = Math.max(0.2, apexM - 0.32);
    const tDown = Math.sqrt((2 * dropFromApexM) / GRAVITY_MPS2);
    estFlightSec = Math.max(0.35, tUp + tDown);
  } else {
    loftMps =
      input.explicitLoftMps ??
      (passLoftType === 'ground-long' ? 0.55 : passLoftType === 'ground-medium' ? 0.25 : 0.14);
  }

  // Moving-receiver lead prediction (2 fixed-point passes for accurate intercept convergence)
  let leadX = baseTargetX;
  let leadZ = baseTargetZ;
  if (receiver) {
    const leadWeight =
      passLoftType === 'through-ball' || passLoftType === 'loft-through'
        ? 0.92
        : passLoftType === 'one-touch' || passLoftType === 'wall-pass'
          ? 0.68
          : 0.78;
    for (let iter = 0; iter < 2; iter++) {
      const clamped = clampToPitchBounds(
        receiver.x + receiver.vx * estFlightSec * leadWeight,
        receiver.z + receiver.vz * estFlightSec * leadWeight,
        bounds
      );
      leadX = clamped.x;
      leadZ = clamped.z;
      if (!lofted) {
        const d = Math.hypot(leadX - input.fromX, leadZ - input.fromZ);
        const speedGuess =
          passLoftType === 'ground-long' ? 18.5 : passLoftType === 'one-touch' ? 13.5 : 14.5;
        estFlightSec = Math.max(0.22, Math.min(1.5, d / speedGuess));
      }
    }
  } else {
    const clamped = clampToPitchBounds(baseTargetX, baseTargetZ, bounds);
    leadX = clamped.x;
    leadZ = clamped.z;
  }

  const finalDist = Math.max(1.0, Math.hypot(leadX - from.x, leadZ - from.z));

  const hasExplicitPower = input.explicitPowerMps !== undefined && Number.isFinite(input.explicitPowerMps);
  let powerMps = hasExplicitPower
    ? clampFinite(input.explicitPowerMps!, 0, MAX_PASS_POWER_MPS)
    : 13.5;
  if (!hasExplicitPower) {
    if (lofted) {
      // Exact exponential air-drag distance integral: D = v0 * (1 - e^{-k T}) / k
      const dragFactor = (1 - Math.exp(-AIR_DRAG_COEFF * estFlightSec)) / AIR_DRAG_COEFF;
      powerMps = Math.max(7.2, Math.min(27.5, finalDist / Math.max(0.25, dragFactor)));
    } else {
      // Ground pass rolls under turf drag: choose snappy speed with safe residual arrival energy (~3.5-5 m/s)
      const arrivalResidual = passLoftType === 'through-ball' ? 2.4 : 4.2;
      const neededStartSpeed = finalDist * TURF_DRAG_COEFF * 0.72 + arrivalResidual;
      const minFloor =
        passLoftType === 'ground-short' || passLoftType === 'one-touch' ? 9.5 : 12.0;
      powerMps = Math.max(minFloor, Math.min(24.5, neededStartSpeed));
    }
  }

  const hasExplicitCurveSpin = input.explicitCurveSpin !== undefined && Number.isFinite(input.explicitCurveSpin);
  let curveSpin = hasExplicitCurveSpin
    ? clampFinite(input.explicitCurveSpin!, -MAX_PASS_CURVE_SPIN, MAX_PASS_CURVE_SPIN)
    : 0;
  if (!hasExplicitCurveSpin) {
    if (passLoftType === 'loft-cross') {
      curveSpin = from.x >= 0 ? -3.4 : 3.4;
    } else if (passLoftType === 'loft-switch') {
      curveSpin = from.x >= 0 ? -2.1 : 2.1;
    }
  }

  return {
    targetX: leadX,
    targetZ: leadZ,
    powerMps: Number(clampFinite(finiteOr(powerMps, 13.5), 0, MAX_PASS_POWER_MPS).toFixed(2)),
    loftMps: Number(clampFinite(finiteOr(loftMps, 0.22), 0, MAX_PASS_LOFT_MPS).toFixed(2)),
    curveSpin: Number(clampFinite(finiteOr(curveSpin, 0), -MAX_PASS_CURVE_SPIN, MAX_PASS_CURVE_SPIN).toFixed(2)),
    flightDurationSec: Number(clampFinite(finiteOr(estFlightSec, 0.25), 0.22, 3).toFixed(2)),
    estimatedApexM: Number(clampFinite(BALL_RADIUS_M + (clampFinite(finiteOr(loftMps, 0.22), 0, MAX_PASS_LOFT_MPS) ** 2) / (2 * GRAVITY_MPS2), BALL_RADIUS_M, MAX_PASS_APEX_M + BALL_RADIUS_M).toFixed(2)),
    passLoftType,
  };
}
