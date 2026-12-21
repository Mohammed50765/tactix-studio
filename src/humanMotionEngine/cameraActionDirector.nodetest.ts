import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveActionCameraBeat, resolveBallFlightCameraFocus } from './cameraActionDirector';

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


test('aerial camera focus leads fast passes without abandoning the current ball position', () => {
  const focus = resolveBallFlightCameraFocus({
    x: 2,
    y: 2.4,
    z: 5,
    vx: 0,
    vy: 5,
    vz: 18,
    fsmState: 'PASS_FLIGHT',
  });

  assert.equal(focus.airborne, true);
  assert.ok(focus.z > 8 && focus.z < 11, `Expected a composed lead point, got z=${focus.z}`);
  assert.ok(focus.z < 5 + focus.leadDistance, 'Camera focus must remain between current and predicted ball position');
  assert.equal(focus.x, 2);
});

test('aerial camera focus handles fast shots, clamps long leads, and ignores invalid velocity', () => {
  const fastShot = resolveBallFlightCameraFocus({
    x: -3,
    y: 0.9,
    z: 0,
    vx: 25,
    vy: 2,
    vz: 0,
    fsmState: 'SHOT_FLIGHT',
  }, 0.7, 3);

  assert.equal(fastShot.airborne, true);
  assert.ok(fastShot.x > -3);
  assert.ok(fastShot.leadDistance <= 3.000001);

  const invalid = resolveBallFlightCameraFocus({
    x: Number.NaN,
    y: 1.2,
    z: 4,
    vx: Number.POSITIVE_INFINITY,
    vy: Number.NaN,
    vz: -12,
    fsmState: 'PASS_FLIGHT',
  });

  assert.equal(invalid.x, 0);
  assert.ok(Number.isFinite(invalid.z));
  assert.ok(Number.isFinite(invalid.leadDistance));
});

test('grounded possession keeps the camera focus on the actual ball location', () => {
  assert.deepEqual(resolveBallFlightCameraFocus({
    x: 4,
    y: 0.11,
    z: -6,
    vx: 2,
    vy: 0,
    vz: 3,
    fsmState: 'CARRIED',
  }), {
    x: 4,
    z: -6,
    airborne: false,
    leadDistance: 0,
  });
});
