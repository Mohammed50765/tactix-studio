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
