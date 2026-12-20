import { BALL_RADIUS_M, clampToPitchBounds } from './locomotionMath';
import { getGoalMouthBounds } from './stadiumSpec';
import {
  GoalDimensionsSpec,
  MAYDAN_3D_PITCH_BOUNDS,
  PassLoftType,
  PitchZoneBounds,
  ShotTechnique,
  TeamSide,
} from './types';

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
  /** Optional deterministic accuracy model. Omit for perfect/scripted teaching passes. */
  accuracy?: {
    pressureDistanceM: number;
    angleErrorDeg: number;
    weakFoot?: boolean;
    deterministicSeed: number;
    scripted?: boolean;
  };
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
  accuracyErrorM: number;
}

export interface BackheelPassInput {
  fromX: number;
  fromZ: number;
  headingDeg: number;
  targetX?: number;
  targetZ?: number;
  powerMps?: number;
  accuracy?: BallisticPassInput['accuracy'];
  bounds?: PitchZoneBounds;
}

export interface GoalShotInput {
  fromX: number;
  fromZ: number;
  shooterTeam: TeamSide;
  targetX?: number;
  targetY?: number;
  explicitPowerMps?: number;
  explicitLoftMps?: number;
  explicitCurveSpin?: number;
  shotType?: ShotTechnique;
  weakFoot?: boolean;
  bounds?: PitchZoneBounds;
  goalDimensions?: GoalDimensionsSpec;
}

export interface GoalShotSolution {
  targetX: number;
  targetY: number;
  targetZ: number;
  powerMps: number;
  loftMps: number;
  curveSpin: number;
  flightDurationSec: number;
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
 * Exact distance travelled in time T under exponential drag dv/dt = -k*v:
 *   D = v0 * (1 - exp(-k * T)) / k
 * Inverted for launch speed:
 *   v0 = D * k / (1 - exp(-k * T))
 */
export function solveDragCompensatedSpeed(distM: number, flightSec: number, dragCoeff: number): number {
  const safeDist = Math.max(0.1, distM);
  const safeT = Math.max(0.08, flightSec);
  if (dragCoeff <= 1e-4) return safeDist / safeT;
  const factor = (1 - Math.exp(-dragCoeff * safeT)) / dragCoeff;
  return safeDist / Math.max(0.08, factor);
}

/**
 * Closed-form + exact drag-compensated 3D ballistic pass solver supporting ground passes,
 * one-touch layoffs, weighted through-balls, lofted chips, cross-field switches, and
 * penalty-area crosses with dynamic moving-receiver intercept prediction.
 */
export interface PassAccuracyResult {
  lateralErrorM: number;
  longitudinalErrorM: number;
  errorMagnitudeM: number;
  confidence: number;
}

/**
 * Deterministic pass error model. Scripted teaching passes stay exact; simulation
 * passes accumulate bounded error from distance, pressure, body angle and weak foot.
 */
export function computePassAccuracy(params: {
  distanceM: number;
  pressureDistanceM: number;
  angleErrorDeg: number;
  weakFoot?: boolean;
  deterministicSeed: number;
  scripted?: boolean;
}): PassAccuracyResult {
  if (params.scripted === true) {
    return { lateralErrorM: 0, longitudinalErrorM: 0, errorMagnitudeM: 0, confidence: 1 };
  }

  const distance = clampFinite(finiteOr(params.distanceM, 0), 0, 60);
  const pressureDistance = clampFinite(finiteOr(params.pressureDistanceM, 50), 0, 50);
  const angleError = clampFinite(Math.abs(finiteOr(params.angleErrorDeg, 0)), 0, 180);
  const pressureLoad = clampFinite((2.2 - pressureDistance) / 1.7, 0, 1);
  const angleLoad = clampFinite(angleError / 135, 0, 1);
  const weakFootLoad = params.weakFoot === true ? 1 : 0;
  const errorMagnitudeM = clampFinite(
    0.025 + distance * 0.0035 + pressureLoad * 0.22 + angleLoad * 0.09 + weakFootLoad * 0.12,
    0,
    0.68
  );

  const seed = Number.isFinite(params.deterministicSeed) ? params.deterministicSeed : 0;
  const rawNoise = Math.sin((seed + 1) * 12.9898) * 43758.5453;
  const unitNoise = rawNoise - Math.floor(rawNoise);
  const errorAngle = unitNoise * Math.PI * 2;
  const confidence = clampFinite(1 - errorMagnitudeM / 0.78, 0.05, 1);

  return {
    lateralErrorM: Number((Math.sin(errorAngle) * errorMagnitudeM).toFixed(4)),
    longitudinalErrorM: Number((Math.cos(errorAngle) * errorMagnitudeM).toFixed(4)),
    errorMagnitudeM: Number(errorMagnitudeM.toFixed(4)),
    confidence: Number(confidence.toFixed(4)),
  };
}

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
  let estFlightSec = Math.max(0.24, Math.min(1.8, initialDist / 12.0));

  if (lofted) {
    const netRiseM = Math.max(0.45, apexM - BALL_RADIUS_M);
    loftMps = safeExplicitLoftMps ?? Math.sqrt(2 * GRAVITY_MPS2 * netRiseM);
    const tUp = loftMps / GRAVITY_MPS2;
    // Return to comfortable foot/thigh trap height (~0.32m)
    const dropFromApexM = Math.max(0.2, apexM - 0.32);
    const tDown = Math.sqrt((2 * dropFromApexM) / GRAVITY_MPS2);
    estFlightSec = Math.max(0.35, tUp + tDown);
  } else {
    loftMps =
      safeExplicitLoftMps ??
      (passLoftType === 'ground-long' ? 0.42 : passLoftType === 'ground-medium' ? 0.18 : 0.12);
    // Choose comfortable target arrival time scaled to distance so arrival speed is cleanly controllable
    const avgGroundSpeed =
      passLoftType === 'ground-long'
        ? 14.5
        : passLoftType === 'one-touch' || passLoftType === 'wall-pass'
          ? 12.2
          : 11.8;
    estFlightSec = Math.max(0.22, Math.min(1.75, initialDist / avgGroundSpeed));
  }

  // Moving-receiver intercept prediction (3 fixed-point passes for sub-decimeter convergence)
  let leadX = baseTargetX;
  let leadZ = baseTargetZ;
  if (receiver) {
    const leadWeight =
      passLoftType === 'through-ball' || passLoftType === 'loft-through'
        ? 0.96
        : passLoftType === 'one-touch' || passLoftType === 'wall-pass'
          ? 0.72
          : 0.85;
    for (let iter = 0; iter < 3; iter++) {
      const clamped = clampToPitchBounds(
        receiver.x + receiver.vx * estFlightSec * leadWeight,
        receiver.z + receiver.vz * estFlightSec * leadWeight,
        bounds
      );
      leadX = clamped.x;
      leadZ = clamped.z;
      if (!lofted) {
        const d = Math.hypot(leadX - from.x, leadZ - from.z);
        const avgGroundSpeed =
          passLoftType === 'ground-long' ? 14.5 : passLoftType === 'one-touch' ? 12.2 : 11.8;
        estFlightSec = Math.max(0.22, Math.min(1.75, d / avgGroundSpeed));
      }
    }
  } else {
    const clamped = clampToPitchBounds(baseTargetX, baseTargetZ, bounds);
    leadX = clamped.x;
    leadZ = clamped.z;
  }

  let accuracyErrorM = 0;
  if (input.accuracy) {
    const distanceToLead = Math.max(0.1, Math.hypot(leadX - from.x, leadZ - from.z));
    const accuracy = computePassAccuracy({
      distanceM: distanceToLead,
      pressureDistanceM: input.accuracy.pressureDistanceM,
      angleErrorDeg: input.accuracy.angleErrorDeg,
      weakFoot: input.accuracy.weakFoot,
      deterministicSeed: input.accuracy.deterministicSeed,
      scripted: input.accuracy.scripted,
    });
    const dirX = (leadX - from.x) / distanceToLead;
    const dirZ = (leadZ - from.z) / distanceToLead;
    const rightX = dirZ;
    const rightZ = -dirX;
    const raw = clampToPitchBounds(
      leadX + dirX * accuracy.longitudinalErrorM + rightX * accuracy.lateralErrorM,
      leadZ + dirZ * accuracy.longitudinalErrorM + rightZ * accuracy.lateralErrorM,
      bounds
    );
    leadX = raw.x;
    leadZ = raw.z;
    accuracyErrorM = accuracy.errorMagnitudeM;
  }
  const finalDist = Math.max(1.0, Math.hypot(leadX - from.x, leadZ - from.z));

  const hasExplicitPower = input.explicitPowerMps !== undefined && Number.isFinite(input.explicitPowerMps);
  let powerMps = hasExplicitPower
    ? clampFinite(input.explicitPowerMps!, 0, MAX_PASS_POWER_MPS)
    : 13.5;
  if (!hasExplicitPower) {
    if (lofted) {
      // Exact exponential air-drag distance integral: D = v0 * (1 - e^{-k T}) / k
      powerMps = Math.max(6.8, Math.min(28.0, solveDragCompensatedSpeed(finalDist, estFlightSec, AIR_DRAG_COEFF)));
    } else {
      // Exact exponential turf-drag compensation so ball arrives precisely at (leadX, leadZ) at T=estFlightSec
      const exactStartSpeed = solveDragCompensatedSpeed(finalDist, estFlightSec, TURF_DRAG_COEFF);
      const minFloor =
        passLoftType === 'ground-short' || passLoftType === 'one-touch' ? 9.2 : 12.0;
      powerMps = Math.max(minFloor, Math.min(24.5, exactStartSpeed));
      // Re-solve flight time consistent with clamped power if minFloor/max kicked in
      const maxReach = powerMps / TURF_DRAG_COEFF;
      if (finalDist < maxReach * 0.96) {
        estFlightSec = -Math.log(1 - (finalDist * TURF_DRAG_COEFF) / powerMps) / TURF_DRAG_COEFF;
      }
    }
  } else if (powerMps > 1) {
    // Keep flightDurationSec physically consistent with caller-provided explicitPowerMps
    const dragCoeff = lofted ? AIR_DRAG_COEFF : TURF_DRAG_COEFF;
    const maxReach = powerMps / dragCoeff;
    if (finalDist < maxReach * 0.96) {
      estFlightSec = -Math.log(1 - (finalDist * dragCoeff) / powerMps) / dragCoeff;
    }
  }

  const hasExplicitCurveSpin = input.explicitCurveSpin !== undefined && Number.isFinite(input.explicitCurveSpin);
  let curveSpin = hasExplicitCurveSpin
    ? clampFinite(input.explicitCurveSpin!, -MAX_PASS_CURVE_SPIN, MAX_PASS_CURVE_SPIN)
    : 0;
  if (!hasExplicitCurveSpin) {
    if (passLoftType === 'loft-cross') {
      curveSpin = from.x >= 0 ? -1.4 : 1.4;
    } else if (passLoftType === 'loft-switch') {
      curveSpin = from.x >= 0 ? -0.9 : 0.9;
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
    accuracyErrorM,
  };
}

/**
 * Low, short backheel delivery into the passer's rear hemisphere.
 * An authored target ahead of the player is rejected and replaced by a safe point
 * 1.0–3.5m behind the facing axis, preventing an animation/trajectory mismatch.
 */
export function solveBackheelPass(input: BackheelPassInput): BallisticPassSolution {
  const bounds = resolveSafePitchBounds(input.bounds);
  const from = clampToPitchBounds(
    finiteOr(input.fromX, 0),
    finiteOr(input.fromZ, 0),
    bounds
  );
  const headingDeg = finiteOr(input.headingDeg, 0);
  const headingRad = (headingDeg * Math.PI) / 180;
  const forwardX = Math.sin(headingRad);
  const forwardZ = Math.cos(headingRad);
  const rightX = Math.cos(headingRad);
  const rightZ = -Math.sin(headingRad);

  const rawTargetX = input.targetX !== undefined && Number.isFinite(input.targetX)
    ? input.targetX
    : Number.NaN;
  const rawTargetZ = input.targetZ !== undefined && Number.isFinite(input.targetZ)
    ? input.targetZ
    : Number.NaN;
  const hasAuthoredTarget = Number.isFinite(rawTargetX) && Number.isFinite(rawTargetZ);
  const offsetX = hasAuthoredTarget ? rawTargetX - from.x : 0;
  const offsetZ = hasAuthoredTarget ? rawTargetZ - from.z : 0;
  const forwardProjection = offsetX * forwardX + offsetZ * forwardZ;
  const lateralProjection = offsetX * rightX + offsetZ * rightZ;

  const fallbackDistance = hasAuthoredTarget
    ? clampFinite(Math.abs(forwardProjection), 1.0, 3.5)
    : 2.4;
  const targetX = forwardProjection < -0.25
    ? rawTargetX
    : from.x - forwardX * fallbackDistance + rightX * clampFinite(lateralProjection, -0.45, 0.45);
  const targetZ = forwardProjection < -0.25
    ? rawTargetZ
    : from.z - forwardZ * fallbackDistance + rightZ * clampFinite(lateralProjection, -0.45, 0.45);
  const clampedTarget = clampToPitchBounds(targetX, targetZ, bounds);

  return solveBallisticPass({
    fromX: from.x,
    fromZ: from.z,
    targetX: clampedTarget.x,
    targetZ: clampedTarget.z,
    passLoftType: 'ground-short',
    explicitPowerMps: clampFinite(finiteOr(input.powerMps, 8.8), 6.5, 11.5),
    explicitLoftMps: 0.10,
    accuracy: input.accuracy,
    bounds,
  });
}

export interface AutomaticPassActor {
  id: string;
  team: TeamSide;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speedMps: number;
}

export interface AutomaticPassDecision {
  type: 'one-two-return' | 'pressure-one-touch';
  targetActorId: string;
  targetX: number;
  targetZ: number;
  distanceM: number;
}

function isPassLaneClear(
  from: { x: number; z: number },
  to: { x: number; z: number },
  opponents: readonly AutomaticPassActor[],
  clearanceM = 0.82
): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-4) return false;
  for (const opponent of opponents) {
    const t = ((opponent.x - from.x) * dx + (opponent.z - from.z) * dz) / lengthSq;
    if (t <= 0.08 || t >= 0.92) continue;
    const px = from.x + dx * t;
    const pz = from.z + dz * t;
    if (Math.hypot(opponent.x - px, opponent.z - pz) < clearanceM) return false;
  }
  return true;
}

/**
 * Selects an automated one-two return first, then a safe first-time outlet when
 * an opponent is within 1.2m. The caller must only invoke this for uncontrolled
 * AI receivers (never for actors protected by an authored event/command lock).
 */
export function resolveAutomaticPassDecision(input: {
  receiver: AutomaticPassActor;
  teammates: readonly AutomaticPassActor[];
  opponents: readonly AutomaticPassActor[];
  lastPasserId?: string | null;
  timeSinceLastPassSec?: number;
  attackDirection: -1 | 1;
}): AutomaticPassDecision | null {
  const receiver = input.receiver;
  const finiteActors = [receiver, ...input.teammates, ...input.opponents];
  if (!finiteActors.every(actor =>
    Number.isFinite(actor.x) &&
    Number.isFinite(actor.z) &&
    Number.isFinite(actor.vx) &&
    Number.isFinite(actor.vz) &&
    Number.isFinite(actor.speedMps)
  )) return null;

  // Return the wall pass to the original passer when their give-and-go run is
  // already moving into space and the return lane is not screened.
  const sincePass = input.timeSinceLastPassSec ?? Infinity;
  if (input.lastPasserId && sincePass >= 0.4 && sincePass <= 0.8) {
    const runner = input.teammates.find(actor => actor.id === input.lastPasserId);
    if (runner) {
      const dx = runner.x - receiver.x;
      const dz = runner.z - receiver.z;
      const distanceM = Math.hypot(dx, dz);
      const forwardProgressM = dz * input.attackDirection;
      const nearestOpponent = input.opponents.reduce((nearest, opponent) =>
        Math.min(nearest, Math.hypot(opponent.x - runner.x, opponent.z - runner.z)), Infinity);
      if (
        distanceM >= 2.0 &&
        distanceM <= 12.0 &&
        forwardProgressM >= 1.0 &&
        runner.speedMps >= 0.8 &&
        nearestOpponent > 1.8 &&
        isPassLaneClear(receiver, runner, input.opponents)
      ) {
        return {
          type: 'one-two-return',
          targetActorId: runner.id,
          targetX: runner.x,
          targetZ: runner.z,
          distanceM: Number(distanceM.toFixed(3)),
        };
      }
    }
  }

  const nearestPressure = input.opponents.reduce((nearest, opponent) =>
    Math.min(nearest, Math.hypot(opponent.x - receiver.x, opponent.z - receiver.z)), Infinity);
  if (nearestPressure > 1.2) return null;

  let best: AutomaticPassDecision | null = null;
  let bestScore = Infinity;
  for (const teammate of input.teammates) {
    if (teammate.id === receiver.id) continue;
    const distanceM = Math.hypot(teammate.x - receiver.x, teammate.z - receiver.z);
    if (distanceM < 1.8 || distanceM > 10.5) continue;
    if (!isPassLaneClear(receiver, teammate, input.opponents)) continue;
    const forwardProgressM = (teammate.z - receiver.z) * input.attackDirection;
    const nearestSpaceM = input.opponents.reduce((nearest, opponent) =>
      Math.min(nearest, Math.hypot(opponent.x - teammate.x, opponent.z - teammate.z)), Infinity);
    // Prefer a forward, open outlet without sacrificing a short release under pressure.
    const score = distanceM - Math.min(4, Math.max(-3, forwardProgressM)) * 0.24 -
      Math.min(5, nearestSpaceM) * 0.16;
    if (score < bestScore) {
      bestScore = score;
      best = {
        type: 'pressure-one-touch',
        targetActorId: teammate.id,
        targetX: teammate.x,
        targetZ: teammate.z,
        distanceM: Number(distanceM.toFixed(3)),
      };
    }
  }
  return best;
}

/**
 * A half-volley is struck shortly after the bounce while the ball is still rising/settling
 * just above the turf. Ball height is measured at its centre in metres.
 */
export function isHalfVolleyContactHeight(ballHeightM: number): boolean {
  return Number.isFinite(ballHeightM) && ballHeightM >= 0.16 && ballHeightM <= 0.82;
}

/**
 * Deterministic goal-bound shot solver aiming strictly inside valid goal-mouth bounds
 * from `stadiumSpec.ts` / active `GoalDimensionsSpec` with exact vertical gravity compensation.
 */
export function solveGoalShot(input: GoalShotInput): GoalShotSolution {
  const bounds = resolveSafePitchBounds(input.bounds);
  const defendingTeam: TeamSide = input.shooterTeam === 'home' ? 'away' : 'home';
  const goalMouth = getGoalMouthBounds(defendingTeam, bounds, input.goalDimensions);
  const marginX = Math.min(0.45, goalMouth.halfWidthM * 0.2);
  const maxSafeX = Math.max(0.25, goalMouth.halfWidthM - marginX);
  const minSafeY = BALL_RADIUS_M + 0.18;
  const maxSafeY = Math.max(minSafeY + 0.2, goalMouth.heightM - 0.35);

  const fromX = finiteOr(input.fromX, 0);
  const fromZ = finiteOr(input.fromZ, 0);
  const technique: ShotTechnique | 'standard' = input.shotType ?? 'standard';

  const rawTargetX = input.targetX !== undefined && Number.isFinite(input.targetX)
    ? input.targetX
    : (fromX >= 0 ? -maxSafeX * 0.52 : maxSafeX * 0.52);
  // Add small deterministic dispersion only to explicitly simulated technique profiles.
  const spreadSign = Math.sin(fromX * 12.9898 + fromZ * 78.233) < 0 ? -1 : 1;
  const techniqueSpreadM = technique === 'power' ? 0.10 : 0;
  const weakFootSpreadM = input.weakFoot === true ? 0.24 : 0;
  const targetX = clampFinite(
    rawTargetX + spreadSign * (techniqueSpreadM + weakFootSpreadM),
    -maxSafeX,
    maxSafeX
  );

  const defaultTargetY =
    technique === 'finesse' ? 0.55 :
    technique === 'chip' ? goalMouth.heightM * 0.72 :
    technique === 'dipping' ? 0.52 :
    technique === 'volley' ? 0.95 :
    technique === 'half-volley' ? 0.82 :
    technique === 'penalty' ? Math.min(0.72, maxSafeY) :
    technique === 'free-kick' ? Math.min(1.35, maxSafeY) :
    Math.min(1.15, maxSafeY);
  const targetY = clampFinite(finiteOr(input.targetY, defaultTargetY), minSafeY, maxSafeY);
  const targetZ = goalMouth.goalLineZ + goalMouth.outwardSignZ * 0.05;

  const distM = Math.max(1.0, Math.hypot(targetX - fromX, targetZ - fromZ));
  const powerScale =
    technique === 'power' ? 1.12 :
    technique === 'finesse' ? 0.92 :
    technique === 'volley' ? 1.04 :
    technique === 'half-volley' ? 1.02 :
    technique === 'chip' ? 0.88 :
    technique === 'dipping' ? 1.03 :
    technique === 'penalty' ? 0.94 : 1.0;
  const weakFootScale = input.weakFoot === true ? 0.90 : 1.0;
  const basePowerMps = finiteOr(input.explicitPowerMps, distM > 14 ? 24.0 : 21.0);
  const powerMps = clampFinite(basePowerMps * powerScale * weakFootScale, 12.0, 30.0);

  const maxReach = powerMps / AIR_DRAG_COEFF;
  const ratio = Math.min(0.95, (distM * AIR_DRAG_COEFF) / Math.max(1, powerMps));
  const flightDurationSec = distM < maxReach
    ? clampFinite(-Math.log(1 - ratio) / AIR_DRAG_COEFF, 0.08, 2.2)
    : clampFinite(distM / Math.max(10, powerMps), 0.08, 2.2);

  const computedLoftMps =
    (targetY - BALL_RADIUS_M + 0.5 * GRAVITY_MPS2 * flightDurationSec * flightDurationSec) /
    flightDurationSec;
  const maxAllowedLoft = Math.min(
    MAX_PASS_LOFT_MPS,
    Math.max(1.2, (goalMouth.heightM + 0.4) / Math.max(0.25, flightDurationSec))
  );
  const loftSource = input.shotType
    ? finiteOr(input.explicitLoftMps, computedLoftMps)
    : computedLoftMps;
  const loftMps = clampFinite(loftSource, 0.4, maxAllowedLoft);

  const curveDirection = rawTargetX - fromX >= 0 ? 1 : -1;
  const explicitCurve = input.explicitCurveSpin !== undefined && Number.isFinite(input.explicitCurveSpin)
    ? clampFinite(input.explicitCurveSpin, -MAX_PASS_CURVE_SPIN, MAX_PASS_CURVE_SPIN)
    : null;
  let curveSpin = explicitCurve ?? (
    technique === 'finesse' ? curveDirection * 2.8 :
    technique === 'free-kick' ? curveDirection * 2.5 :
    0
  );
  if (input.weakFoot === true) curveSpin *= 0.7;

  return {
    targetX: Number(targetX.toFixed(3)),
    targetY: Number(targetY.toFixed(3)),
    targetZ: Number(targetZ.toFixed(3)),
    powerMps: Number(powerMps.toFixed(2)),
    loftMps: Number(loftMps.toFixed(2)),
    curveSpin: Number(clampFinite(curveSpin, -MAX_PASS_CURVE_SPIN, MAX_PASS_CURVE_SPIN).toFixed(2)),
    flightDurationSec: Number(flightDurationSec.toFixed(3)),
  };
}
