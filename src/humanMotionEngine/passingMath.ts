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
  if (!type) return false;
  return type.startsWith('loft-');
}

/**
 * Closed-form + drag-compensated 3D ballistic pass solver supporting ground passes,
 * one-touch layoffs, weighted through-balls, lofted chips, cross-field switches, and
 * penalty-area crosses with dynamic moving-receiver lead targeting.
 */
export function solveBallisticPass(input: BallisticPassInput): BallisticPassSolution {
  const bounds = input.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const passLoftType: PassLoftType =
    input.passLoftType ??
    (input.explicitLoftMps && input.explicitLoftMps > 2.0 ? 'loft-medium' : 'ground-medium');

  const baseTargetX = input.targetX ?? input.receiver?.x ?? input.fromX;
  const baseTargetZ = input.targetZ ?? input.receiver?.z ?? input.fromZ + 8;
  const initialDist = Math.hypot(baseTargetX - input.fromX, baseTargetZ - input.fromZ);

  const apexM = input.desiredApexM ?? defaultApexForType(passLoftType, initialDist);
  const lofted = isLoftedPassType(passLoftType) || (input.desiredApexM !== undefined && input.desiredApexM > 0.65);

  let loftMps = input.explicitLoftMps ?? 0.22;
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
  if (input.receiver) {
    const leadWeight =
      passLoftType === 'through-ball' || passLoftType === 'loft-through'
        ? 0.92
        : passLoftType === 'one-touch' || passLoftType === 'wall-pass'
          ? 0.68
          : 0.78;
    for (let iter = 0; iter < 2; iter++) {
      const clamped = clampToPitchBounds(
        input.receiver.x + input.receiver.vx * estFlightSec * leadWeight,
        input.receiver.z + input.receiver.vz * estFlightSec * leadWeight,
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
  } else if (input.targetX !== undefined && input.targetZ !== undefined) {
    const clamped = clampToPitchBounds(input.targetX, input.targetZ, bounds);
    leadX = clamped.x;
    leadZ = clamped.z;
  }

  const finalDist = Math.max(1.0, Math.hypot(leadX - input.fromX, leadZ - input.fromZ));

  let powerMps = input.explicitPowerMps ?? 13.5;
  if (input.explicitPowerMps === undefined) {
    if (lofted) {
      // Exact exponential air-drag distance integral: D = v0 * (1 - e^{-k T}) / k
      const dragFactor = (1 - Math.exp(-AIR_DRAG_COEFF * estFlightSec)) / AIR_DRAG_COEFF;
      // Short lofted cutbacks must not inherit a fixed high-speed floor: use the
      // drag-compensated speed for their actual target range, with only a small
      // playable lower bound for very short technical lobs.
      powerMps = Math.max(3.5, Math.min(27.5, finalDist / Math.max(0.25, dragFactor)));
    } else {
      // Ground pass rolls under turf drag: choose snappy speed with safe residual arrival energy (~3.5-5 m/s)
      const arrivalResidual = passLoftType === 'through-ball' ? 2.4 : 4.2;
      const neededStartSpeed = finalDist * TURF_DRAG_COEFF * 0.72 + arrivalResidual;
      const minFloor =
        passLoftType === 'ground-short' || passLoftType === 'one-touch' ? 9.5 : 12.0;
      powerMps = Math.max(minFloor, Math.min(24.5, neededStartSpeed));
    }
  }

  let curveSpin = input.explicitCurveSpin ?? 0;
  if (input.explicitCurveSpin === undefined) {
    if (passLoftType === 'loft-cross') {
      curveSpin = input.fromX >= 0 ? -3.4 : 3.4;
    } else if (passLoftType === 'loft-switch') {
      curveSpin = input.fromX >= 0 ? -2.1 : 2.1;
    }
  }

  return {
    targetX: leadX,
    targetZ: leadZ,
    powerMps: Number(powerMps.toFixed(2)),
    loftMps: Number(loftMps.toFixed(2)),
    curveSpin: Number(curveSpin.toFixed(2)),
    flightDurationSec: Number(estFlightSec.toFixed(2)),
    estimatedApexM: Number((BALL_RADIUS_M + (loftMps * loftMps) / (2 * GRAVITY_MPS2)).toFixed(2)),
    passLoftType,
  };
}
