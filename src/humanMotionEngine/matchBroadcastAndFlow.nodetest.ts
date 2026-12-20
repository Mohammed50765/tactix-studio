import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine, computeBallSpinStep } from './ballInteractionEngine';
import { CharacterActor } from './characterActor';
import { BALL_RADIUS_M } from './locomotionMath';
import {
  computeCameraFovForAspect,
  computeHorizontalPitchSpanM,
  getCameraPresetAngles,
  resolveCameraTargetForPreset,
} from './sceneManager';
import {
  createScenarioCoopRuntimeState,
  resetScenarioActorsAndBall,
  resolveScenarioStrikeOneShotState,
  stepScenarioSubstep,
} from './scenarioTimeline';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from './tacticalScenarioEngine';
import { computeTeamCooperationDirectives } from './teamCooperationMath';
import { MAYDAN_3D_PITCH_BOUNDS, ScenarioEventCommand, TacticalScenarioDefinition } from './types';

test('scenario timeline selects half-volley only inside the valid bouncing-ball strike window', () => {
  const command: ScenarioEventCommand = {
    id: 'half-volley-test',
    timeSec: 1.0,
    actorId: 'home_st',
    type: 'shoot',
    shotType: 'half-volley',
  };

  assert.equal(resolveScenarioStrikeOneShotState(command, 0.16), 'half_volley_shot');
  assert.equal(resolveScenarioStrikeOneShotState(command, 0.42), 'half_volley_shot');
  assert.equal(resolveScenarioStrikeOneShotState(command, 0.82), 'half_volley_shot');
  assert.equal(resolveScenarioStrikeOneShotState(command, BALL_RADIUS_M), 'kick');
  assert.equal(resolveScenarioStrikeOneShotState(command, 0.9), 'kick');

  const volley: ScenarioEventCommand = { ...command, shotType: 'volley' };
  assert.equal(resolveScenarioStrikeOneShotState(volley, 0.2), 'kick');
  assert.equal(resolveScenarioStrikeOneShotState(volley, 0.6), 'volley_shot');
});

function makePassScenario(): TacticalScenarioDefinition {
  return {
    id: 'test-receiver-stale-lock',
    category: 'attacking',
    titleAr: 'اختبار',
    titleEn: 'Stale lock receiver override test',
    descriptionAr: '',
    descriptionEn: '',
    durationSec: 6,
    loop: false,
    enableTeamCooperation: true,
    pitchBounds: { ...MAYDAN_3D_PITCH_BOUNDS },
    ballStart: { x: 0, y: BALL_RADIUS_M, z: 0.4, ownerActorId: 'home_cm' },
    players: [
      {
        id: 'home_cm',
        label: 'CM',
        jerseyNumber: 8,
        team: 'home',
        role: 'CM',
        startX: 0,
        startZ: 0,
        startHeadingDeg: 0,
        startsWithBall: true,
      },
      {
        id: 'home_rw',
        label: 'RW',
        jerseyNumber: 11,
        team: 'home',
        role: 'RW',
        startX: 8.2,
        startZ: 4.5,
        startHeadingDeg: 180,
      },
      {
        id: 'away_cb',
        label: 'CB',
        jerseyNumber: 4,
        team: 'away',
        role: 'CB',
        startX: 4.0,
        startZ: 12.0,
        startHeadingDeg: 180,
      },
    ],
    events: [
      {
        id: 'pass_to_rw',
        timeSec: 0.4,
        actorId: 'home_cm',
        type: 'pass',
        targetX: 9.0,
        targetZ: 6.2,
        powerMps: 14.0,
        loftMps: 0.5,
      },
    ],
    cameraCues: [{ timeSec: 0, preset: 'broadcast', focusActorId: 'ball' }],
    markers: [],
  };
}

test('matchBroadcastAndFlow: receiver with stale commandLockUntilByActor still intercepts and traps PASS_FLIGHT', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const scenario = makePassScenario();
  const scenarioEngine = new TacticalScenarioEngine('single-player-lab');
  scenarioEngine.loadScenarioDefinition(scenario);
  const actors = scenario.players.map((spec) => new CharacterActor(spec, scene));
  const ballEngine = new BallInteractionEngine();
  const coopState = createScenarioCoopRuntimeState();
  const normTimeMap = new Map<string, number>();

  try {
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, null, null, coopState);

    // Inject a stale long-running lock on the receiver (as if an earlier command froze them)
    coopState.commandLockUntilByActor.set('home_rw', 99.0);

    let sawPassFlight = false;
    let sawTrapOrCarryByReceiver = false;

    const totalSteps = Math.round(3.5 / FIXED_SCENARIO_STEP_DT_SEC);
    for (let i = 0; i < totalSteps; i++) {
      stepScenarioSubstep(
        {
          scenarioEngine,
          actors,
          ballEngine,
          ballNode: null,
          bounds: scenario.pitchBounds,
          coopState,
          normTimeMap,
        },
        FIXED_SCENARIO_STEP_DT_SEC,
        { allowLoop: false, deterministicReplay: true }
      );
      const ball = ballEngine.getState();
      if (ball.fsmState === 'PASS_FLIGHT') {
        sawPassFlight = true;
        // Also assert teamCooperationMath does not emit a directive yanking the intended receiver
        const directives = computeTeamCooperationDirectives({
          actors: actors.map((a) => {
            const st = a.getAgentState();
            return {
              id: a.id,
              team: a.team,
              role: a.role,
              x: st.x,
              z: st.z,
              vx: st.vx,
              vz: st.vz,
              speedMps: st.speedMps,
              headingDeg: st.headingDeg,
              hasBall: ball.ownerActorId === a.id,
              isExplicitlyCommanded: false,
            };
          }),
          playerSpecs: scenario.players,
          ball,
          bounds: scenario.pitchBounds!,
          simTimeSec: scenarioEngine.getCurrentTimeSec(),
          lastPasserId: null,
          timeSinceLastPassSec: 99,
        });
        assert.equal(
          directives.some((d) => d.actorId === ball.intendedReceiverId),
          false,
          'Team cooperation must not hijack the intended pass receiver mid-flight'
        );
      }
      if (
        (ball.fsmState === 'TRAPPING' || ball.fsmState === 'CARRIED') &&
        ball.ownerActorId === 'home_rw'
      ) {
        sawTrapOrCarryByReceiver = true;
        break;
      }
    }

    assert.equal(sawPassFlight, true, 'Expected pass to enter PASS_FLIGHT');
    assert.equal(
      sawTrapOrCarryByReceiver,
      true,
      'Receiver must override stale commandLockUntilByActor and trap/carry the incoming pass'
    );
  } finally {
    for (const a of actors) a.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test('matchBroadcastAndFlow: pending live scripted pass executes even if clip blends early and still respects dead-ball lock', () => {
  const ballEngine = new BallInteractionEngine();
  const warnings: string[] = [];
  ballEngine.setDiagnosticLogger((msg) => warnings.push(msg));

  // Case A: live ball, clip already blended back to 'idle' before contact fallback
  ballEngine.reset(0, 0, 'home_cm');
  const queued = ballEngine.queueContactAction({
    actorId: 'home_cm',
    actionType: 'pass',
    animationState: 'pass',
    targetX: 6,
    targetZ: 8,
    powerMps: 14,
    loftMps: 0.4,
    contactNormalizedTime: 0.45,
    fallbackDurationSec: 0.35,
  });

  const actorProxy = {
    id: 'home_cm',
    team: 'home' as const,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    headingDeg: 0,
    speedMps: 0.5,
    activeAction: 'receive' as const,
  };
  const normMap = new Map<string, number>([['home_cm', 0]]);

  let released = false;
  for (let i = 0; i < 40; i++) {
    const state = ballEngine.step(FIXED_SCENARIO_STEP_DT_SEC, [actorProxy], normMap, null, false);
    if (state.fsmState === 'PASS_FLIGHT') {
      released = true;
      break;
    }
  }
  assert.equal(queued.executed, true);
  assert.equal(released, true, 'Live scripted pass must not be silently dropped on early clip blend');
  assert.equal(ballEngine.getCarrierId(), null, 'Released pass must clear carrier ownership');

  // Case B: ball exits bounds -> OUT_OF_BOUNDS dead-ball lock clears pending pass and logs warning
  ballEngine.reset(MAYDAN_3D_PITCH_BOUNDS.halfWidthM - 0.1, 0, null);
  ballEngine.launchBall({
    x: MAYDAN_3D_PITCH_BOUNDS.halfWidthM - 0.1,
    y: 0.2,
    z: 0,
    vx: 15,
    vy: 0.1,
    vz: 0,
    label: 'Out exit',
  });
  ballEngine.queueContactAction({
    actorId: 'home_cm',
    actionType: 'shoot',
    animationState: 'kick',
    targetX: 0,
    targetZ: MAYDAN_3D_PITCH_BOUNDS.halfLengthM,
    powerMps: 20,
    loftMps: 2,
    contactNormalizedTime: 0.5,
    fallbackDurationSec: 0.4,
  });

  const farActor = { ...actorProxy, x: MAYDAN_3D_PITCH_BOUNDS.halfWidthM - 0.5, z: 0 };
  for (let i = 0; i < 10; i++) {
    ballEngine.step(FIXED_SCENARIO_STEP_DT_SEC, [farActor], normMap, null, false);
  }
  const deadState = ballEngine.getState();
  assert.equal(deadState.fsmState, 'OUT_OF_BOUNDS');
  assert.equal(deadState.disallowCarry, true);
  assert.equal(ballEngine.getCarrierId(), null);
  assert.equal(ballEngine.getPendingActionCount(), 0);
  assert.equal(warnings.length > 0, true, 'Dead-ball cancellation must emit diagnostic warning');
});

test('matchBroadcastAndFlow: 9:16 broadcast framing covers >= 18m width and damps lateral X while preserving 16:9', () => {
  const portraitFov = computeCameraFovForAspect('9:16');
  const landscapeFov = computeCameraFovForAspect('16:9');
  assert.equal(portraitFov > landscapeFov, true);
  assert.equal(landscapeFov, 0.80);

  const portraitBroadcast = getCameraPresetAngles('broadcast', '9:16');
  const portraitOverview = getCameraPresetAngles('tactical_overview', '9:16');
  const landscapeBroadcast = getCameraPresetAngles('broadcast', '16:9');

  assert.equal(portraitBroadcast.beta, 0.9);
  assert.equal(portraitBroadcast.radius, 27.5);
  assert.equal(portraitOverview.radius, 36.5);
  assert.deepEqual(landscapeBroadcast, { alpha: -Math.PI / 2, beta: 1.04, radius: 13.5 });

  const portraitSpanM = computeHorizontalPitchSpanM(9 / 16, portraitFov, portraitBroadcast.radius);
  assert.ok(
    portraitSpanM >= 18,
    `Expected 9:16 broadcast horizontal span >= 18m, got ${portraitSpanM.toFixed(2)}m`
  );

  const dampedTarget = resolveCameraTargetForPreset('broadcast', '9:16', { x: 10, z: 4 });
  assert.equal(dampedTarget.x, 5.0);
  assert.equal(dampedTarget.z, 4);

  const landscapeTarget = resolveCameraTargetForPreset('broadcast', '16:9', { x: 10, z: 4 });
  assert.equal(landscapeTarget.x, 10);
});

test('matchBroadcastAndFlow: export ball transform commit syncs rolling + Magnus spin with zero NaN', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ballNode = new TransformNode('test_ball_node', scene);
  const ballEngine = new BallInteractionEngine();

  try {
    ballEngine.reset(2, 3, 'home_cm', ballNode, null);
    ballEngine.queueContactAction({
      actorId: 'home_cm',
      actionType: 'shoot',
      targetX: 8,
      targetZ: 24,
      powerMps: 18,
      loftMps: 1.5,
      curveSpin: 3.4,
      contactNormalizedTime: 0,
      fallbackDurationSec: 0.35,
    });
    const kicker = {
      id: 'home_cm',
      team: 'home' as const,
      x: 2,
      z: 3,
      vx: 0,
      vz: 0,
      headingDeg: 15,
      speedMps: 1.0,
      activeAction: 'kick' as const,
    };
    ballEngine.step(FIXED_SCENARIO_STEP_DT_SEC, [kicker], new Map([['home_cm', 0]]), null, false);

    const spin = computeBallSpinStep(ballEngine.getState(), 1 / 30);
    assert.equal(spin.hasRoll, true);
    assert.ok(Number.isFinite(spin.rollRad) && spin.rollRad > 0);
    assert.ok(Number.isFinite(spin.yawRad) && Math.abs(spin.yawRad) > 0);

    const beforeQuat = ballNode.rotationQuaternion!.clone();
    ballEngine.syncBallVisualTransform(ballNode, 1 / 30, true, null);
    const afterQuat = ballNode.rotationQuaternion!;

    assert.ok(Number.isFinite(ballNode.position.x));
    assert.ok(Number.isFinite(ballNode.position.y));
    assert.ok(Number.isFinite(ballNode.position.z));
    assert.ok(
      Number.isFinite(afterQuat.x) &&
        Number.isFinite(afterQuat.y) &&
        Number.isFinite(afterQuat.z) &&
        Number.isFinite(afterQuat.w)
    );
    const dot = Math.abs(
      beforeQuat.x * afterQuat.x +
        beforeQuat.y * afterQuat.y +
        beforeQuat.z * afterQuat.z +
        beforeQuat.w * afterQuat.w
    );
    assert.ok(dot < 0.999, 'Ball node quaternion must rotate when committing export spin');

    // Reset must clear spin cleanly back to identity
    ballEngine.reset(0, 0, 'home_cm', ballNode, null);
    assert.ok(Math.abs(ballNode.rotationQuaternion!.w - 1) < 1e-5);
  } finally {
    ballNode.dispose();
    scene.dispose();
    engine.dispose();
  }
});
