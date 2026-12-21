import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveActionCameraBeat } from './cameraActionDirector';

const ballState = (patch: Partial<{
  fsmState: 'CARRIED' | 'PASS_FLIGHT' | 'TRAPPING' | 'SHOT_FLIGHT' | 'GOAL' | 'OUT_OF_BOUNDS' | 'LOOSE';
  ownerActorId: string | null;
  lastTouchActorId: string | null;
  intendedReceiverId: string | null;
}> = {}) => ({
  fsmState: 'CARRIED' as const,
  ownerActorId: 'player_1',
  lastTouchActorId: 'player_1',
  intendedReceiverId: null,
  ...patch,
});

test('pass release creates one wide broadcast beat focused on the moving ball', () => {
  const cue = resolveActionCameraBeat('CARRIED', ballState({
    fsmState: 'PASS_FLIGHT',
    ownerActorId: null,
    intendedReceiverId: 'striker_1',
  }));

  assert.deepEqual(cue, {
    kind: 'pass-release',
    preset: 'broadcast',
    focusActorId: 'ball',
    durationSec: 0.9,
    priority: 2,
  });
});

test('shot release and goal impact use distinct tighter action beats with rising priority', () => {
  const shot = resolveActionCameraBeat('CARRIED', ballState({
    fsmState: 'SHOT_FLIGHT',
    ownerActorId: null,
  }));
  const goal = resolveActionCameraBeat('SHOT_FLIGHT', ballState({
    fsmState: 'GOAL',
    ownerActorId: null,
  }));

  assert.equal(shot?.kind, 'shot-release');
  assert.equal(shot?.preset, 'low_action');
  assert.equal(shot?.priority, 3);
  assert.equal(goal?.kind, 'goal');
  assert.equal(goal?.preset, 'action_closeup');
  assert.equal(goal?.priority, 4);
  assert.ok((goal?.priority ?? 0) > (shot?.priority ?? 0));
});

test('first touch focuses the receiver who actually owns the trapped ball', () => {
  const cue = resolveActionCameraBeat('PASS_FLIGHT', ballState({
    fsmState: 'TRAPPING',
    ownerActorId: 'receiver_7',
    lastTouchActorId: 'passer_10',
  }));

  assert.equal(cue?.kind, 'first-touch');
  assert.equal(cue?.preset, 'player_track');
  assert.equal(cue?.focusActorId, 'receiver_7');
});

test('first touch falls back through intended receiver and last touch when owner is missing', () => {
  const intended = resolveActionCameraBeat('LOOSE', ballState({
    fsmState: 'TRAPPING',
    ownerActorId: null,
    intendedReceiverId: 'receiver_9',
    lastTouchActorId: 'passer_8',
  }));
  const lastTouch = resolveActionCameraBeat('LOOSE', ballState({
    fsmState: 'TRAPPING',
    ownerActorId: null,
    intendedReceiverId: null,
    lastTouchActorId: 'defender_4',
  }));
  const ball = resolveActionCameraBeat('LOOSE', ballState({
    fsmState: 'TRAPPING',
    ownerActorId: null,
    intendedReceiverId: null,
    lastTouchActorId: null,
  }));

  assert.equal(intended?.focusActorId, 'receiver_9');
  assert.equal(lastTouch?.focusActorId, 'defender_4');
  assert.equal(ball?.focusActorId, 'ball');
});

test('camera director ignores duplicate states and non-cinematic ball transitions', () => {
  assert.equal(resolveActionCameraBeat('PASS_FLIGHT', ballState({ fsmState: 'PASS_FLIGHT' })), null);
  assert.equal(resolveActionCameraBeat('CARRIED', ballState({ fsmState: 'OUT_OF_BOUNDS' })), null);
  assert.equal(resolveActionCameraBeat('TRAPPING', ballState({ fsmState: 'CARRIED' })), null);
  assert.equal(resolveActionCameraBeat(null, ballState({ fsmState: 'SHOT_FLIGHT' })), null);
});
