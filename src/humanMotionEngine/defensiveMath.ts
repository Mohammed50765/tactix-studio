import { clampToPitchBounds } from './locomotionMath';
import { PitchZoneBounds, MAYDAN_3D_PITCH_BOUNDS, TeamSide } from './types';

export interface SafeClearanceTargetInput {
  actorX: number;
  actorZ: number;
  attackDirection: -1 | 1;
  bounds?: PitchZoneBounds;
  targetX?: number;
  targetZ?: number;
  direction?: 'left' | 'right' | 'center' | 'high' | 'low';
  preferredForwardDistanceM?: number;
}

/**
 * Resolves a defensive clearance/header target in the team's attacking direction.
 * An authored target aimed back toward the defending goal is replaced by a safe
 * upfield target; lateral commands are relative to the team's attack-facing frame.
 */
export function resolveSafeClearanceTarget(
  input: SafeClearanceTargetInput
): { x: number; z: number; forwardProgressM: number } {
  const bounds = input.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const actorX = Number.isFinite(input.actorX) ? input.actorX : 0;
  const actorZ = Number.isFinite(input.actorZ) ? input.actorZ : 0;
  const attackDirection: -1 | 1 = input.attackDirection === -1 ? -1 : 1;
  const preferredDistance = Number.isFinite(input.preferredForwardDistanceM)
    ? Math.max(1, Math.min(30, input.preferredForwardDistanceM ?? 17))
    : 17;
  const maxForwardDistance = attackDirection > 0
    ? Math.max(0, bounds.halfLengthM - actorZ)
    : Math.max(0, actorZ + bounds.halfLengthM);
  const forwardDistance = Math.min(preferredDistance, maxForwardDistance);
  const authoredForwardProgress = input.targetZ !== undefined && Number.isFinite(input.targetZ)
    ? (input.targetZ - actorZ) * attackDirection
    : -Infinity;
  const resolvedZ = authoredForwardProgress >= 0.5
    ? input.targetZ!
    : actorZ + attackDirection * forwardDistance;

  const lateralDirection = input.direction === 'left' ? -1 : input.direction === 'right' ? 1 : 0;
  const attackRightX = attackDirection;
  const requestedX = input.targetX !== undefined && Number.isFinite(input.targetX)
    ? input.targetX
    : actorX + attackRightX * lateralDirection * 3.2;
  const clamped = clampToPitchBounds(requestedX, resolvedZ, bounds);
  const forwardProgressM = Math.max(0, (clamped.z - actorZ) * attackDirection);

  return {
    x: clamped.x,
    z: clamped.z,
    forwardProgressM,
  };
}
 

export interface StandingTackleInput {
  tacklerX: number;
  tacklerZ: number;
  tacklerVx: number;
  tacklerVz: number;
  tacklerHeadingDeg: number;
  targetX: number;
  targetZ: number;
  targetVx: number;
  targetVz: number;
  targetHasBall: boolean;
  ballX: number;
  ballZ: number;
}

export interface StandingTackleOutcome {
  success: boolean;
  distanceM: number;
  facingErrorDeg: number;
  closingSpeedMps: number;
  recoveryDurationSec: number;
}

/**
 * Deterministic standing-tackle window based on reach, body orientation and closing momentum.
 * It deliberately avoids randomness: a scripted scene with the same positions and seed/time
 * produces the same challenge outcome in preview and export.
 */
export function resolveStandingTackleOutcome(input: StandingTackleInput): StandingTackleOutcome {
  const values = [
    input.tacklerX, input.tacklerZ, input.tacklerVx, input.tacklerVz,
    input.tacklerHeadingDeg, input.targetX, input.targetZ, input.targetVx,
    input.targetVz, input.ballX, input.ballZ,
  ];
  if (!values.every(Number.isFinite)) {
    return {
      success: false,
      distanceM: Infinity,
      facingErrorDeg: 180,
      closingSpeedMps: 0,
      recoveryDurationSec: 0.42,
    };
  }

  const dx = (input.targetHasBall ? input.targetX : input.ballX) - input.tacklerX;
  const dz = (input.targetHasBall ? input.targetZ : input.ballZ) - input.tacklerZ;
  const distanceM = Math.hypot(dx, dz);
  const targetLength = Math.max(1e-4, distanceM);
  const targetDirX = dx / targetLength;
  const targetDirZ = dz / targetLength;
  const headingRad = (input.tacklerHeadingDeg * Math.PI) / 180;
  const facingX = Math.sin(headingRad);
  const facingZ = Math.cos(headingRad);
  const dot = Math.max(-1, Math.min(1, facingX * targetDirX + facingZ * targetDirZ));
  const facingErrorDeg = (Math.acos(dot) * 180) / Math.PI;
  const closingSpeedMps = (input.tacklerVx - input.targetVx) * targetDirX +
    (input.tacklerVz - input.targetVz) * targetDirZ;
  const tacklerSpeed = Math.hypot(input.tacklerVx, input.tacklerVz);
  const maxReachM = input.targetHasBall ? 1.35 : 1.05;
  const closingWindow = closingSpeedMps >= -0.25 || tacklerSpeed >= 2.2;
  const success = distanceM <= maxReachM &&
    facingErrorDeg <= 68 &&
    closingWindow;

  return {
    success,
    distanceM: Number(distanceM.toFixed(3)),
    facingErrorDeg: Number(facingErrorDeg.toFixed(2)),
    closingSpeedMps: Number(closingSpeedMps.toFixed(3)),
    recoveryDurationSec: success ? 0 : 0.42,
  };
}

export interface SlideTackleOutcome extends StandingTackleOutcome {
  committedSpeedMps: number;
  recoveryPhaseSec: number;
}

/**
 * Committed slide tackle classifier. The larger reach and wider facing window reward
 * a correctly timed slide, but a missed/late challenge costs 0.8–1.2s of recovery.
 * This intentionally remains a lightweight deterministic model rather than a ragdoll solver.
 */
export function resolveSlideTackleOutcome(input: StandingTackleInput): SlideTackleOutcome {
  const values = [
    input.tacklerX, input.tacklerZ, input.tacklerVx, input.tacklerVz,
    input.tacklerHeadingDeg, input.targetX, input.targetZ, input.targetVx,
    input.targetVz, input.ballX, input.ballZ,
  ];
  const tacklerSpeed = Number.isFinite(input.tacklerVx) && Number.isFinite(input.tacklerVz)
    ? Math.hypot(input.tacklerVx, input.tacklerVz)
    : 0;
  if (!values.every(Number.isFinite)) {
    return {
      success: false,
      distanceM: Infinity,
      facingErrorDeg: 180,
      closingSpeedMps: 0,
      recoveryDurationSec: 1.0,
      recoveryPhaseSec: 1.0,
      committedSpeedMps: tacklerSpeed,
    };
  }

  const dx = (input.targetHasBall ? input.targetX : input.ballX) - input.tacklerX;
  const dz = (input.targetHasBall ? input.targetZ : input.ballZ) - input.tacklerZ;
  const distanceM = Math.hypot(dx, dz);
  const targetLength = Math.max(1e-4, distanceM);
  const targetDirX = dx / targetLength;
  const targetDirZ = dz / targetLength;
  const headingRad = (input.tacklerHeadingDeg * Math.PI) / 180;
  const facingX = Math.sin(headingRad);
  const facingZ = Math.cos(headingRad);
  const dot = Math.max(-1, Math.min(1, facingX * targetDirX + facingZ * targetDirZ));
  const facingErrorDeg = (Math.acos(dot) * 180) / Math.PI;
  const closingSpeedMps = (input.tacklerVx - input.targetVx) * targetDirX +
    (input.tacklerVz - input.targetVz) * targetDirZ;
  const maxReachM = input.targetHasBall ? 1.75 : 1.45;
  const hasCommittedVelocity = tacklerSpeed >= 2.8 && closingSpeedMps >= 0.15;
  const success = distanceM <= maxReachM &&
    facingErrorDeg <= 112 &&
    hasCommittedVelocity;
  const recoveryDurationSec = success
    ? 0
    : Math.max(0.8, Math.min(1.2, 0.8 + Math.max(0, tacklerSpeed - 2.8) * 0.12));

  return {
    success,
    distanceM: Number(distanceM.toFixed(3)),
    facingErrorDeg: Number(facingErrorDeg.toFixed(2)),
    closingSpeedMps: Number(closingSpeedMps.toFixed(3)),
    recoveryDurationSec,
    recoveryPhaseSec: recoveryDurationSec,
    committedSpeedMps: Number(tacklerSpeed.toFixed(3)),
  };
}

export interface ShoulderDuelActorInput {
  id: string;
  team: TeamSide;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speedMps: number;
  isShielding?: boolean;
}

export interface ShoulderDuelImpact {
  contact: boolean;
  loserId: string | null;
  nudgeX: number;
  nudgeZ: number;
  displacementM: number;
  intensity: number;
  stumbleDurationSec: number;
}

const noShoulderDuel: ShoulderDuelImpact = {
  contact: false,
  loserId: null,
  nudgeX: 0,
  nudgeZ: 0,
  displacementM: 0,
  intensity: 0,
  stumbleDurationSec: 0,
};

/**
 * Deterministic shoulder-to-shoulder contact classifier.
 * Only parallel running opponents in a close lateral lane produce an impact.
 * Momentum (speed, with a small shielding brace bonus) decides who loses balance.
 */
export function resolveShoulderDuelImpact(
  a: ShoulderDuelActorInput,
  b: ShoulderDuelActorInput
): ShoulderDuelImpact {
  const values = [a.x, a.z, a.vx, a.vz, a.speedMps, b.x, b.z, b.vx, b.vz, b.speedMps];
  if (a.id === b.id || a.team === b.team || !values.every(Number.isFinite)) {
    return { ...noShoulderDuel };
  }

  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.35 || distance > 1.16) return { ...noShoulderDuel };

  const aSpeed = Math.hypot(a.vx, a.vz);
  const bSpeed = Math.hypot(b.vx, b.vz);
  if (aSpeed < 2.1 || bSpeed < 2.1) return { ...noShoulderDuel };

  const aDirX = a.vx / aSpeed;
  const aDirZ = a.vz / aSpeed;
  const bDirX = b.vx / bSpeed;
  const bDirZ = b.vz / bSpeed;
  const parallelDot = aDirX * bDirX + aDirZ * bDirZ;
  if (parallelDot < 0.72) return { ...noShoulderDuel };

  const runAxisX = aDirX + bDirX;
  const runAxisZ = aDirZ + bDirZ;
  const runAxisLength = Math.hypot(runAxisX, runAxisZ);
  if (runAxisLength < 1e-4) return { ...noShoulderDuel };
  const ux = runAxisX / runAxisLength;
  const uz = runAxisZ / runAxisLength;
  const longitudinalGap = Math.abs(dx * ux + dz * uz);
  const lateralGap = Math.abs(dx * uz - dz * ux);
  if (longitudinalGap > 0.92 || lateralGap > 1.08 || lateralGap < 0.30) {
    return { ...noShoulderDuel };
  }

  const momentumA = aSpeed + (a.isShielding ? 0.28 : 0);
  const momentumB = bSpeed + (b.isShielding ? 0.28 : 0);
  const momentumDelta = momentumA - momentumB;
  const absoluteDelta = Math.abs(momentumDelta);
  if (absoluteDelta < 0.24) {
    return {
      contact: true,
      loserId: null,
      nudgeX: 0,
      nudgeZ: 0,
      displacementM: 0,
      intensity: 0,
      stumbleDurationSec: 0,
    };
  }

  const loserIsA = momentumDelta < 0;
  const loserId = loserIsA ? a.id : b.id;
  const awayX = loserIsA ? -dx / distance : dx / distance;
  const awayZ = loserIsA ? -dz / distance : dz / distance;
  const relativeVelocityX = a.vx - b.vx;
  const relativeVelocityZ = a.vz - b.vz;
  const relativeSpeed = Math.hypot(relativeVelocityX, relativeVelocityZ);
  let impactX = relativeSpeed > 0.08 ? relativeVelocityX / relativeSpeed : awayX;
  let impactZ = relativeSpeed > 0.08 ? relativeVelocityZ / relativeSpeed : awayZ;
  if (loserIsA) {
    impactX *= -1;
    impactZ *= -1;
  }
  // Bias the relative-velocity direction away from the winner to avoid a nudge back into contact.
  const awayDot = impactX * awayX + impactZ * awayZ;
  if (awayDot < 0.25) {
    impactX += awayX * (0.25 - awayDot);
    impactZ += awayZ * (0.25 - awayDot);
    const length = Math.hypot(impactX, impactZ);
    impactX /= Math.max(1e-5, length);
    impactZ /= Math.max(1e-5, length);
  }

  const intensity = Math.max(0.15, Math.min(1, absoluteDelta / 2.8));
  return {
    contact: true,
    loserId,
    nudgeX: impactX,
    nudgeZ: impactZ,
    displacementM: Math.max(0.035, Math.min(0.14, 0.035 + intensity * 0.095)),
    intensity,
    stumbleDurationSec: 0.4 + intensity * 0.3,
  };
}
