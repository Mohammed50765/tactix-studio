import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFootballContactImpulse, BallActorProxy, PendingFootballContactAction, resolveGoalkeeperDiveSide, resolveGoalkeeperSaveDecision, resolveGoalkeeperSaveOneShotState } from './ballPhysicsMath';
import { computeFootballMotionPose, computeFootballRootOffset, FootballMotionInput } from './footballMotionMath';
import { BallStateSnapshot } from './types';
import { isAirborneHeaderPhase } from './footIkMath';
import { resolveSafeClearanceTarget } from './defensiveMath';
import { MAYDAN_3D_PITCH_BOUNDS } from './types';
import { shouldReleaseBothFeetForAction } from './motionLabActions';

const base: FootballMotionInput = {
  phase: 0.3,
  speedMps: 0.8,
  turnRateDegPerSec: 0,
  locomotionState: 'idle',
  role: 'ST',
  dribbleStyle: null,
  isShielding: false,
  isIntercepting: false,
  isBallCarrier: false,
  ballSide: 1,
  activeAction: null,
  goalkeeperReady: false,
  actionProgress: 0.56,
  strikeFoot: 'right',
};

test('aerial header has a timed jump, trunk drive, neck snap and head contact pose', () => {
  const preLoad = computeFootballMotionPose({ ...base, activeAction: 'header', actionProgress: 0.2 });
  const contact = computeFootballMotionPose({ ...base, activeAction: 'header', actionProgress: 0.56 });
  const landing = computeFootballMotionPose({ ...base, activeAction: 'header', actionProgress: 0.9 });

  assert.ok((contact.Head?.pitchDeg ?? 0) < (preLoad.Head?.pitchDeg ?? 0));
  assert.ok(Math.abs(contact.Neck?.pitchDeg ?? 0) > 5);
  assert.ok(Math.abs(contact.Spine?.pitchDeg ?? 0) > Math.abs(preLoad.Spine?.pitchDeg ?? 0));
  assert.notDeepEqual(landing.LeftLeg, contact.LeftLeg);
  assert.ok(computeFootballRootOffset({ ...base, activeAction: 'header', actionProgress: 0.56 }).y > 0.25);
  assert.ok(computeFootballRootOffset({ ...base, activeAction: 'header', actionProgress: 0.98 }).y < 0.05);
  for (const pose of [preLoad, contact, landing]) {
    for (const angles of Object.values(pose)) {
      for (const value of Object.values(angles ?? {})) {
        assert.ok(Number.isFinite(value));
        assert.ok(Math.abs(value) <= 45.001);
      }
    }
  }
});

test('defensive clearance has a dedicated planted-foot swing distinct from a generic kick', () => {
  const clear = computeFootballMotionPose({ ...base, role: 'CB', activeAction: 'defender_clear', actionProgress: 0.62, strikeFoot: 'left' });
  const kick = computeFootballMotionPose({ ...base, role: 'CB', activeAction: 'kick', actionProgress: 0.62, strikeFoot: 'left' });
  assert.notDeepEqual(clear.LeftUpLeg, kick.LeftUpLeg);
  assert.notDeepEqual(clear.Spine, kick.Spine);
  assert.ok((clear.LeftLeg?.pitchDeg ?? 0) > 0);
});

test('header contact releases the ball from head height with an aerial impulse and records the contact', () => {
  const ball: BallStateSnapshot = {
    x: 0, y: 1.8, z: 0, vx: 0, vy: -1, vz: 0,
    spinX: 0, spinY: 0, spinZ: 0,
    possessionState: 'contested', ownerActorId: null, lastTouchActorId: null,
    lastEventLabel: 'Aerial ball', lastContactNormalizedTime: null,
  };
  const actor: BallActorProxy = {
    id: 'striker_9', team: 'home', x: 0, z: -0.3, vx: 0.2, vz: 0.4,
    headingDeg: 0, activeAction: 'header', actionNormalizedTime: 0.56,
  };
  const action: PendingFootballContactAction = {
    id: 'header_1', actorId: actor.id, actionType: 'header', animationState: 'header',
    targetX: 0, targetZ: 18, powerMps: 12, loftMps: 4.5, curveSpin: 0.1,
    contactNormalizedTime: 0.56, fallbackDurationSec: 0.8, elapsedSec: 0, executed: false,
  };
  const result = applyFootballContactImpulse(ball, actor, action);
  assert.equal(result.y, 1.92);
  assert.equal(result.possessionState, 'in-flight');
  assert.equal(result.ownerActorId, null);
  assert.equal(result.lastTouchActorId, actor.id);
  assert.match(result.lastEventLabel, /^HEADER/);
  assert.ok(result.vy > 0);
  assert.ok(result.vz > 0);
});

test('ground foot IK yields during the airborne header arc and resumes for landing', () => {
  assert.equal(isAirborneHeaderPhase('header', 0.27), false);
  assert.equal(isAirborneHeaderPhase('header', 0.28), true);
  assert.equal(isAirborneHeaderPhase('header', 0.56), true);
  assert.equal(isAirborneHeaderPhase('header', 0.76), true);
  assert.equal(isAirborneHeaderPhase('header', 0.77), false);
  assert.equal(isAirborneHeaderPhase('kick', 0.56), false);
  assert.equal(isAirborneHeaderPhase(null, 0.56), false);
  assert.equal(isAirborneHeaderPhase('header', Number.NaN), false);
});

test('goalkeeper dive side follows predicted shot-plane intersection rather than the ball current position', () => {
  const keeper = {
    keeperX: 0,
    keeperZ: -29,
    headingDeg: 0,
    ballX: 0.4,
    ballZ: -15,
    ballVx: -3.2,
    ballVz: -12,
    goalLineZ: -29.2,
  };

  const predicted = resolveGoalkeeperDiveSide(keeper);
  const stationaryFallback = resolveGoalkeeperDiveSide({
    ...keeper,
    ballVz: 0,
    ballVx: 0,
  });

  assert.equal(predicted, 'left',
    'The shot curves across the keeper to the left side before reaching the goal line');
  assert.equal(stationaryFallback, 'right',
    'Without an incoming trajectory, use the current relative ball position');
  assert.equal(resolveGoalkeeperDiveSide({ ...keeper, headingDeg: 90 }), 'right',
    'Dive side must remain relative to keeper facing direction');
});


test('goalkeeper shot decisions map to distinct low/high dive, parry and tip-over states', () => {
  const keeper = { keeperX: 0, keeperZ: -29, headingDeg: 0, goalLineZ: -29.2 };
  const lowLeft = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: -2.0, ballY: 0.25, ballZ: -26.0,
    ballVx: 0, ballVy: -0.2, ballVz: -12,
  });
  const highRight = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: 0.5, ballY: 2.3, ballZ: -26.0,
    ballVx: 0, ballVy: 0, ballVz: -11,
  });
  const fastWideParry = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: 1.2, ballY: 1.0, ballZ: -25.5,
    ballVx: 0, ballVy: 0, ballVz: -14.5,
  });
  const topCornerTip = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: 2.0, ballY: 2.05, ballZ: -26.0,
    ballVx: 0.1, ballVy: 1.0, ballVz: -10,
  });

  assert.equal(resolveGoalkeeperSaveOneShotState(lowLeft), 'goalkeeper_dive_left_low');
  assert.equal(resolveGoalkeeperSaveOneShotState(highRight), 'goalkeeper_dive_right_high');
  assert.equal(resolveGoalkeeperSaveOneShotState(fastWideParry), 'goalkeeper_parry_right');
  assert.equal(resolveGoalkeeperSaveOneShotState(topCornerTip), 'goalkeeper_tip_over_right');
});

test('airborne goalkeeper save variants release both stance-foot locks during the dive', () => {
  const states = [
    'goalkeeper_dive_left_low',
    'goalkeeper_dive_left_high',
    'goalkeeper_dive_right_low',
    'goalkeeper_dive_right_high',
    'goalkeeper_parry_left',
    'goalkeeper_parry_right',
    'goalkeeper_tip_over_left',
    'goalkeeper_tip_over_right',
  ] as const;
  for (const state of states) {
    assert.equal(shouldReleaseBothFeetForAction(state), true, state);
  }
  assert.equal(shouldReleaseBothFeetForAction('goalkeeper_claim'), true);
  assert.equal(shouldReleaseBothFeetForAction('goalkeeper_punch'), true);
  assert.equal(shouldReleaseBothFeetForAction('pass'), false);
});

test('defensive clearances and defensive headers can never target back toward their own goal', () => {
  const homeClear = resolveSafeClearanceTarget({
    actorX: 2,
    actorZ: 5,
    attackDirection: 1,
    bounds: MAYDAN_3D_PITCH_BOUNDS,
    targetX: 3,
    targetZ: -12,
  });
  const awayClear = resolveSafeClearanceTarget({
    actorX: -2,
    actorZ: -5,
    attackDirection: -1,
    bounds: MAYDAN_3D_PITCH_BOUNDS,
    targetX: -3,
    targetZ: 12,
  });
  const lateralAway = resolveSafeClearanceTarget({
    actorX: 0,
    actorZ: 2,
    attackDirection: -1,
    direction: 'right',
    preferredForwardDistanceM: 8,
    bounds: MAYDAN_3D_PITCH_BOUNDS,
  });

  assert.ok(homeClear.z > 5 && homeClear.forwardProgressM > 0);
  assert.ok(awayClear.z < -5 && awayClear.forwardProgressM > 0);
  assert.ok(lateralAway.z < 2 && lateralAway.x < 0,
    'Away-team right-side clearance must be lateral relative to its attacking direction');
  for (const target of [homeClear, awayClear, lateralAway]) {
    assert.ok(Number.isFinite(target.x) && Number.isFinite(target.z));
    assert.ok(target.forwardProgressM >= 0);
  }
});


test('goalkeeper save decision chooses catch, punch, high tip and low dive from the shot plane', () => {
  const keeper = { keeperX: 0, keeperZ: -29, headingDeg: 0, goalLineZ: -29.2 };

  const catchDecision = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: 0.1, ballY: 0.28, ballZ: -28.35,
    ballVx: 0.1, ballVy: 0, ballVz: -5,
  });
  const punchDecision = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: 0.1, ballY: 0.45, ballZ: -25.5,
    ballVx: 0.1, ballVy: 0, ballVz: -16,
  });
  const tipDecision = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: 2.0, ballY: 2.05, ballZ: -26.0,
    ballVx: 0.1, ballVy: 1.0, ballVz: -10,
  });
  const lowDiveDecision = resolveGoalkeeperSaveDecision({
    ...keeper,
    ballX: -2.0, ballY: 0.25, ballZ: -26.0,
    ballVx: 0, ballVy: -0.2, ballVz: -12,
  });

  assert.equal(catchDecision.action, 'catch');
  assert.equal(punchDecision.action, 'punch');
  assert.equal(tipDecision.action, 'tip');
  assert.equal(tipDecision.heightBand, 'high');
  assert.equal(lowDiveDecision.action, 'dive');
  assert.equal(lowDiveDecision.side, 'left');
  assert.equal(lowDiveDecision.heightBand, 'low');

  for (const decision of [catchDecision, punchDecision, tipDecision, lowDiveDecision]) {
    assert.ok(Number.isFinite(decision.projectedX));
    assert.ok(Number.isFinite(decision.projectedY));
    assert.ok(decision.shotSpeedMps >= 0);
    assert.ok(decision.timeToGoalSec >= 0);
  }
});
