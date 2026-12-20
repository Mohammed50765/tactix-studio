import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from './ballInteractionEngine';
import {
  KICK_WINDUP_LEAD_SEC,
  createInitialBallState,
  stepBallPhysics,
} from './ballPhysicsMath';
import { CharacterActor } from './characterActor';
import {
  createScenarioCoopRuntimeState,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from './scenarioTimeline';
import { BALL_RADIUS_M } from './locomotionMath';
import {
  buildPassMoveShootChoreographyScenario,
  evaluateTacticalChoreographyFrame,
} from './tacticalChoreographyAdapter';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from './tacticalScenarioEngine';
import { BallStateSnapshot, MAYDAN_3D_PITCH_BOUNDS } from './types';

function createHeadlessActors(
  scene: Scene,
  scenario: ReturnType<typeof buildPassMoveShootChoreographyScenario>
): CharacterActor[] {
  return scenario.players.map((spec) => new CharacterActor(spec, scene));
}

test('ballSingletonAndFlow: exactly one ball entity exists across init, playback, out-of-bounds, and scenario resets', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ballEngine = new BallInteractionEngine();
  const scenarioA = buildPassMoveShootChoreographyScenario();
  const scenarioB = {
    ...scenarioA,
    id: 'choreo-reset-check',
    ballStart: { x: 0, y: BALL_RADIUS_M, z: 0, ownerActorId: 'home_cm' as string | null },
  };
  const scenarioEngine = new TacticalScenarioEngine('single-player-lab');
  scenarioEngine.loadScenarioDefinition(scenarioA);
  const actors = createHeadlessActors(scene, scenarioA);
  const coopState = createScenarioCoopRuntimeState();
  const normTimeMap = new Map<string, number>();

  try {
    // Confirm actors never create any ball mesh of their own
    const countBallMeshes = () =>
      scene.meshes.filter((m) => /football_mesh|maydan_football/i.test(m.name)).length;
    assert.equal(countBallMeshes(), 0, 'Character actors must not create secondary ball meshes');

    // Initialize and play into out-of-bounds
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, null, null, coopState);
    assert.equal(ballEngine.getCarrierId(), 'home_cm');

    ballEngine.launchBall({
      x: MAYDAN_3D_PITCH_BOUNDS.halfWidthM - 0.5,
      y: 0.25,
      z: 0,
      vx: 14,
      vy: 0.4,
      vz: 0,
      label: 'Test touchline exit',
    });
    for (let i = 0; i < 60; i++) {
      ballEngine.step(FIXED_SCENARIO_STEP_DT_SEC, [], normTimeMap, null, false, undefined, MAYDAN_3D_PITCH_BOUNDS);
    }
    assert.equal(ballEngine.getState().fsmState, 'OUT_OF_BOUNDS');
    assert.equal(ballEngine.getCarrierId(), null);
    assert.equal(countBallMeshes(), 0, 'Out-of-bounds step must never spawn any extra ball mesh');

    // Switch scenario and confirm clean reset unlocks dead-ball lock
    scenarioEngine.loadScenarioDefinition(scenarioB);
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, null, null, coopState);
    assert.equal(ballEngine.getState().fsmState, 'CARRIED');
    assert.equal(ballEngine.getState().disallowCarry, false);
    assert.equal(ballEngine.getCarrierId(), 'home_cm');
    assert.equal(countBallMeshes(), 0, 'Scenario switch must never spawn any extra ball mesh');
  } finally {
    for (const a of actors) a.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test('double-touch and ball-roll keep the carried ball close while moving it across the body', () => {
  const bounds = MAYDAN_3D_PITCH_BOUNDS;
  const makeCarrier = (style: 'double-touch' | 'ball-roll', stridePhase: number) => ({
    id: 'carrier',
    team: 'home' as const,
    x: 0,
    z: -4,
    vx: 0,
    vz: 3.2,
    headingDeg: 0,
    dribbleStyle: style,
    stridePhase,
  });
  const ball = createInitialBallState(0, -3.5, 'carrier');
  const doubleLeft = stepBallPhysics(
    ball, [makeCarrier('double-touch', 0.125)], FIXED_SCENARIO_STEP_DT_SEC, bounds
  );
  const doubleRight = stepBallPhysics(
    ball, [makeCarrier('double-touch', 0.375)], FIXED_SCENARIO_STEP_DT_SEC, bounds
  );
  const rollLeft = stepBallPhysics(
    ball, [makeCarrier('ball-roll', 0.25)], FIXED_SCENARIO_STEP_DT_SEC, bounds
  );
  const rollRight = stepBallPhysics(
    ball, [makeCarrier('ball-roll', 0.75)], FIXED_SCENARIO_STEP_DT_SEC, bounds
  );

  const lateralOf = (state: BallStateSnapshot) => state.x;
  const distanceFromCarrier = (state: BallStateSnapshot) => Math.hypot(state.x, state.z + 4);
  assert.ok(lateralOf(doubleLeft) > lateralOf(doubleRight),
    'Double-touch must push the ball across to the opposite side on alternating beats');
  assert.ok(lateralOf(rollLeft) > lateralOf(rollRight),
    'Ball-roll must drag the ball across the player from one side to the other');
  for (const state of [doubleLeft, doubleRight, rollLeft, rollRight]) {
    assert.equal(state.fsmState, 'CARRIED');
    assert.equal(state.ownerActorId, 'carrier');
    assert.ok(distanceFromCarrier(state) <= 0.64,
      `Close skill move must keep ball within 0.64m, got ${distanceFromCarrier(state).toFixed(3)}m`);
  }
});

test('heavy-touch-recover releases the ball 2–3m ahead and enters loose-ball sprint recovery', () => {
  const bounds = MAYDAN_3D_PITCH_BOUNDS;
  const ball = createInitialBallState(0, -4, 'carrier');
  const carrier = {
    id: 'carrier',
    team: 'home' as const,
    x: 0,
    z: -4,
    vx: 0,
    vz: 4.2,
    headingDeg: 0,
    dribbleStyle: 'heavy-touch-recover' as const,
    stridePhase: 0.22,
  };

  const result = stepBallPhysics(ball, [carrier], FIXED_SCENARIO_STEP_DT_SEC, bounds);
  const aheadDistance = Math.hypot(result.x - carrier.x, result.z - carrier.z);
  const speed = Math.hypot(result.vx, result.vz);

  assert.equal(result.fsmState, 'LOOSE');
  assert.equal(result.ownerActorId, null);
  assert.equal(result.lastTouchActorId, carrier.id);
  assert.equal(result.lastEventLabel, 'HEAVY TOUCH · KNOCK-ON');
  assert.ok(aheadDistance >= 2.0 && aheadDistance <= 2.8,
    `Knock-on distance must be 2–2.8m, got ${aheadDistance.toFixed(3)}m`);
  assert.ok(speed >= 6.8 && speed <= 10.5);
  assert.equal(result.heavyTouchRecoverySec, 0.52);
  assert.ok(result.z > carrier.z, 'A forward-facing player must push the ball upfield');
});

test('ballSingletonAndFlow: OUT_OF_BOUNDS locks carrierId === null and never snaps back to any player foot', () => {
  const bounds = MAYDAN_3D_PITCH_BOUNDS;
  const ballEngine = new BallInteractionEngine();
  ballEngine.launchBall({
    x: bounds.halfWidthM - 0.4,
    y: 0.2,
    z: 2.0,
    vx: 12.0,
    vy: 0.2,
    vz: 0,
    label: 'Touchline exit test',
  });

  // Step until ball exits touchline
  const normTimeMap = new Map<string, number>();
  let sawOob = false;
  for (let i = 0; i < 40; i++) {
    const b = ballEngine.step(FIXED_SCENARIO_STEP_DT_SEC, [], normTimeMap, null, false, undefined, bounds);
    if (b.fsmState === 'OUT_OF_BOUNDS') {
      sawOob = true;
      break;
    }
  }
  assert.equal(sawOob, true, 'Ball crossing touchline must enter OUT_OF_BOUNDS');
  assert.equal(ballEngine.getState().disallowCarry, true);
  assert.equal(ballEngine.getCarrierId(), null);

  // Place a player RIGHT NEXT to the out-of-bounds ball and attempt queued receive/pass actions
  let autoReceived = false;
  const oobPos = ballEngine.getState();
  const nearbyPlayer = {
    id: 'home_cm',
    team: 'home' as const,
    x: oobPos.x - 0.25,
    z: oobPos.z,
    vx: 0,
    vz: 0,
    headingDeg: 90,
    activeAction: 'receive' as const,
    isIntercepting: true,
  };

  const queued = ballEngine.queueContactAction({
    actorId: nearbyPlayer.id,
    actionType: 'receive',
    contactNormalizedTime: 0,
    fallbackDurationSec: 0.2,
  });
  assert.equal(queued.executed, true, 'Dead OUT_OF_BOUNDS ball must refuse queued contact actions');

  const notifyOk = ballEngine.notifyAnimationContactEvent(nearbyPlayer.id, [nearbyPlayer]);
  assert.equal(notifyOk, false, 'Dead OUT_OF_BOUNDS ball must reject animation contact callbacks');

  const startX = ballEngine.getState().x;
  for (let i = 0; i < 120; i++) {
    const b = ballEngine.step(
      FIXED_SCENARIO_STEP_DT_SEC,
      [nearbyPlayer],
      normTimeMap,
      null,
      false,
      () => {
        autoReceived = true;
      },
      bounds
    );
    assert.equal(b.fsmState, 'OUT_OF_BOUNDS');
    assert.equal(b.ownerActorId, null);
    assert.equal(ballEngine.getCarrierId(), null);
    assert.equal(b.disallowCarry, true);
    assert.ok(b.x >= startX - 1e-6, 'Ball moving out over +X touchline must never bounce back inside');
  }
  assert.equal(autoReceived, false, 'Auto-receive must never fire on OUT_OF_BOUNDS ball');

  // Verify endline miss (outside goal mouth) also locks OUT_OF_BOUNDS
  let endlineBall: BallStateSnapshot = {
    ...createInitialBallState(bounds.halfWidthM * 0.65, bounds.halfLengthM - 0.3, null),
    vx: 0,
    vy: 0.5,
    vz: 14,
    fsmState: 'SHOT_FLIGHT',
    possessionState: 'in-flight',
  };
  for (let i = 0; i < 30; i++) {
    endlineBall = stepBallPhysics(endlineBall, [], FIXED_SCENARIO_STEP_DT_SEC, bounds);
  }
  assert.equal(endlineBall.fsmState, 'OUT_OF_BOUNDS');
  assert.equal(endlineBall.ownerActorId, null);
  assert.equal(endlineBall.disallowCarry, true);
  assert.ok(endlineBall.z > bounds.halfLengthM, 'Missed shot must exit past endline instead of bouncing back');
});

test('ballSingletonAndFlow: full dribble -> pass -> receive -> move -> shoot -> goal with 0.22s wind-up lead', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const scenario = buildPassMoveShootChoreographyScenario();
  const scenarioEngine = new TacticalScenarioEngine('single-player-lab');
  scenarioEngine.loadScenarioDefinition(scenario);
  const actors = createHeadlessActors(scene, scenario);
  const ballEngine = new BallInteractionEngine();
  const coopState = createScenarioCoopRuntimeState();
  const normTimeMap = new Map<string, number>();

  const ctx = {
    scenarioEngine,
    actors,
    ballEngine,
    ballNode: null,
    bounds: scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS,
    coopState,
    normTimeMap,
  };

  try {
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, null, null, coopState);

    const cm = actors.find((a) => a.id === 'home_cm')!;
    const st = actors.find((a) => a.id === 'home_st')!;

    let passWindupTime: number | null = null;
    let passReleaseTime: number | null = null;
    let passReceiveTime: number | null = null;
    let passTargetX: number | null = null;
    let passTargetZ: number | null = null;
    let passArrivalError = Infinity;
    let shootWindupTime: number | null = null;
    let shootReleaseTime: number | null = null;
    let sawTrapping = false;
    let goalTime: number | null = null;

    // Also verify tactical choreography adapter flags wind-up cleanly 0.22s before scheduled pass
    const choreoPreview = evaluateTacticalChoreographyFrame({
      scenario,
      simTimeSec: 1.35 - 0.12,
      ball: ballEngine.getState(),
      actorPositions: actors.map((a) => {
        const s = a.getAgentState();
        return { id: a.id, team: a.team, x: s.x, z: s.z };
      }),
    });
    assert.equal(choreoPreview.actorDirectives.get('home_cm')?.windupKick, true);
    assert.equal(choreoPreview.upcomingKickEvents.length, 1);

    const totalSteps = Math.ceil(scenario.durationSec / FIXED_SCENARIO_STEP_DT_SEC);
    for (let i = 0; i < totalSteps; i++) {
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      const t = scenarioEngine.getCurrentTimeSec();
      const b = ballEngine.getState();

      if (passWindupTime === null && cm.animationController.getActiveOneShotName() === 'pass') {
        passWindupTime = t;
      }
      if (b.fsmState === 'PASS_FLIGHT') {
        if (passReleaseTime === null) passReleaseTime = t;
        if (b.passTargetX !== undefined) passTargetX = b.passTargetX;
        if (b.passTargetZ !== undefined) passTargetZ = b.passTargetZ;
      }
      if (
        passReleaseTime !== null &&
        passReceiveTime === null &&
        (b.fsmState === 'TRAPPING' || (b.fsmState === 'CARRIED' && b.ownerActorId === 'home_st'))
      ) {
        passReceiveTime = t;
        if (b.fsmState === 'TRAPPING') sawTrapping = true;
        const stPos = st.getAgentState();
        const receiverCenterDist = Math.hypot(b.x - stPos.x, b.z - stPos.z);
        assert.ok(
          receiverCenterDist <= 0.55,
          `Receiver center trap distance must be <= 0.55m, got ${receiverCenterDist.toFixed(3)}m`
        );
        const headingRad = (stPos.headingDeg * Math.PI) / 180;
        const footAnchorX = stPos.x + Math.sin(headingRad) * 0.45;
        const footAnchorZ = stPos.z + Math.cos(headingRad) * 0.45;
        const footErr = Math.hypot(b.x - footAnchorX, b.z - footAnchorZ);
        const targetErr =
          passTargetX !== null && passTargetZ !== null
            ? Math.hypot(b.x - passTargetX, b.z - passTargetZ)
            : footErr;
        passArrivalError = Math.min(footErr, targetErr);
      }

      if (shootWindupTime === null && st.animationController.getActiveOneShotName() === 'kick') {
        shootWindupTime = t;
      }
      if (shootReleaseTime === null && b.fsmState === 'SHOT_FLIGHT') {
        shootReleaseTime = t;
      }
      if (goalTime === null && b.fsmState === 'GOAL') {
        goalTime = t;
      }

      // After GOAL lock, carrierId must stay null on every single subsequent tick
      if (goalTime !== null) {
        assert.equal(b.fsmState, 'GOAL');
        assert.equal(b.ownerActorId, null);
        assert.equal(ballEngine.getCarrierId(), null);
        assert.equal(b.disallowCarry, true);
      }
    }

    assert.ok(passWindupTime !== null && passReleaseTime !== null, 'Pass wind-up and release must occur');
    assert.ok(
      passWindupTime < passReleaseTime && passReleaseTime - passWindupTime >= KICK_WINDUP_LEAD_SEC - 0.04,
      `Pass wind-up must start ~0.22s before release (got windup=${passWindupTime}, release=${passReleaseTime})`
    );
    assert.ok(passReceiveTime !== null, 'Receiver must cleanly receive the pass');
    assert.equal(sawTrapping, true, 'Receiver must transition through TRAPPING cushion state');
    assert.ok(
      passArrivalError <= 0.40,
      `Pass arrival error must be <= 0.40m, got ${passArrivalError.toFixed(3)}m`
    );

    assert.ok(shootWindupTime !== null && shootReleaseTime !== null, 'Shot wind-up and release must occur');
    assert.ok(
      shootWindupTime < shootReleaseTime && shootReleaseTime - shootWindupTime >= KICK_WINDUP_LEAD_SEC - 0.04,
      `Shot wind-up must start ~0.22s before release (got windup=${shootWindupTime}, release=${shootReleaseTime})`
    );
    assert.ok(goalTime !== null, 'Shot must enter goal net and transition to GOAL');
    assert.equal(ballEngine.getState().inGoalNet, true);
    assert.equal(ballEngine.getState().goalScoredTeam, 'home');
    assert.equal(ballEngine.getCarrierId(), null);
  } finally {
    for (const a of actors) a.dispose();
    scene.dispose();
    engine.dispose();
  }
});
