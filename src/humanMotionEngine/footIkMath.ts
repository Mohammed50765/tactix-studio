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
  prevAnklePos: Vec3Like | null;
}

export interface FootLockStepResult {
  next: FootLockState;
  blendedTargetAnkle: Vec3Like;
  ankleHeightAboveGroundM: number;
  groundBlend: number;
}

function sub(a: Vec3Like, b: Vec3Like): Vec3Like {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Vec3Like, b: Vec3Like): Vec3Like {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(v: Vec3Like, s: number): Vec3Like {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function dot(a: Vec3Like, b: Vec3Like): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3Like, b: Vec3Like): Vec3Like {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function len(v: Vec3Like): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vec3Like): Vec3Like {
  const l = len(v);
  if (l < 1e-7) return { x: 0, y: 1, z: 0 };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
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
  poleForwardDir: Vec3Like
): TwoBoneLegIKResult {
  const upperVec = sub(kneePos, hipPos);
  const lowerVec = sub(anklePos, kneePos);
  const L1 = Math.max(0.05, len(upperVec));
  const L2 = Math.max(0.05, len(lowerVec));

  const toTarget = sub(targetAnklePos, hipPos);
  const rawDist = len(toTarget);

  // Clamp reach safely within [minReach, maxReach] to avoid straight-line hyperextension singularity
  const maxReach = (L1 + L2) * 0.992;
  const minReach = Math.max(Math.abs(L1 - L2) + 0.04, (L1 + L2) * 0.22);
  const clampedDist = Math.max(minReach, Math.min(maxReach, rawDist));
  const reachable = rawDist <= maxReach && rawDist >= minReach;

  const dir = rawDist > 1e-6 ? scale(toTarget, 1 / rawDist) : { x: 0, y: -1, z: 0 };
  const solvedAnklePos = add(hipPos, scale(dir, clampedDist));

  // Law of Cosines for hip interior angle alpha (between hip->target and hip->knee)
  const cosAlpha = Math.max(
    -1,
    Math.min(1, (L1 * L1 + clampedDist * clampedDist - L2 * L2) / (2 * L1 * clampedDist))
  );
  const alpha = Math.acos(cosAlpha);

  // Law of Cosines for knee interior angle gamma
  const cosGamma = Math.max(
    -1,
    Math.min(1, (L1 * L1 + L2 * L2 - clampedDist * clampedDist) / (2 * L1 * L2))
  );
  const kneeAngleDeg = Number(((Math.acos(cosGamma) * 180) / Math.PI).toFixed(2));

  // Project pole direction orthogonal to hip->target axis so knee bends forward anatomically
  const poleNorm = normalize(poleForwardDir);
  const projOnDir = scale(dir, dot(poleNorm, dir));
  let bendNormal = sub(poleNorm, projOnDir);
  if (len(bendNormal) < 1e-4) {
    // Fallback perpendicular vector if leg points straight along pole direction
    const fallbackUp = Math.abs(dir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    bendNormal = cross(dir, fallbackUp);
  }
  bendNormal = normalize(bendNormal);

  // Reconstruct solved knee position along plane (dir, bendNormal)
  const alongTarget = scale(dir, Math.cos(alpha) * L1);
  const alongBend = scale(bendNormal, Math.sin(alpha) * L1);
  const solvedKneePos = add(hipPos, add(alongTarget, alongBend));

  return {
    solvedKneePos,
    solvedAnklePos,
    upperLength: L1,
    lowerLength: L2,
    targetDistance: clampedDist,
    kneeAngleDeg,
    reachable,
  };
}

export function createInitialFootLockState(): FootLockState {
  return {
    locked: false,
    lockWeight: 0,
    inContact: false,
    lockPos: { x: 0, y: 0.08, z: 0 },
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
  const isZeroDt = dtSec <= 1e-6;
  const dt = isZeroDt ? 0 : Math.max(0.001, Math.min(0.05, dtSec));

  // Snapshot prior lock coordinates before writing to a caller-owned result.
  // In steady state, out.next === prev, so these scalars preserve all prior inputs.
  const previousLockX = prev.lockPos.x;
  const previousLockY = prev.lockPos.y;
  const previousLockZ = prev.lockPos.z;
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
  const maxPinDriftM = 0.3;

  let locked = prev.locked;
  let nextLockX = previousLockX;
  let nextLockY = previousLockY;
  let nextLockZ = previousLockZ;

  if (!locked) {
    if (isLowEnoughToEnter && isNotLiftingFast && footHorizSpeedMps <= lockSpeedThreshold) {
      locked = true;
      nextLockX = currentAnklePos.x;
      nextLockY = targetGroundAnkleY;
      nextLockZ = currentAnklePos.z;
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
