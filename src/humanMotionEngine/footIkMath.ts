import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';

/** Ground-foot locking yields while the procedural header root is in its airborne arc. */
export function isAirborneHeaderPhase(activeAction: string | null, normalizedTime: number): boolean {
  return activeAction === 'header' &&
    Number.isFinite(normalizedTime) &&
    normalizedTime >= 0.28 &&
    normalizedTime <= 0.76;
}

/**
 * Pure analytical Two-Bone Inverse Kinematics & Stance-Foot Locking math.
 * Zero Babylon/WebGL dependencies so every biomechanical equation is unit-tested in Node.
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface TwoBoneLegIKResult {
  solvedKneePos: Vec3Like;
  solvedAnklePos: Vec3Like;
  upperLength: number;
  lowerLength: number;
  targetDistance: number;
  kneeAngleDeg: number;
  reachable: boolean;
}

export interface FootLockState {
  locked: boolean;
  lockWeight: number; // [0..1]
  inContact: boolean;
  lockPos: Vec3Like;
  /** World-space yaw captured at initial stance contact and held until the foot releases. */
  lockYawDeg: number;
  prevAnklePos: Vec3Like | null;
}

export interface FootLockStepResult {
  next: FootLockState;
  blendedTargetAnkle: Vec3Like;
  ankleHeightAboveGroundM: number;
  groundBlend: number;
}

/**
 * Analytical Law-of-Cosines Two-Bone Leg IK Solver (Hip -> Knee -> Ankle).
 * Enforces anatomical knee flexion limits so the leg never hyperextends or bends backwards.
 */
export function solveTwoBoneLegIK(
  hipPos: Vec3Like,
  kneePos: Vec3Like,
  anklePos: Vec3Like,
  targetAnklePos: Vec3Like,
  poleForwardDir: Vec3Like,
  out?: TwoBoneLegIKResult
): TwoBoneLegIKResult {
  const upperX = kneePos.x - hipPos.x;
  const upperY = kneePos.y - hipPos.y;
  const upperZ = kneePos.z - hipPos.z;
  const lowerX = anklePos.x - kneePos.x;
  const lowerY = anklePos.y - kneePos.y;
  const lowerZ = anklePos.z - kneePos.z;
  const L1 = Math.max(0.05, Math.hypot(upperX, upperY, upperZ));
  const L2 = Math.max(0.05, Math.hypot(lowerX, lowerY, lowerZ));

  const toTargetX = targetAnklePos.x - hipPos.x;
  const toTargetY = targetAnklePos.y - hipPos.y;
  const toTargetZ = targetAnklePos.z - hipPos.z;
  const rawDist = Math.hypot(toTargetX, toTargetY, toTargetZ);

  // Clamp reach safely within [minReach, maxReach] to avoid straight-line hyperextension singularity.
  const maxReach = (L1 + L2) * 0.992;
  const minReach = Math.max(Math.abs(L1 - L2) + 0.04, (L1 + L2) * 0.22);
  const clampedDist = Math.max(minReach, Math.min(maxReach, rawDist));
  const reachable = rawDist <= maxReach && rawDist >= minReach;

  const invRawDist = rawDist > 1e-6 ? 1 / rawDist : 0;
  const dirX = rawDist > 1e-6 ? toTargetX * invRawDist : 0;
  const dirY = rawDist > 1e-6 ? toTargetY * invRawDist : -1;
  const dirZ = rawDist > 1e-6 ? toTargetZ * invRawDist : 0;
  const solvedAnkleX = hipPos.x + dirX * clampedDist;
  const solvedAnkleY = hipPos.y + dirY * clampedDist;
  const solvedAnkleZ = hipPos.z + dirZ * clampedDist;

  // Law of Cosines for hip interior angle alpha (between hip->target and hip->knee).
  const cosAlpha = Math.max(
    -1,
    Math.min(1, (L1 * L1 + clampedDist * clampedDist - L2 * L2) / (2 * L1 * clampedDist))
  );
  const alpha = Math.acos(cosAlpha);

  // Law of Cosines for knee interior angle gamma.
  const cosGamma = Math.max(
    -1,
    Math.min(1, (L1 * L1 + L2 * L2 - clampedDist * clampedDist) / (2 * L1 * L2))
  );
  const kneeAngleDeg = Math.round(((Math.acos(cosGamma) * 180) / Math.PI) * 100) / 100;

  // Project the normalized pole direction onto the plane perpendicular to hip->target.
  const poleLength = Math.hypot(poleForwardDir.x, poleForwardDir.y, poleForwardDir.z);
  const poleX = poleLength > 1e-7 ? poleForwardDir.x / poleLength : 0;
  const poleY = poleLength > 1e-7 ? poleForwardDir.y / poleLength : 1;
  const poleZ = poleLength > 1e-7 ? poleForwardDir.z / poleLength : 0;
  const poleDotDir = poleX * dirX + poleY * dirY + poleZ * dirZ;
  let bendX = poleX - dirX * poleDotDir;
  let bendY = poleY - dirY * poleDotDir;
  let bendZ = poleZ - dirZ * poleDotDir;
  let bendLength = Math.hypot(bendX, bendY, bendZ);

  if (bendLength < 1e-4) {
    // Fallback perpendicular vector if leg points straight along pole direction.
    if (Math.abs(dirY) < 0.9) {
      bendX = -dirZ;
      bendY = 0;
      bendZ = dirX;
    } else {
      bendX = 0;
      bendY = dirZ;
      bendZ = -dirY;
    }
    bendLength = Math.hypot(bendX, bendY, bendZ);
  }
  if (bendLength > 1e-7) {
    const invBendLength = 1 / bendLength;
    bendX *= invBendLength;
    bendY *= invBendLength;
    bendZ *= invBendLength;
  } else {
    bendX = 0;
    bendY = 1;
    bendZ = 0;
  }

  // Reconstruct solved knee position along plane (dir, bendNormal).
  const alongTargetScale = Math.cos(alpha) * L1;
  const alongBendScale = Math.sin(alpha) * L1;
  const solvedKneeX = hipPos.x + dirX * alongTargetScale + bendX * alongBendScale;
  const solvedKneeY = hipPos.y + dirY * alongTargetScale + bendY * alongBendScale;
  const solvedKneeZ = hipPos.z + dirZ * alongTargetScale + bendZ * alongBendScale;

  const result = out ?? {
    solvedKneePos: { x: 0, y: 0, z: 0 },
    solvedAnklePos: { x: 0, y: 0, z: 0 },
    upperLength: 0,
    lowerLength: 0,
    targetDistance: 0,
    kneeAngleDeg: 0,
    reachable: false,
  };
  result.solvedKneePos.x = solvedKneeX;
  result.solvedKneePos.y = solvedKneeY;
  result.solvedKneePos.z = solvedKneeZ;
  result.solvedAnklePos.x = solvedAnkleX;
  result.solvedAnklePos.y = solvedAnkleY;
  result.solvedAnklePos.z = solvedAnkleZ;
  result.upperLength = L1;
  result.lowerLength = L2;
  result.targetDistance = clampedDist;
  result.kneeAngleDeg = kneeAngleDeg;
  result.reachable = reachable;
  return result;
}

export function createInitialFootLockState(): FootLockState {
  return {
    locked: false,
    lockWeight: 0,
    inContact: false,
    lockPos: { x: 0, y: 0.08, z: 0 },
    lockYawDeg: 0,
    prevAnklePos: null,
  };
}

/**
 * Updates stance-foot locking with contact hysteresis and smooth release
 * so planted feet stay grounded during idle, walking, turns, and braking without sliding or over-stretching.
 */
export function updateFootContactLockState(params: {
  prev: FootLockState;
  currentAnklePos: Vec3Like;
  hipPos: Vec3Like;
  groundY: number;
  soleOffsetM: number;
  maxLegReachM: number;
  dtSec: number;
  actorSpeedMps?: number;
  /** Current world yaw of the foot before IK correction, in degrees. */
  plantYawDeg?: number;
  /** Maximum stance-pin horizontal drift before release. Defaults to the legacy 0.30m. */
  maxPinDriftM?: number;
  /**
   * Optional caller-owned result. It is mutated in place and may alias prev
   * after the first frame; required previous values are snapshotted before writing.
   */
  out?: FootLockStepResult;
}): FootLockStepResult {
  const {
    prev,
    currentAnklePos,
    hipPos,
    groundY,
    soleOffsetM,
    maxLegReachM,
    dtSec,
    actorSpeedMps = 0,
  } = params;
  const plantYawDeg = Number.isFinite(params.plantYawDeg) ? params.plantYawDeg! : 0;
  const maxPinDriftM = Number.isFinite(params.maxPinDriftM)
    ? Math.max(0.005, Math.min(0.30, params.maxPinDriftM!))
    : 0.30;
  const dt = sanitizeSimulationDeltaSeconds(dtSec, DEFAULT_MAX_SIMULATION_DELTA_SEC, 0.001);
  const isZeroDt = dt === 0;

  // Snapshot prior lock coordinates before writing to a caller-owned result.
  // In steady state, out.next === prev, so these scalars preserve all prior inputs.
  const previousLockX = prev.lockPos.x;
  const previousLockY = prev.lockPos.y;
  const previousLockZ = prev.lockPos.z;
  const previousLockYawDeg = Number.isFinite(prev.lockYawDeg) ? prev.lockYawDeg : plantYawDeg;
  const previousAnkle = prev.prevAnklePos;
  const targetGroundAnkleY = groundY + soleOffsetM;
  const ankleHeightAboveGroundM = Math.max(0, currentAnklePos.y - targetGroundAnkleY);

  let footHorizSpeedMps = 0;
  let footVertVelMps = 0;
  if (!isZeroDt && previousAnkle) {
    const dx = currentAnklePos.x - previousAnkle.x;
    const dz = currentAnklePos.z - previousAnkle.z;
    footHorizSpeedMps = Math.hypot(dx, dz) / dt;
    footVertVelMps = (currentAnklePos.y - previousAnkle.y) / dt;
  }

  const contactEnterBand = 0.062;
  const contactReleaseBand = 0.11;
  // Speed-adaptive stance detection so jog/sprint touchdown catches stance feet instead of skipping lock
  const lockSpeedThreshold = Math.max(1.45, Math.min(3.85, actorSpeedMps * 0.54));

  const isLowEnoughToEnter = ankleHeightAboveGroundM <= contactEnterBand;
  const isLowEnoughToStay = ankleHeightAboveGroundM <= contactReleaseBand;
  const isNotLiftingFast = footVertVelMps <= 0.45;

  // Scalar reach/drift calculations avoid temporary vector objects for each foot every frame.
  const hipToLockX = previousLockX - hipPos.x;
  const hipToLockY = previousLockY - hipPos.y;
  const hipToLockZ = previousLockZ - hipPos.z;
  const lockWithinReach =
    Math.hypot(hipToLockX, hipToLockY, hipToLockZ) <= maxLegReachM * 0.996;
  const horizPinDrift = Math.hypot(
    previousLockX - currentAnklePos.x,
    previousLockZ - currentAnklePos.z
  );
  let locked = prev.locked;
  let nextLockX = previousLockX;
  let nextLockY = previousLockY;
  let nextLockZ = previousLockZ;
  let nextLockYawDeg = previousLockYawDeg;

  if (!locked) {
    if (isLowEnoughToEnter && isNotLiftingFast && footHorizSpeedMps <= lockSpeedThreshold) {
      locked = true;
      nextLockX = currentAnklePos.x;
      nextLockY = targetGroundAnkleY;
      nextLockZ = currentAnklePos.z;
      // Capture the foot's actual world yaw once at plant; subsequent body rotation cannot drag it.
      nextLockYawDeg = plantYawDeg;
    }
  } else {
    // Release smoothly when swing foot lifts, hip pulls past stride reach, or pin drift exceeds stride tolerance
    if (!isLowEnoughToStay || !lockWithinReach || horizPinDrift > maxPinDriftM) {
      locked = false;
    } else {
      nextLockY = targetGroundAnkleY;
    }
  }

  // Fast engage (catches stance touchdown in 1-2 frames) & clean release (never drags swing foot)
  const blendRate = locked ? 34.0 : 18.0;
  const targetWeight = locked ? 1 : 0;
  const lockWeight = isZeroDt
    ? previousAnkle === null
      ? targetWeight
      : prev.lockWeight
    : Math.max(
        0,
        Math.min(1, prev.lockWeight + (targetWeight - prev.lockWeight) * Math.min(1, dt * blendRate))
      );

  // Prevent foot penetration below ground plane even during swing phase
  const clampedCurrentY = Math.max(targetGroundAnkleY, currentAnklePos.y);
  const inContact = ankleHeightAboveGroundM <= contactEnterBand || locked;

  // Gentle vertical plant weight eliminates 2-5cm hover during stance without pulling lifted feet down
  const lowGroundProximity =
    ankleHeightAboveGroundM <= contactEnterBand
      ? Math.max(0, 1 - ankleHeightAboveGroundM / contactEnterBand) * 0.72
      : 0;
  const groundBlend = Math.max(
    lockWeight,
    lowGroundProximity,
    currentAnklePos.y < targetGroundAnkleY ? 1.0 : 0.0
  );

  // Blend between locked stance XZ target and ground-planted ankle height.
  const plantBlend = Math.max(lockWeight, lowGroundProximity);
  const targetY = clampedCurrentY + (targetGroundAnkleY - clampedCurrentY) * plantBlend;
  const result = params.out ?? {
    next: createInitialFootLockState(),
    blendedTargetAnkle: { x: 0, y: 0, z: 0 },
    ankleHeightAboveGroundM: 0,
    groundBlend: 0,
  };
  const next = result.next;

  // Mutate existing objects only after all previous-frame inputs have been consumed.
  next.locked = locked;
  next.lockWeight = lockWeight;
  next.inContact = inContact;
  next.lockPos.x = nextLockX;
  next.lockPos.y = nextLockY;
  next.lockPos.z = nextLockZ;
  next.lockYawDeg = nextLockYawDeg;
  if (next.prevAnklePos) {
    next.prevAnklePos.x = currentAnklePos.x;
    next.prevAnklePos.y = currentAnklePos.y;
    next.prevAnklePos.z = currentAnklePos.z;
  } else {
    next.prevAnklePos = {
      x: currentAnklePos.x,
      y: currentAnklePos.y,
      z: currentAnklePos.z,
    };
  }

  result.blendedTargetAnkle.x =
    currentAnklePos.x + (nextLockX - currentAnklePos.x) * lockWeight;
  result.blendedTargetAnkle.y = targetY;
  result.blendedTargetAnkle.z =
    currentAnklePos.z + (nextLockZ - currentAnklePos.z) * lockWeight;
  result.ankleHeightAboveGroundM = Math.round(ankleHeightAboveGroundM * 1000) / 1000;
  result.groundBlend = Math.round(groundBlend * 1000) / 1000;
  return result;
}

/**
 * Returns the shortest signed yaw correction required to keep a planted foot facing
 * its captured world-space direction. The result is blended by the stance-lock weight.
 */
export function computeFootPlantYawCorrectionDeg(
  currentWorldYawDeg: number,
  lockedWorldYawDeg: number,
  weight = 1
): number {
  if (!Number.isFinite(currentWorldYawDeg) || !Number.isFinite(lockedWorldYawDeg)) return 0;
  const delta = ((lockedWorldYawDeg - currentWorldYawDeg + 540) % 360) - 180;
  const safeWeight = Number.isFinite(weight) ? Math.max(0, Math.min(1, weight)) : 0;
  return delta * safeWeight;
}

/**
 * Computes conservative pelvis vertical drop when a target ground contact is below the animated foot
 * (e.g., slopes or uneven ground) without abusing root height to fake grounding.
 */
export function computePelvisDropOffset(
  leftTargetY: number,
  leftAnimY: number,
  rightTargetY: number,
  rightAnimY: number,
  maxDropM = 0.16
): number {
  const leftDeficit = Math.min(0, leftTargetY - leftAnimY);
  const rightDeficit = Math.min(0, rightTargetY - rightAnimY);
  const needed = Math.min(leftDeficit, rightDeficit);
  return Math.max(-maxDropM, Math.min(0, needed));
}
