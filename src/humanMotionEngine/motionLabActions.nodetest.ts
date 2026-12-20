import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeIncomingBallLaunch,
  MOTION_LAB_ACTIONS,
  MOTION_LAB_ACTION_BY_ID,
  shouldReleaseBothFeetForAction,
} from './motionLabActions';
import { MAYDAN_3D_PITCH_BOUNDS } from './types';

test('motion lab catalog covers all football, aerial, defensive, and goalkeeper actions with honest provenance', () => {
  const ids = MOTION_LAB_ACTIONS.map((a) => a.id);
  for (const required of [
    'pass',
    'kick',
    'receive',
    'header',
    'defender_block',
    'defender_intercept',
    'defender_clear',
    'defender_tackle_left',
    'defender_tackle_right',
    'goalkeeper_dive_left',
    'goalkeeper_dive_right',
    'goalkeeper_claim',
    'goalkeeper_punch',
  ] as const) {
    assert.ok(ids.includes(required), `Missing motion lab action: ${required}`);
  }
  assert.equal(MOTION_LAB_ACTION_BY_ID.header.provenance, 'procedural');
  assert.equal(MOTION_LAB_ACTION_BY_ID.goalkeeper_dive_left.provenance, 'procedural');
  assert.equal(MOTION_LAB_ACTION_BY_ID.defender_tackle_right.provenance, 'procedural');
  assert.equal(MOTION_LAB_ACTION_BY_ID.pass.provenance, 'mocap');
  assert.equal(MOTION_LAB_ACTION_BY_ID.kick.provenance, 'mocap');
});

test('diving, sliding, aerial, and goalkeeper claim/punch actions release both Foot IK locks', () => {
  assert.equal(shouldReleaseBothFeetForAction('header'), true);
  assert.equal(shouldReleaseBothFeetForAction('goalkeeper_dive_left'), true);
  assert.equal(shouldReleaseBothFeetForAction('goalkeeper_dive_right'), true);
  assert.equal(shouldReleaseBothFeetForAction('goalkeeper_claim'), true);
  assert.equal(shouldReleaseBothFeetForAction('goalkeeper_punch'), true);
  assert.equal(shouldReleaseBothFeetForAction('defender_tackle_left'), true);
  assert.equal(shouldReleaseBothFeetForAction('defender_tackle_right'), true);

  assert.equal(shouldReleaseBothFeetForAction('pass'), false);
  assert.equal(shouldReleaseBothFeetForAction('kick'), false);
  assert.equal(shouldReleaseBothFeetForAction('receive'), false);
  assert.equal(shouldReleaseBothFeetForAction('defender_block'), false);
  assert.equal(shouldReleaseBothFeetForAction('defender_clear'), false);
  assert.equal(shouldReleaseBothFeetForAction(null), false);
});

test('incoming ball launches stay within pitch bounds and travel toward the athlete', () => {
  const high = computeIncomingBallLaunch({
    actorX: 0,
    actorZ: -4,
    actorHeadingDeg: 0,
    kind: 'high',
    bounds: MAYDAN_3D_PITCH_BOUNDS,
  });
  assert.ok(high.z > -4, 'ball should start in front of athlete facing +Z');
  assert.ok(high.vz < 0, 'ball should travel back toward the athlete');
  assert.ok(high.y >= 1.8, 'aerial launch should start at head height');
  assert.ok(Math.abs(high.x) <= MAYDAN_3D_PITCH_BOUNDS.halfWidthM);
  assert.ok(Math.abs(high.z) <= MAYDAN_3D_PITCH_BOUNDS.halfLengthM);

  const diveLeft = computeIncomingBallLaunch({
    actorX: 0,
    actorZ: -4,
    actorHeadingDeg: 0,
    kind: 'shot-left',
    bounds: MAYDAN_3D_PITCH_BOUNDS,
  });
  assert.ok(diveLeft.vx < 0, 'left shot should drift toward actor left (-X when facing +Z)');
});
