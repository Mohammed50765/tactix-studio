import { clampToPitchBounds } from './locomotionMath';
import { PitchZoneBounds, MAYDAN_3D_PITCH_BOUNDS } from './types';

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
