import { BallFsmState, BallStateSnapshot, CameraPresetId } from './types';

export type ActionCameraCueKind = 'pass-release' | 'shot-release' | 'first-touch' | 'goal';

export interface ActionCameraBeat {
  kind: ActionCameraCueKind;
  preset: CameraPresetId;
  focusActorId: string | 'ball';
  durationSec: number;
  priority: number;
}

type CameraRelevantBallState = Pick<
  BallStateSnapshot,
  'fsmState' | 'ownerActorId' | 'lastTouchActorId' | 'intendedReceiverId'
>;

/**
 * Maps authoritative ball-FSM transitions to short, deterministic broadcast camera beats.
 * Authored scene-graph episodes keep their own camera cues and do not use this helper.
 */
export function resolveActionCameraBeat(
  previousState: BallFsmState | null,
  ball: CameraRelevantBallState
): ActionCameraBeat | null {
  const nextState = ball.fsmState ?? 'LOOSE';
  if (!previousState || previousState === nextState) return null;

  switch (nextState) {
    case 'GOAL':
      return {
        kind: 'goal',
        preset: 'action_closeup',
        focusActorId: 'ball',
        durationSec: 1.2,
        priority: 4,
      };
    case 'SHOT_FLIGHT':
      return {
        kind: 'shot-release',
        preset: 'low_action',
        focusActorId: 'ball',
        durationSec: 1.05,
        priority: 3,
      };
    case 'PASS_FLIGHT':
      return {
        kind: 'pass-release',
        preset: 'broadcast',
        focusActorId: 'ball',
        durationSec: 0.9,
        priority: 2,
      };
    case 'TRAPPING':
      return {
        kind: 'first-touch',
        preset: 'player_track',
        focusActorId:
          ball.ownerActorId ??
          ball.intendedReceiverId ??
          ball.lastTouchActorId ??
          'ball',
        durationSec: 0.72,
        priority: 2,
      };
    default:
      return null;
  }
}


export interface BallFlightCameraFocus {
  x: number;
  z: number;
  airborne: boolean;
  leadDistance: number;
}

/**
 * Predicts a short, drag-aware horizontal point on an aerial ball's flight path.
 * The camera aims between the current ball position and that future point so fast
 * crosses and shots remain composed without jumping all the way to the landing point.
 */
export function resolveBallFlightCameraFocus(ball: Pick<
  BallStateSnapshot,
  'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'fsmState'
>, leadTimeSec = 0.46, maxLeadDistanceM = 6): BallFlightCameraFocus {
  const x = Number.isFinite(ball.x) ? ball.x : 0;
  const z = Number.isFinite(ball.z) ? ball.z : 0;
  const y = Number.isFinite(ball.y) ? ball.y : 0;
  const vx = Number.isFinite(ball.vx) ? ball.vx : 0;
  const vz = Number.isFinite(ball.vz) ? ball.vz : 0;
  const vy = Number.isFinite(ball.vy) ? ball.vy : 0;
  const airborne =
    ball.fsmState === 'PASS_FLIGHT' ||
    ball.fsmState === 'SHOT_FLIGHT' ||
    y > 0.48 ||
    vy > 1.15;

  if (!airborne) {
    return { x, z, airborne: false, leadDistance: 0 };
  }

  const horizon = Number.isFinite(leadTimeSec)
    ? Math.max(0, Math.min(0.7, leadTimeSec))
    : 0;
  const drag = 0.22;
  const travelScale = horizon > 0
    ? (1 - Math.exp(-drag * horizon)) / drag
    : 0;
  let leadX = vx * travelScale;
  let leadZ = vz * travelScale;
  const leadDistance = Math.hypot(leadX, leadZ);
  const maxLead = Number.isFinite(maxLeadDistanceM)
    ? Math.max(0, Math.min(10, maxLeadDistanceM))
    : 0;

  if (leadDistance > maxLead && leadDistance > 0) {
    const scale = maxLead / leadDistance;
    leadX *= scale;
    leadZ *= scale;
  }

  // Bias slightly toward the predicted point, while retaining the ball's current location.
  return {
    x: x + leadX * 0.58,
    z: z + leadZ * 0.58,
    airborne: true,
    leadDistance: Math.hypot(leadX, leadZ),
  };
}
