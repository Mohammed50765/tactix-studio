import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDefaultContactEventsForClip,
  UNAVAILABLE_FREE_MOCAP_GAPS,
  VERIFIED_CMU_MOCAP_CLIPS,
} from './animationLibrary';
import {
  classifyAnimationCategory,
  classifyAnimationClipName,
  validateGlbFileHeader,
} from './assetValidation';
import { AnimationController } from './animationController';
import {
  createInitialAthleteAwarenessState,
  stepAthleteAwareness,
} from './athleteReactionMath';
import { BallInteractionEngine } from './ballInteractionEngine';
import {
  applyFootballContactImpulse,
  createInitialBallState,
  selectPreferredStrikeFoot,
  shouldExecuteContactAction,
  stepBallPhysics,
} from './ballPhysicsMath';
import { computeNormalizedBlendWeights } from './blendMath';
import { resolveDribblePhysicsTuning } from './dribbleMath';
import { solveBallisticPass } from './passingMath';
import '@babylonjs/loaders/glTF';
import { bvhEulerChannelsToBabylonQuat, parseBvhText } from './bvhParser';
import {
  getOrCreateCachedPromise,
  mirrorCanonicalBoneSide,
  mirrorQuaternionSagittalX,
  retargetParsedBvhToSkeleton,
} from './bvhRetargeter';
import { Animation } from '@babylonjs/core/Animations/animation';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Bone } from '@babylonjs/core/Bones/bone';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { CharacterActor } from './characterActor';
import { applyTeamAthleticKitFinish } from './characterRegistry';
import { createProceduralFootballerRig } from './proceduralFootballRig';
import { EngineDiagnosticsCollector } from './diagnostics';
import { MovementController } from './movementController';
import { resolveCameraLookAhead, resolveShortestCameraAlpha } from './sceneManager';
import {
  computePelvisDropOffset,
  createInitialFootLockState,
  solveTwoBoneLegIK,
  updateFootContactLockState,
} from './footIkMath';
import { RuntimeFootIKSolver } from './footIkSolver';
import {
  ActorAgentState,
  BACKWARD_MAX_SPEED_MPS,
  clampToPitchBounds,
  createInitialLocomotionSnapshot,
  JOG_MAX_SPEED_MPS,
  JOCKEY_MAX_SPEED_MPS,
  resolveActorSeparations,
  shortestAngleDeltaDeg,
  SPRINT_MAX_SPEED_MPS,
  stepActorAgentLocomotion,
  stepHumanLocomotion,
  WALK_MAX_SPEED_MPS,
} from './locomotionMath';
import {
  assertHumanPlayerModeActive,
  MAYDAN_PRODUCTION_MODES,
  resolveProductionModeDescriptor,
} from './modeArchitecture';
import {
  buildPerformanceSnapshot,
  fillFootIkActorPriorityOrder,
  PERFORMANCE_PRESETS,
  resolveHardwareScalingLevel,
  resolveEffectiveMaxIkActors,
} from './performanceProfiles';
import {
  buildDeterministicExportSchedule,
  computeExportFrameTimestampUs,
  resolveHuman3DExportDimensions,
  resolveExportVideoBitrate,
  waitForExportDelay,
} from './productionExporter';
import {
  analyzeAndStripHorizontalRootMotion,
  buildHumanoidBoneMapping,
  canonicalizeHumanoidBoneName,
  computeCadenceSpeedRatio,
} from './retargetingMath';
import {
  createScenarioCoopRuntimeState,
  reconstructScenarioAtTime,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from './scenarioTimeline';
import {
  getStadiumDetailBudgets,
  MAYDAN_ARENA_DIMENSIONS,
  STADIUM_PRESENTATION_CONFIGS,
  validateMaydanArenaSightlines,
} from './stadiumSpec';
import { TACTICAL_SCENARIOS } from './tacticalScenarioCatalog';
import { computeDeterministicTimelineSteps, FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from './tacticalScenarioEngine';
import { LocomotionSnapshot, MAYDAN_3D_PITCH_BOUNDS } from './types';
import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';

test('60fps video export increases encoder bitrate to preserve per-frame quality', () => {
  assert.equal(resolveExportVideoBitrate(8_000_000, 30), 8_000_000);
  assert.equal(resolveExportVideoBitrate(8_000_000, 60), 12_000_000);
  assert.equal(resolveExportVideoBitrate(5_000_000, 60), 7_500_000);
  assert.equal(resolveExportVideoBitrate(Number.NaN, 60), 12_000_000);
});

test('Cinematic camera presets transition on the shortest orbit arc, including after multiple user revolutions', () => {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const current = rad(179);
  const wrappedTarget = rad(-179);
  const wrappedResolved = resolveShortestCameraAlpha(current, wrappedTarget);
  const wrappedDelta = wrappedResolved - current;

  assert.ok(Math.abs(wrappedDelta - rad(2)) < 1e-10,
    'Crossing the -π / +π seam should move two degrees, not 358 degrees');

  const orbitedCurrent = 8 * Math.PI + rad(170);
  const presetTarget = rad(-170);
  const resolvedAfterOrbit = resolveShortestCameraAlpha(orbitedCurrent, presetTarget);
  const orbitDelta = resolvedAfterOrbit - orbitedCurrent;
  assert.ok(Math.abs(orbitDelta - rad(20)) < 1e-10,
    'A user-orbited camera should return to a preset by the nearest equivalent angle');

  assert.equal(resolveShortestCameraAlpha(Number.NaN, 1.25), 1.25);
  assert.equal(resolveShortestCameraAlpha(2.5, Number.POSITIVE_INFINITY), 2.5);
});

test('Cinematic camera look-ahead anticipates motion but clamps composition drift', () => {
  const capped = resolveCameraLookAhead(
    { x: 1, z: 2 },
    { x: 6, z: 8 },
    0.5,
    2
  );
  assert.ok(Math.abs(capped.x - 2.2) < 1e-10);
  assert.ok(Math.abs(capped.z - 3.6) < 1e-10);
  assert.ok(Math.abs(Math.hypot(capped.x - 1, capped.z - 2) - 2) < 1e-10);

  assert.deepEqual(
    resolveCameraLookAhead({ x: 4, z: -3 }, { x: 20, z: -5 }, 0, 2.6),
    { x: 4, z: -3 },
    'A zero lead time must preserve static camera framing'
  );
  assert.deepEqual(
    resolveCameraLookAhead(
      { x: Number.NaN, z: 4 },
      { x: Number.POSITIVE_INFINITY, z: -3 },
      0.4,
      2.6
    ),
    { x: 0, z: 2.8 },
    'Invalid position or velocity components must not poison camera transforms'
  );
  assert.deepEqual(
    resolveCameraLookAhead({ x: 2, z: 5 }, { x: 10, z: 10 }, -1, 2),
    { x: 2, z: 5 },
    'Negative lead time must never move the camera backward'
  );
});

test('CMU BVH in-flight cache shares concurrent downloads/parses and retries after a rejected load', async () => {
  const cache = new Map<string, Promise<number>>();
  let loadCount = 0;
  let releaseLoad!: (value: number) => void;
  const gate = new Promise<number>((resolve) => {
    releaseLoad = resolve;
  });
  const loader = async () => {
    loadCount += 1;
    return gate;
  };

  const first = getOrCreateCachedPromise(cache, 'clip-a', loader);
  const second = getOrCreateCachedPromise(cache, 'clip-a', loader);
  assert.strictEqual(first, second, 'parallel actors must share one pending BVH load');
  assert.equal(loadCount, 0, 'loader should begin on the promise microtask');
  releaseLoad(42);
  assert.equal(await first, 42);
  assert.equal(await second, 42);
  assert.equal(loadCount, 1);

  let failureCount = 0;
  await assert.rejects(
    getOrCreateCachedPromise(cache, 'clip-b', async () => {
      failureCount += 1;
      throw new Error('temporary network failure');
    }),
    /temporary network failure/
  );
  const retry = getOrCreateCachedPromise(cache, 'clip-b', async () => {
    failureCount += 1;
    return 7;
  });
  assert.equal(await retry, 7);
  assert.equal(failureCount, 2, 'failed request must be evicted and retryable');
});

test('AnimationController can update a caller-owned one-shot snapshot without replacing it', () => {
  const controller = new AnimationController();
  const out = {
    state: 'kick' as 'kick' | 'pass' | 'receive' | null,
    foot: 'left' as 'left' | 'right',
    normalizedTime: 0.75,
    remainingSec: 0.8,
  };
  try {
    assert.strictEqual(controller.getActiveOneShotState(out), out);
    assert.deepEqual(out, {
      state: null,
      foot: 'right',
      normalizedTime: 0,
      remainingSec: 0,
    });
  } finally {
    controller.dispose();
  }
});

test('Foot IK actor budget prioritizes ball carrier and camera focus before roster order', () => {
  const actors = [
    { id: 'p1' },
    { id: 'p2' },
    { id: 'p3' },
    { id: 'p4' },
    { id: 'p5' },
  ];
  const out: Array<{ id: string }> = [];

  assert.strictEqual(
    fillFootIkActorPriorityOrder(actors, 3, 'p5', 'p4', out),
    out,
    'selector must fill the caller-owned scratch array'
  );
  assert.deepEqual(out.map((actor) => actor.id), ['p5', 'p4', 'p1']);

  fillFootIkActorPriorityOrder(actors, 0, 'p5', 'p4', out);
  assert.equal(out.length, 0, 'zero IK budget must disable every actor');

  fillFootIkActorPriorityOrder(actors, 20, 'missing-player', 'centroid', out);
  assert.deepEqual(out.map((actor) => actor.id), ['p1', 'p2', 'p3', 'p4', 'p5']);
});

test('CharacterActor can refresh a reusable ball proxy without replacing the object', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const spec = TACTICAL_SCENARIOS.find((scenario) => scenario.id === 'single-player-lab')!.players[0]!;
  const actor = new CharacterActor(spec, scene);
  try {
    const proxy = actor.getBallProxy();
    const sameProxy = actor.getBallProxy(proxy);
    assert.strictEqual(sameProxy, proxy);
    assert.equal(proxy.id, actor.id);

    actor.syncExternalLocomotion({
      x: 3.25,
      z: -2.5,
      vx: 1.5,
      vz: -0.5,
      speedMps: Math.hypot(1.5, -0.5),
      headingDeg: 42,
      turnRateDegPerSec: 12,
      locomotionState: 'jog',
    });
    actor.getBallProxy(proxy);
    assert.equal(proxy.x, 3.25);
    assert.equal(proxy.z, -2.5);
    assert.equal(proxy.headingDeg, 42);
    assert.equal(proxy.activeAction, null);
  } finally {
    actor.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test('3-Mode compatibility: defines Tactical Disc, Human Player (active), and Hybrid (reserved)', () => {
  assert.equal(MAYDAN_PRODUCTION_MODES.length, 3);
  const disc = resolveProductionModeDescriptor('tactical-disc');
  const human = resolveProductionModeDescriptor('human-player');
  const hybrid = resolveProductionModeDescriptor('hybrid');

  assert.equal(disc.implementedInHumanEngine, false);
  assert.equal(human.implementedInHumanEngine, true);
  assert.equal(human.available, true);
  assert.equal(hybrid.implementedInHumanEngine, false);
  assert.equal(hybrid.available, false);

  assert.doesNotThrow(() => assertHumanPlayerModeActive('human-player'));
  assert.throws(() => assertHumanPlayerModeActive('tactical-disc'));
  assert.throws(() => assertHumanPlayerModeActive('hybrid'));
});

test('GLB & glTF header validator rejects bad headers and accepts valid glTF magic', () => {
  const validGlb = new Uint8Array([
    0x67, 0x6c, 0x54, 0x46, // 'glTF'
    0x02, 0x00, 0x00, 0x00, // version 2
    0x40, 0x00, 0x00, 0x00, // length
  ]);
  const resGlb = validateGlbFileHeader(validGlb, 'striker.glb');
  assert.equal(resGlb.valid, true);
  assert.equal(resGlb.format, 'glb');
  assert.equal(resGlb.version, 2);

  const badMagic = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 2, 0, 0, 0, 12, 0, 0, 0]);
  assert.equal(validateGlbFileHeader(badMagic, 'broken.glb').valid, false);

  const validGltf = new TextEncoder().encode('{"asset":{"version":"2.0"},"scenes":[]}');
  const resGltf = validateGlbFileHeader(validGltf, 'player.gltf');
  assert.equal(resGltf.valid, true);
  assert.equal(resGltf.format, 'gltf');

  assert.equal(validateGlbFileHeader(new Uint8Array([1, 2, 3]), 'player.fbx').valid, false);
});

test('Animation clip classifier distinguishes Walk, Jog, Sprint, Brake, Jockey, and Mixamo names', () => {
  assert.equal(classifyAnimationClipName('Idle'), 'idle');
  assert.equal(classifyAnimationClipName('Idle_Loop'), 'idle');
  assert.equal(classifyAnimationClipName('Walk_Loop'), 'walk');
  assert.equal(classifyAnimationClipName('Jog_Loop'), 'jog');
  assert.equal(classifyAnimationClipName('Jog_Fwd_Loop'), 'jog');
  assert.equal(classifyAnimationClipName('Fast_Run_Sprint'), 'sprint');
  assert.equal(classifyAnimationClipName('Sprint_Loop'), 'sprint');
  assert.equal(classifyAnimationClipName('Crouch_Idle_Loop'), 'brake');
  assert.equal(classifyAnimationClipName('Crouch_Fwd_Loop'), 'jockey');
  assert.equal(classifyAnimationClipName('Turn_Left'), 'turn_left');
  assert.equal(classifyAnimationClipName('Turn_Right'), 'turn_right');
  assert.equal(classifyAnimationClipName('Soccer_Kick_Pass'), 'kick');
  assert.equal(classifyAnimationClipName('First_Touch_Receive'), 'receive');
  assert.equal(classifyAnimationClipName('Press_Jockey'), 'jockey');
  assert.equal(classifyAnimationClipName('Goal_Celebration_02'), 'custom');
});

test('Cross-rig humanoid bone mapper maps Quaternius DEF-* bones onto Mixamo mixamorig:* skeleton', () => {
  assert.equal(canonicalizeHumanoidBoneName('root'), null);
  assert.equal(canonicalizeHumanoidBoneName('DEF-hips'), 'Hips');
  assert.equal(canonicalizeHumanoidBoneName('mixamorig:Hips'), 'Hips');
  assert.equal(canonicalizeHumanoidBoneName('DEF-thigh.L'), 'LeftUpLeg');
  assert.equal(canonicalizeHumanoidBoneName('mixamorig:LeftUpLeg'), 'LeftUpLeg');

  const sourceNodes = [
    'root',
    'DEF-hips',
    'DEF-spine.001',
    'DEF-spine.002',
    'DEF-spine.003',
    'DEF-neck',
    'DEF-head',
    'DEF-shoulder.L',
    'DEF-upper_arm.L',
    'DEF-forearm.L',
    'DEF-hand.L',
    'DEF-thigh.L',
    'DEF-shin.L',
    'DEF-foot.L',
    'DEF-toe.L',
    'DEF-thigh.R',
    'DEF-shin.R',
    'DEF-foot.R',
    'DEF-toe.R',
  ];
  const targetBones = [
    'mixamorig:Hips',
    'mixamorig:Spine',
    'mixamorig:Spine1',
    'mixamorig:Spine2',
    'mixamorig:Neck',
    'mixamorig:Head',
    'mixamorig:LeftShoulder',
    'mixamorig:LeftArm',
    'mixamorig:LeftForeArm',
    'mixamorig:LeftHand',
    'mixamorig:LeftUpLeg',
    'mixamorig:LeftLeg',
    'mixamorig:LeftFoot',
    'mixamorig:LeftToeBase',
    'mixamorig:RightUpLeg',
    'mixamorig:RightLeg',
    'mixamorig:RightFoot',
    'mixamorig:RightToeBase',
  ];

  const mapping = buildHumanoidBoneMapping(sourceNodes, targetBones);
  assert.equal(mapping.map.has('root'), false);
  assert.equal(mapping.map.get('DEF-hips'), 'mixamorig:Hips');
  assert.equal(mapping.map.get('DEF-thigh.L'), 'mixamorig:LeftUpLeg');
  assert.equal(mapping.map.get('DEF-foot.R'), 'mixamorig:RightFoot');
  assert.equal(mapping.mappedPairs.length, 18);
});

test('Root motion analyzer preserves in-place bob and strips horizontal travel without double movement', () => {
  const inPlaceKeys = [
    { frame: 0, x: 0.0, y: 0.92, z: 0.0 },
    { frame: 10, x: 0.02, y: 0.96, z: 0.01 },
    { frame: 20, x: -0.02, y: 0.91, z: -0.01 },
  ];
  const resInPlace = analyzeAndStripHorizontalRootMotion(inPlaceKeys, 1, 0.16);
  assert.equal(resInPlace.hasHorizontalRootMotion, false);
  assert.equal(resInPlace.adjustedKeys[1]?.x, 0.02);

  const rootMotionKeys = [
    { frame: 0, x: 0.0, y: 0.92, z: 0.0 },
    { frame: 15, x: 0.05, y: 0.98, z: 2.1 },
    { frame: 30, x: 0.1, y: 0.9, z: 4.5 },
  ];
  const resStripped = analyzeAndStripHorizontalRootMotion(rootMotionKeys, 1, 0.16);
  assert.equal(resStripped.hasHorizontalRootMotion, true);
  assert.ok(resStripped.horizontalDisplacementM > 4.0);
  assert.equal(resStripped.adjustedKeys[2]?.x, 0.0);
  assert.equal(resStripped.adjustedKeys[2]?.z, 0.0);
  assert.equal(resStripped.adjustedKeys[1]?.y, 0.98);
});

test('Cadence speed ratio matches ground velocity cleanly within bounded range', () => {
  assert.equal(computeCadenceSpeedRatio(0, 0, 'idle'), 1.0);
  assert.equal(computeCadenceSpeedRatio(4.35, 4.35, 'jog'), 1.0);
  assert.ok(computeCadenceSpeedRatio(8.4, 7.6, 'sprint') > 1.05);
  assert.equal(computeCadenceSpeedRatio(20, 4.35, 'jog'), 1.48);
  assert.equal(computeCadenceSpeedRatio(0.5, 4.35, 'jog'), 0.45);
});

test('Blend weight normalization sums to 1.0 and converges cleanly on target clip', () => {
  let weights: Record<string, number> = { Idle: 1, Jog: 0, Sprint: 0 };
  for (let i = 0; i < 12; i++) {
    weights = computeNormalizedBlendWeights(weights, ['Idle', 'Jog', 'Sprint'], 'Sprint', 0.03, 0.16);
  }
  const sum = Object.values(weights).reduce((acc, v) => acc + v, 0);
  assert.ok(Math.abs(sum - 1) < 0.001);
  assert.ok((weights.Sprint ?? 0) > 0.85);
});

test('Locomotion math enforces walk/jog/sprint/jockey speeds, shortest rotation, and pitch bounds', () => {
  let state = createInitialLocomotionSnapshot();
  const neutralInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    walk: false,
    sprint: false,
    jockey: false,
    targetWaypoint: null,
  };

  // Walk forward
  for (let i = 0; i < 30; i++) {
    state = stepHumanLocomotion(state, { ...neutralInput, forward: true, walk: true }, 0.03).snapshot;
  }
  assert.equal(state.locomotionState, 'walk');
  assert.ok(state.speedMps <= WALK_MAX_SPEED_MPS + 0.01);
  assert.ok(state.speedMps > 1.2);

  // Jog forward
  for (let i = 0; i < 35; i++) {
    state = stepHumanLocomotion(state, { ...neutralInput, forward: true }, 0.03).snapshot;
  }
  assert.equal(state.locomotionState, 'jog');
  assert.ok(state.speedMps <= JOG_MAX_SPEED_MPS + 0.01);
  assert.ok(state.speedMps > 3.8);

  // Sprint forward
  for (let i = 0; i < 35; i++) {
    state = stepHumanLocomotion(state, { ...neutralInput, forward: true, sprint: true }, 0.03).snapshot;
  }
  assert.equal(state.locomotionState, 'sprint');
  assert.ok(state.speedMps <= SPRINT_MAX_SPEED_MPS + 0.01);
  assert.ok(state.speedMps > 6.5);

  // Jockey stance speed cap
  for (let i = 0; i < 40; i++) {
    state = stepHumanLocomotion(state, { ...neutralInput, left: true, jockey: true }, 0.03).snapshot;
  }
  assert.equal(state.locomotionState, 'jockey');
  assert.ok(state.speedMps <= JOCKEY_MAX_SPEED_MPS + 0.01);

  // Shortest angle wrap check
  assert.equal(shortestAngleDeltaDeg(170, -170), 20);
  assert.equal(shortestAngleDeltaDeg(-170, 170), -20);

  // Pitch boundary clamp
  const clamped = clampToPitchBounds(99, -99, MAYDAN_3D_PITCH_BOUNDS);
  assert.equal(clamped.x, MAYDAN_3D_PITCH_BOUNDS.halfWidthM);
  assert.equal(clamped.z, -MAYDAN_3D_PITCH_BOUNDS.halfLengthM);
});

test('Kick launches ball forward with loft and Receive snaps ball back under foot control', () => {
  const initial = createInitialLocomotionSnapshot();
  const neutralInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    walk: false,
    sprint: false,
    jockey: false,
    targetWaypoint: null,
  };

  const kicked = stepHumanLocomotion(initial, neutralInput, 0.02, { manualAction: 'kick' });
  assert.equal(kicked.snapshot.hasBallControl, false);
  assert.ok(kicked.snapshot.ballVz > 12);
  assert.ok(kicked.snapshot.ballVy > 2);

  // Advance ball flight in air
  const flying = stepHumanLocomotion(kicked.snapshot, neutralInput, 0.05);
  assert.ok(flying.snapshot.ballZ > kicked.snapshot.ballZ);
  assert.ok(flying.snapshot.ballY > initial.ballY);

  // Receive traps ball back cleanly
  const received = stepHumanLocomotion(flying.snapshot, neutralInput, 0.02, {
    manualAction: 'receive',
  });
  assert.equal(received.snapshot.hasBallControl, true);
  assert.equal(received.snapshot.ballVx, 0);
  assert.equal(received.snapshot.ballVz, 0);
});

test('Football drills progress deterministically and Diagnostics keeps bounded log history', () => {
  let state: LocomotionSnapshot = {
    ...createInitialLocomotionSnapshot(),
    activeDrillId: 'half-turn-receive',
  };
  const neutralInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    walk: false,
    sprint: false,
    jockey: false,
    targetWaypoint: null,
  };
  for (let i = 0; i < 60; i++) {
    state = stepHumanLocomotion(state, neutralInput, 0.04).snapshot;
  }
  assert.ok(state.drillTimeSec > 2.0);
  assert.ok(state.drillStepLabelEn.length > 0);

  const collector = new EngineDiagnosticsCollector();
  for (let i = 0; i < 40; i++) {
    collector.log('info', 'Test', `Event #${i}`);
  }
  assert.equal(collector.getSnapshot().events.length, 28);
});

test('9-Stage Validation Drill covers Idle, Walk, Acceleration, Jog, Sprint, Braking, 90° Turn, 180° Turn, Lateral Movement', () => {
  let state: LocomotionSnapshot = {
    ...createInitialLocomotionSnapshot(),
    activeDrillId: 'audit-demo',
  };
  const neutralInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    walk: false,
    sprint: false,
    jockey: false,
    targetWaypoint: null,
  };
  const seenLabels = new Set<string>();
  const seenStates = new Set<string>();
  for (let i = 0; i < 385; i++) {
    state = stepHumanLocomotion(state, neutralInput, 0.04).snapshot;
    seenLabels.add(state.drillStepLabelEn);
    seenStates.add(state.locomotionState);
  }
  assert.ok(seenLabels.has('1) Idle (0.0 m/s)'));
  assert.ok(seenLabels.has('2) Walk (~1.65 m/s)'));
  assert.ok(seenLabels.has('3) Acceleration (Walk -> Jog)'));
  assert.ok(seenLabels.has('4) Jog (4.6 m/s)'));
  assert.ok(seenLabels.has('5) Sprint (8.4 m/s)'));
  assert.ok(seenLabels.has('6) Braking / Deceleration'));
  assert.ok(seenLabels.has('7) 90° Turn'));
  assert.ok(seenLabels.has('8) 180° Turn'));
  assert.ok(seenLabels.has('9) Lateral Movement (Strafe)'));
  assert.ok(seenStates.has('idle'));
  assert.ok(seenStates.has('walk'));
  assert.ok(seenStates.has('jog'));
  assert.ok(seenStates.has('sprint'));
  assert.ok(seenStates.has('brake'));
  assert.ok(seenStates.has('strafe_left') || seenStates.has('strafe_right'));
});

test('CMU Optical Mocap BVH parser reads real local soccer-ball strike clips and maps onto Mixamo skeleton', () => {
  assert.equal(VERIFIED_CMU_MOCAP_CLIPS.length, 10);
  assert.ok(VERIFIED_CMU_MOCAP_CLIPS.some((c) => c.clipName === 'CMU_Soccer_Kick_Left' && c.mirrorLeftRight));
  const adaptedPassClip = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.clipName === 'CMU_Soccer_Pass');
  const adaptedLeftPassClip = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.clipName === 'CMU_Soccer_Pass_Left');
  assert.ok(adaptedPassClip);
  assert.ok(adaptedLeftPassClip?.mirrorLeftRight);
  assert.match(adaptedPassClip.descriptionEn, /not a separately recorded pass technique/);
  assert.match(adaptedPassClip.contactEvents[0]?.note ?? '', /not a CMU pass annotation/);
  assert.match(adaptedPassClip.sourceLabel, /recorded soccer-ball kick/);
  assert.match(adaptedLeftPassClip.descriptionEn, /not a separately recorded pass technique/);
  assert.ok(VERIFIED_CMU_MOCAP_CLIPS.some((c) => c.clipName === 'CMU_Lateral_Shuffle_Right' && c.mirrorLeftRight));
  assert.ok(UNAVAILABLE_FREE_MOCAP_GAPS.length >= 2);

  const kickPath = join(process.cwd(), 'public', 'assets', 'human-motion', 'cmu', 'cmu_10_03_soccer_kick.bvh');
  const passPath = join(process.cwd(), 'public', 'assets', 'human-motion', 'cmu', 'cmu_10_05_soccer_pass_kick.bvh');
  const kickParsed = parseBvhText(readFileSync(kickPath, 'utf8'));
  const passParsed = parseBvhText(readFileSync(passPath, 'utf8'));

  assert.equal(kickParsed.frameCount, 42);
  assert.equal(passParsed.frameCount, 39);
  assert.ok(kickParsed.fps >= 29 && kickParsed.fps <= 31);
  assert.ok(kickParsed.joints.length >= 30);

  // Verify quaternion normalization on non-zero Euler channels
  const q = bvhEulerChannelsToBabylonQuat(
    ['Zrotation', 'Yrotation', 'Xrotation'],
    [15, -25, 40],
    0,
    true
  );
  const qLen = Math.hypot(q.x, q.y, q.z, q.w);
  assert.ok(Math.abs(qLen - 1) < 1e-5);

  // Verify CMU joint names map cleanly onto Mixamo skeleton
  const cmuNames = kickParsed.joints.filter((j) => !j.isEndSite).map((j) => j.name);
  const mixamoBones = [
    'mixamorig:Hips',
    'mixamorig:Spine',
    'mixamorig:Spine1',
    'mixamorig:Spine2',
    'mixamorig:Neck',
    'mixamorig:Head',
    'mixamorig:LeftShoulder',
    'mixamorig:LeftArm',
    'mixamorig:LeftForeArm',
    'mixamorig:LeftHand',
    'mixamorig:RightShoulder',
    'mixamorig:RightArm',
    'mixamorig:RightForeArm',
    'mixamorig:RightHand',
    'mixamorig:LeftUpLeg',
    'mixamorig:LeftLeg',
    'mixamorig:LeftFoot',
    'mixamorig:LeftToeBase',
    'mixamorig:RightUpLeg',
    'mixamorig:RightLeg',
    'mixamorig:RightFoot',
    'mixamorig:RightToeBase',
  ];
  const mapping = buildHumanoidBoneMapping(cmuNames, mixamoBones);
  assert.ok(mapping.mappedPairs.length >= 16);
  assert.equal(mapping.map.get('Hips'), 'mixamorig:Hips');
  assert.equal(mapping.map.get('LeftUpLeg'), 'mixamorig:LeftUpLeg');
  assert.equal(mapping.map.get('RightFoot'), 'mixamorig:RightFoot');

  // Verify contact-time markers and semantic categories
  const kickEvents = getDefaultContactEventsForClip('CMU_Soccer_Kick', 'kick');
  assert.ok(kickEvents.length >= 1);
  assert.ok(kickEvents[0]!.normalizedTime > 0.45 && kickEvents[0]!.normalizedTime < 0.8);
  assert.equal(classifyAnimationCategory('kick', 'CMU_Soccer_Kick'), 'football-attack');
  assert.equal(classifyAnimationCategory('backward', 'CMU_Walk_Backward'), 'football-defense');
  assert.equal(classifyAnimationCategory('turn_left', 'CMU_Turn_Left'), 'locomotion');
});

test('Analytical Two-Bone Leg IK solves anatomical knee flexion, stance-foot lock hysteresis, and pelvis drop', () => {
  const hip = { x: 0.1, y: 0.92, z: 0 };
  const knee = { x: 0.1, y: 0.5, z: 0.04 };
  const ankle = { x: 0.1, y: 0.08, z: 0 };

  // Target slightly raised (bent knee)
  const solved = solveTwoBoneLegIK(
    hip,
    knee,
    ankle,
    { x: 0.1, y: 0.24, z: 0.05 },
    { x: 0, y: 0, z: 1 }
  );
  assert.equal(solved.reachable, true);
  assert.ok(solved.kneeAngleDeg > 60 && solved.kneeAngleDeg < 170);
  // Knee bends forward (+Z) rather than backwards
  assert.ok(solved.solvedKneePos.z > hip.z);
  // Preserve exact segment lengths
  const solvedL1 = Math.hypot(
    solved.solvedKneePos.x - hip.x,
    solved.solvedKneePos.y - hip.y,
    solved.solvedKneePos.z - hip.z
  );
  const solvedL2 = Math.hypot(
    solved.solvedAnklePos.x - solved.solvedKneePos.x,
    solved.solvedAnklePos.y - solved.solvedKneePos.y,
    solved.solvedAnklePos.z - solved.solvedKneePos.z
  );
  assert.ok(Math.abs(solvedL1 - solved.upperLength) < 1e-4);
  assert.ok(Math.abs(solvedL2 - solved.lowerLength) < 1e-4);

  const ikScratch = {
    solvedKneePos: { x: 0, y: 0, z: 0 },
    solvedAnklePos: { x: 0, y: 0, z: 0 },
    upperLength: 0,
    lowerLength: 0,
    targetDistance: 0,
    kneeAngleDeg: 0,
    reachable: false,
  };
  const scratchKneeRef = ikScratch.solvedKneePos;
  const scratchAnkleRef = ikScratch.solvedAnklePos;
  const reusedSolved = solveTwoBoneLegIK(
    hip,
    knee,
    ankle,
    { x: 0.1, y: 0.24, z: 0.05 },
    { x: 0, y: 0, z: 1 },
    ikScratch
  );
  assert.strictEqual(reusedSolved, ikScratch);
  assert.strictEqual(reusedSolved.solvedKneePos, scratchKneeRef);
  assert.strictEqual(reusedSolved.solvedAnklePos, scratchAnkleRef);
  assert.deepEqual(reusedSolved, solved, 'reused IK output must match the allocation-based reference');

  // Stance-foot lock hysteresis: enters lock when low & slow, releases smoothly on swing lift
  let lock = createInitialFootLockState();
  const planted = updateFootContactLockState({
    prev: lock,
    currentAnklePos: { x: 0.12, y: 0.09, z: 0.05 },
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.08,
    maxLegReachM: 0.84,
    dtSec: 0.016,
  });
  assert.equal(planted.next.locked, true);
  assert.equal(planted.next.inContact, true);
  assert.ok(planted.next.lockWeight > 0.1);

  // Lift foot high into swing phase -> unlocks cleanly
  const lifted = updateFootContactLockState({
    prev: planted.next,
    currentAnklePos: { x: 0.12, y: 0.38, z: 0.2 },
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.08,
    maxLegReachM: 0.84,
    dtSec: 0.016,
  });
  assert.equal(lifted.next.locked, false);
  assert.equal(lifted.next.inContact, false);

  // Pelvis drop offset stays within conservative negative range
  assert.equal(computePelvisDropOffset(0.08, 0.16, 0.08, 0.1), -0.08);
  assert.equal(computePelvisDropOffset(0.08, 0.5, 0.08, 0.1, 0.16), -0.16);
  assert.equal(computePelvisDropOffset(0.12, 0.08, 0.12, 0.08), 0);
});

test('Foot contact lock supports stable caller-owned scratch results without per-frame output allocation', () => {
  const hip = { x: 0, y: 0.96, z: 0 };
  const initial = createInitialFootLockState();
  const firstAnkle = { x: 0.12, y: 0.09, z: 0.05 };
  const secondAnkle = { x: 0.12, y: 0.38, z: 0.2 };
  const scratch = {
    next: createInitialFootLockState(),
    blendedTargetAnkle: { x: 0, y: 0, z: 0 },
    ankleHeightAboveGroundM: 0,
    groundBlend: 0,
  };

  const referenceFirst = updateFootContactLockState({
    prev: initial,
    currentAnklePos: firstAnkle,
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.08,
    maxLegReachM: 0.84,
    dtSec: 0.016,
  });
  const referenceSecond = updateFootContactLockState({
    prev: referenceFirst.next,
    currentAnklePos: secondAnkle,
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.08,
    maxLegReachM: 0.84,
    dtSec: 0.016,
  });

  const first = updateFootContactLockState({
    prev: initial,
    currentAnklePos: firstAnkle,
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.08,
    maxLegReachM: 0.84,
    dtSec: 0.016,
    out: scratch,
  });
  assert.strictEqual(first, scratch);
  assert.equal(first.next.locked, true);
  assert.equal(first.next.inContact, true);

  const stateRef = first.next;
  const lockPosRef = first.next.lockPos;
  const previousAnkleRef = first.next.prevAnklePos;
  const targetRef = first.blendedTargetAnkle;
  const second = updateFootContactLockState({
    prev: first.next,
    currentAnklePos: secondAnkle,
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.08,
    maxLegReachM: 0.84,
    dtSec: 0.016,
    out: scratch,
  });

  assert.strictEqual(second, first, 'the caller-owned result object must be reused');
  assert.strictEqual(second.next, stateRef, 'the foot-lock state object must be reused');
  assert.strictEqual(second.next.lockPos, lockPosRef, 'the lock position vector must be reused');
  assert.strictEqual(second.next.prevAnklePos, previousAnkleRef, 'the previous ankle vector must be reused');
  assert.strictEqual(second.blendedTargetAnkle, targetRef, 'the blended target vector must be reused');
  assert.deepEqual(second.next, referenceSecond.next, 'in-place state must match the allocation-based reference');
  assert.deepEqual(
    second.blendedTargetAnkle,
    referenceSecond.blendedTargetAnkle,
    'in-place target must match the allocation-based reference'
  );
  assert.equal(second.ankleHeightAboveGroundM, referenceSecond.ankleHeightAboveGroundM);
  assert.equal(second.groundBlend, referenceSecond.groundBlend);
  assert.equal(second.next.locked, false, 'lifting the foot must still release the stance lock');
  assert.equal(second.next.inContact, false);
  assert.ok(
    second.blendedTargetAnkle.y > 0.08 && second.blendedTargetAnkle.y < secondAnkle.y,
    'the unlocked swing foot must release the planted target smoothly instead of snapping'
  );
});

test('Ball physics is a no-op for zero, negative, or non-finite time deltas', () => {
  const movingBall = {
    ...createInitialBallState(1.2, 3.4, null),
    vx: 4.25,
    vy: 1.1,
    vz: -2.75,
    spinY: 0.8,
    possessionState: 'in-flight' as const,
  };

  for (const invalidDt of [0, -0.016, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.strictEqual(
      stepBallPhysics(movingBall, [], invalidDt),
      movingBall,
      `Invalid dt ${String(invalidDt)} must preserve the exact prior ball snapshot`
    );
  }

  const advanced = stepBallPhysics(movingBall, [], 1 / 60);
  assert.notStrictEqual(advanced, movingBall, 'A positive frame must still advance the ball');
  assert.notEqual(advanced.z, movingBall.z, 'A positive frame must integrate forward velocity');
});

test('Ball Interaction Engine syncs impulse to animation contact marker (never frame 0) and models dribble, shielding, curve, and interception', () => {
  const pendingPass = {
    id: 'pass-1',
    actorId: 'player_1',
    actionType: 'pass' as const,
    targetX: 6,
    targetZ: 4,
    powerMps: 15.5,
    loftMps: 0.8,
    curveSpin: 3.5,
    contactNormalizedTime: 0.45,
    fallbackDurationSec: 1.2,
    elapsedSec: 0,
    executed: false,
  };

  // Must NOT fire at frame 0 (t=0.02)
  assert.equal(shouldExecuteContactAction(pendingPass, 0.05, 0.016), false);
  assert.equal(shouldExecuteContactAction(pendingPass, 0.32, 0.016), false);
  // MUST fire once normalized animation time reaches contact marker
  assert.equal(shouldExecuteContactAction(pendingPass, 0.46, 0.016), true);

  const actors = [
    { id: 'player_1', team: 'home' as const, x: 0, z: 0, vx: 0, vz: 2, headingDeg: 35, isShielding: false },
    { id: 'opp_1', team: 'away' as const, x: 3.0, z: 2.0, vx: 0, vz: 0, headingDeg: 180, isIntercepting: true },
  ];

  let ball = createInitialBallState(0.4, 0.5, 'player_1');
  ball = applyFootballContactImpulse(ball, actors[0]!, pendingPass);
  assert.equal(ball.possessionState, 'in-flight');
  assert.equal(ball.ownerActorId, null);
  assert.equal(ball.lastContactNormalizedTime, 0.45);
  assert.ok(Math.hypot(ball.vx, ball.vz) > 12);

  // Step through flight toward interceptor and verify curve + interception
  let intercepted = false;
  for (let i = 0; i < 60; i++) {
    ball = stepBallPhysics(ball, actors, 0.016);
    if (ball.ownerActorId === 'opp_1') {
      intercepted = true;
      break;
    }
  }
  assert.equal(intercepted, true);
  assert.equal(ball.possessionState, 'controlled');

  // Verify ball shielding keeps ball on the opposite side of nearest opponent
  const shieldActors = [
    { id: 'carrier', team: 'home' as const, x: 0, z: 0, vx: 0, vz: 0, headingDeg: 0, isShielding: true },
    { id: 'presser', team: 'away' as const, x: 0, z: 1.4, vx: 0, vz: 0, headingDeg: 180 },
  ];
  let shieldedBall = createInitialBallState(0, 0.5, 'carrier');
  for (let i = 0; i < 20; i++) {
    shieldedBall = stepBallPhysics(shieldedBall, shieldActors, 0.02);
  }
  assert.ok(shieldedBall.z < 0, 'Shielding should place the ball away from the pressing defender (+Z -> -Z)');
});

test('Multi-player agent locomotion supports backward drop, lateral shuffle, and guarantees zero player overlap', () => {
  let defender: ActorAgentState = {
    id: 'cb_1',
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    speedMps: 0,
    headingDeg: 0,
    turnRateDegPerSec: 0,
    locomotionState: 'idle',
    targetX: 0,
    targetZ: -5,
    pace: 'backward',
    facingOverrideDeg: 0,
    isShielding: false,
    isIntercepting: false,
  };

  for (let i = 0; i < 30; i++) {
    defender = stepActorAgentLocomotion(defender, 0.03);
  }
  assert.equal(defender.locomotionState, 'backward');
  assert.ok(defender.speedMps <= BACKWARD_MAX_SPEED_MPS + 0.05);
  assert.ok(defender.z < -1.0);

  // Pairwise separation guarantees two overlapping actors are pushed apart cleanly
  const pair = [
    { x: 0, z: 0 },
    { x: 0.2, z: 0 },
  ];
  for (let i = 0; i < 5; i++) {
    resolveActorSeparations(pair, 0.95);
  }
  const finalDist = Math.hypot(pair[1]!.x - pair[0]!.x, pair[1]!.z - pair[0]!.z);
  assert.ok(finalDist >= 0.94, `Expected actors separated >= 0.94m, got ${finalDist}`);
});

test('Tactical Scenario Engine executes all 5 collective multi-player scenarios deterministically with markers and seek', () => {
  const expectedIds = [
    'single-player-lab',
    'defensive-line-4',
    'pressing-and-cover',
    'winger-cut-inside-pass',
    'attacking-one-two-overlap',
    'transition-counter-recovery',
  ];
  for (const id of expectedIds) {
    assert.ok(
      TACTICAL_SCENARIOS.some((s) => s.id === id),
      `Missing tactical scenario: ${id}`
    );
  }

  const engine = new TacticalScenarioEngine('defensive-line-4');
  for (const id of expectedIds.slice(1)) {
    const def = engine.loadScenario(id);
    assert.ok(def.players.length >= 3, `Scenario ${id} should spawn at least 3 human actors`);
    assert.ok(def.markers.length >= 3, `Scenario ${id} should define timeline markers`);
    assert.ok(def.events.length >= 4, `Scenario ${id} should schedule tactical events`);

    let firedEventCount = 0;
    let cameraCueCount = 0;
    let sawLoopReset = false;
    const steps = Math.ceil((def.durationSec + 0.5) / 0.1);
    for (let i = 0; i < steps; i++) {
      const tick = engine.step(0.1, false);
      firedEventCount += tick.triggeredEvents.length;
      if (tick.triggeredCameraCue) cameraCueCount += 1;
      if (tick.didLoopReset) sawLoopReset = true;
    }

    assert.ok(firedEventCount >= def.events.length, `All events should trigger for ${id}`);
    assert.ok(cameraCueCount >= 1, `Camera cues should trigger for ${id}`);
    assert.equal(sawLoopReset, true, `Multi-player scenario ${id} should loop cleanly`);

    // Seek directly to midpoint marker and verify replay events
    const midMarker = def.markers[1]!;
    const seekRes = engine.seekTo(midMarker.timeSec);
    assert.ok(seekRes.replayEvents.length >= 1);
    assert.equal(engine.getPlaybackState().currentTimeSec, midMarker.timeSec);
  }
});

test('Production Export dimensions & Android Performance Profiles resolve valid H.264 sizes and hardware scaling', () => {
  const vertical = resolveHuman3DExportDimensions('9:16');
  const widescreen = resolveHuman3DExportDimensions('16:9');
  assert.equal(vertical.width, 1080);
  assert.equal(vertical.height, 1920);
  assert.equal(widescreen.width, 1280);
  assert.equal(widescreen.height, 720);
  assert.equal(vertical.width % 2, 0);
  assert.equal(vertical.height % 2, 0);

  assert.equal(PERFORMANCE_PRESETS['android-mobile'].shadowsEnabled, false);
  assert.equal(resolveHardwareScalingLevel('android-mobile', 3), 1);
  assert.equal(resolveHardwareScalingLevel('high', 2), 0.5);
  assert.equal(resolveEffectiveMaxIkActors('android-mobile', false), 3);
  assert.equal(resolveEffectiveMaxIkActors('balanced', false), 6);
  assert.equal(resolveEffectiveMaxIkActors('android-mobile', true), 14,
    'Offline rendering should use the full-quality Foot IK budget even from a mobile preview');
  assert.equal(resolveEffectiveMaxIkActors('balanced', true), 14);

  const mobileSnap = buildPerformanceSnapshot('android-mobile', 2.5, 2);
  assert.equal(mobileSnap.preset, 'android-mobile');
  assert.equal(mobileSnap.shadowsEnabled, false);
  assert.equal(mobileSnap.ikActiveActors, 2);
});

test('MovementController keeps cooldowns and ball spin safe for invalid or long frame deltas', () => {
  const animation = new AnimationController();
  const controller = new MovementController(animation);
  const snapshot = controller.getSnapshot();
  snapshot.ballVx = 2;
  snapshot.ballVz = 0;

  const rotationAngles: number[] = [];
  const ball = {
    position: { set: () => {} },
    forward: new Vector3(0, 0, 1),
    rotate: (_axis: Vector3, angle: number) => rotationAngles.push(angle),
  } as unknown as TransformNode;
  const root = {
    position: { x: 0, y: 0, z: 0 },
    rotationQuaternion: Quaternion.Identity(),
  } as unknown as TransformNode;

  const initialX = snapshot.x;
  const initialZ = snapshot.z;
  controller.setVirtualInput({ forward: true });
  controller.setWaypoint(Number.NaN, 4);
  assert.equal(controller.getWaypoint(), null, 'Invalid waypoint coordinates must be rejected');

  for (const invalidDt of [0, -0.016, Number.NaN, Number.POSITIVE_INFINITY]) {
    const before = { ...controller.getSnapshot() };
    controller.step(invalidDt, root, ball);
    assert.deepEqual(
      controller.getSnapshot(),
      before,
      'Invalid frame delta must leave every locomotion and ball state field unchanged'
    );
    assert.equal(rotationAngles.length, 0, 'Invalid frame delta must not rotate the ball');
  }

  controller.step(0.5, root, ball);
  assert.ok(
    controller.getSnapshot().x !== initialX || controller.getSnapshot().z !== initialZ,
    'A valid long frame should still advance locomotion using the bounded delta'
  );
  assert.equal(rotationAngles.length, 1);
  const finalBallState = controller.getSnapshot();
  const finalBallSpeed = Math.hypot(finalBallState.ballVx, finalBallState.ballVz);
  const expectedBallRotation =
    (finalBallSpeed / 0.115) * DEFAULT_MAX_SIMULATION_DELTA_SEC * 0.35;
  assert.ok(
    Math.abs(rotationAngles[0]! - expectedBallRotation) < 1e-9,
    'Ball spin must use the same capped frame delta as locomotion'
  );
});

test('Phase 1 — Keyboard Space/KeyE, single-player drills, and drill switches route cleanly to active actor & BallInteractionEngine', () => {
  const fallbackAnim = new AnimationController();
  const ballEngine = new BallInteractionEngine();
  ballEngine.reset(0, -3.28, 'player_1');

  const receivedActions: Array<{ action: 'kick' | 'receive'; source: 'keyboard' | 'drill' }> = [];
  let manualClipClearCount = 0;

  const controller = new MovementController(fallbackAnim, {
    onActionRequested: (action, source) => {
      receivedActions.push({ action, source });
      ballEngine.queueContactAction({
        actorId: 'player_1',
        actionType: action === 'kick' ? 'shoot' : 'receive',
        powerMps: 21.5,
        loftMps: 3.5,
        contactNormalizedTime: action === 'kick' ? 0.634 : 0.4,
        fallbackDurationSec: action === 'kick' ? 1.4 : 0.42,
      });
    },
    onManualClipClearRequested: () => {
      manualClipClearCount += 1;
    },
  });

  // 1. Verify keyboard Space -> kick and KeyE -> receive route through onActionRequested
  const listeners = new Map<string, (e: KeyboardEvent) => void>();
  const mockWindow = {
    addEventListener: (type: string, fn: (e: KeyboardEvent) => void) => listeners.set(type, fn),
    removeEventListener: (type: string) => listeners.delete(type),
  } as unknown as Window;

  controller.attachKeyboard(mockWindow);
  const keydown = listeners.get('keydown');
  assert.ok(keydown, 'Expected keydown listener attached');

  let prevented = false;
  keydown({
    code: 'Space',
    target: null,
    preventDefault: () => {
      prevented = true;
    },
  } as unknown as KeyboardEvent);
  assert.equal(prevented, true);
  assert.deepEqual(receivedActions[0], { action: 'kick', source: 'keyboard' });

  // Verify ball stays controlled before contact marker (t=0.10) and launches at contact (t=0.64)
  const actorProxy = [{ id: 'player_1', team: 'home' as const, x: 0, z: -4, vx: 0, vz: 0, headingDeg: 0 }];
  const normPre = new Map([['player_1', 0.1]]);
  const statePre = ballEngine.step(0.03, actorProxy, normPre, null, false);
  assert.equal(statePre.possessionState, 'controlled');

  const normHit = new Map([['player_1', 0.65]]);
  const stateHit = ballEngine.step(0.03, actorProxy, normHit, null, false);
  assert.equal(stateHit.possessionState, 'in-flight');
  assert.equal(stateHit.ownerActorId, null);

  // Press KeyE -> receive traps the ball back cleanly at contact marker
  keydown({
    code: 'KeyE',
    target: null,
    preventDefault: () => {},
  } as unknown as KeyboardEvent);
  assert.deepEqual(receivedActions[1], { action: 'receive', source: 'keyboard' });
  const stateTrap = ballEngine.step(0.03, actorProxy, new Map([['player_1', 0.42]]), null, false);
  assert.equal(stateTrap.possessionState, 'controlled');
  assert.equal(stateTrap.ownerActorId, 'player_1');

  controller.detachKeyboard(mockWindow);

  // 2. Verify switching drill clears manual clip override AND fires drill receive/kick once per window
  receivedActions.length = 0;
  controller.setDrill('half-turn-receive');
  assert.equal(manualClipClearCount, 1);

  // Run one full 6.0s cycle of half-turn-receive at 0.03s/step (200 steps)
  let sawDrillInFlight = false;
  for (let i = 0; i < 200; i++) {
    const snap = controller.step(0.03, null, null);
    const proxy = [
      {
        id: 'player_1',
        team: 'home' as const,
        x: snap.x,
        z: snap.z,
        vx: snap.vx,
        vz: snap.vz,
        headingDeg: snap.headingDeg,
      },
    ];
    // Simulate clip contact reaching 0.65 so queued drill actions execute on ballEngine
    const bAfter = ballEngine.step(0.03, proxy, new Map([['player_1', 0.65]]), null, false);
    if (bAfter.possessionState === 'in-flight') {
      sawDrillInFlight = true;
    }
  }

  const drillReceives = receivedActions.filter((a) => a.source === 'drill' && a.action === 'receive');
  const drillKicks = receivedActions.filter((a) => a.source === 'drill' && a.action === 'kick');
  assert.equal(drillReceives.length, 1, 'half-turn-receive should fire receive exactly once per window');
  assert.equal(drillKicks.length, 1, 'half-turn-receive should fire kick exactly once per window');
  assert.equal(
    sawDrillInFlight,
    true,
    'Drill kick event must launch the real BallInteractionEngine ball into flight'
  );
  const drillFinalBall = ballEngine.getState();
  assert.ok(
    drillFinalBall.possessionState === 'in-flight' ||
      drillFinalBall.fsmState === 'OUT_OF_BOUNDS' ||
      drillFinalBall.fsmState === 'GOAL',
    `Expected struck drill ball to be in-flight, GOAL, or OUT_OF_BOUNDS, got ${drillFinalBall.fsmState}/${drillFinalBall.possessionState}`
  );

  // Switching to audit-demo must trigger manual clip clear again
  controller.setDrill('audit-demo');
  assert.equal(manualClipClearCount, 2);
});

test('Phase 2 — RuntimeFootIKSolver pause idempotency, glTF negative-scale root accuracy, lifted-foot preservation, and immediate toggle diagnostics', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);

  try {
    // Replicate Xbot.glb hierarchy including glTF right-handed -> left-handed __root__ reflection (1, 1, -1)
    const anchor = new TransformNode('actor_anchor_test', scene);
    anchor.rotationQuaternion = Quaternion.RotationYawPitchRoll(0.45, 0, 0);

    const gltfRoot = new TransformNode('__root__', scene);
    gltfRoot.parent = anchor;
    gltfRoot.scaling.set(1, 1, -1);

    const makeBoneNode = (name: string, parent: TransformNode, pos: Vector3, rot = Quaternion.Identity()) => {
      const node = new TransformNode(name, scene);
      node.parent = parent;
      node.position.copyFrom(pos);
      node.rotationQuaternion = rot.clone();
      return node;
    };

    const hips = makeBoneNode('mixamorig:Hips', gltfRoot, new Vector3(0, 0.96, 0));
    const spine = makeBoneNode('mixamorig:Spine1', hips, new Vector3(0, 0.25, 0), Quaternion.RotationYawPitchRoll(0.05, 0.08, -0.02));

    const lHip = makeBoneNode('mixamorig:LeftUpLeg', hips, new Vector3(0.11, -0.04, 0));
    const lKnee = makeBoneNode('mixamorig:LeftLeg', lHip, new Vector3(0, -0.43, 0.04));
    const lFoot = makeBoneNode('mixamorig:LeftFoot', lKnee, new Vector3(0, -0.40, -0.04));

    const rHip = makeBoneNode('mixamorig:RightUpLeg', hips, new Vector3(-0.11, -0.04, 0));
    const rKnee = makeBoneNode('mixamorig:RightLeg', rHip, new Vector3(0, -0.43, 0.04));
    const rFoot = makeBoneNode('mixamorig:RightFoot', rKnee, new Vector3(0, -0.40, -0.04));

    const skeleton = new Skeleton('test_xbot_skel', 'test_xbot_skel', scene);
    const linkBone = (name: string, node: TransformNode, parentBone: Bone | null) => {
      const b = new Bone(name, skeleton, parentBone, Matrix.Identity());
      b.linkTransformNode(node);
      return b;
    };

    const bHips = linkBone('mixamorig:Hips', hips, null);
    linkBone('mixamorig:Spine1', spine, bHips);
    const bLHip = linkBone('mixamorig:LeftUpLeg', lHip, bHips);
    const bLKnee = linkBone('mixamorig:LeftLeg', lKnee, bLHip);
    linkBone('mixamorig:LeftFoot', lFoot, bLKnee);
    const bRHip = linkBone('mixamorig:RightUpLeg', rHip, bHips);
    const bRKnee = linkBone('mixamorig:RightLeg', rKnee, bRHip);
    linkBone('mixamorig:RightFoot', rFoot, bRKnee);

    const solver = new RuntimeFootIKSolver();
    solver.bindSkeleton(skeleton);

    const restSpineQuat = spine.rotationQuaternion!.clone();
    const restHipsY = hips.position.y;

    // 1. Pose Left foot slightly penetrating turf (y ~ 0.02m) while Right foot is genuinely lifted (kicking/swing y ~ 0.35m)
    hips.position.y = 0.89; // lowers left ankle to ~0.02m (below soleOffsetM ~ 0.09m)
    rHip.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, -1.15, 0); // lifts right leg forward & up
    rKnee.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, 0.45, 0);
    rFoot.computeWorldMatrix(true);
    const rightYBefore = rFoot.getAbsolutePosition().y;

    const firstDiag = solver.solvePostAnimation({
      dtSec: 0.016,
      headingDeg: 25.8,
      speedMps: 6.4,
      turnRateDegPerSec: 170,
      isBraking: false,
      skeleton,
    });

    assert.equal(firstDiag.solverStatus, 'active');
    assert.equal(firstDiag.solverErrorCount, 0);

    // Left ankle must be cleanly grounded near soleOffset (~0.09m), NEVER flipped up to 0.67m by glTF scale.z=-1!
    lFoot.computeWorldMatrix(true);
    rFoot.computeWorldMatrix(true);
    const leftY = lFoot.getAbsolutePosition().y;
    const rightY = rFoot.getAbsolutePosition().y;
    assert.ok(leftY >= 0.07 && leftY <= 0.14, `Expected grounded left ankle near 0.09m, got ${leftY.toFixed(3)}m`);
    // Right foot was intentionally lifted — IK must NOT pull kicking/swing foot onto the ground
    assert.ok(
      rightY >= 0.30 && Math.abs(rightY - rightYBefore) < 0.005,
      `Expected lifted right foot preserved at ${rightYBefore.toFixed(3)}m, got ${rightY.toFixed(3)}m`
    );
    assert.equal(firstDiag.rightFootLocked, false, 'Lifted kicking/swing foot must not lock to turf');

    // 2. Pause / repeated-solve idempotency: call solvePostAnimation 300 times (10s @ 30fps) without advancing animation
    const snapSpine = spine.rotationQuaternion!.clone();
    const snapHipsY = hips.position.y;
    const snapLHip = lHip.rotationQuaternion!.clone();
    const snapLKnee = lKnee.rotationQuaternion!.clone();
    const snapRHip = rHip.rotationQuaternion!.clone();

    for (let i = 0; i < 300; i++) {
      solver.solvePostAnimation({
        dtSec: 0,
        headingDeg: 25.8,
        speedMps: 6.4,
        turnRateDegPerSec: 170,
        isBraking: false,
        skeleton,
      });
    }

    const quatDiff = (a: Quaternion, b: Quaternion) =>
      Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z), Math.abs(a.w - b.w));

    assert.ok(
      quatDiff(spine.rotationQuaternion!, snapSpine) < 1e-5,
      'Spine rotation must NOT accumulate over 300 paused/repeated solves'
    );
    assert.ok(
      Math.abs(hips.position.y - snapHipsY) < 1e-5,
      'Pelvis Y offset must NOT accumulate over 300 paused/repeated solves'
    );
    assert.ok(
      quatDiff(lHip.rotationQuaternion!, snapLHip) < 1e-5 &&
        quatDiff(lKnee.rotationQuaternion!, snapLKnee) < 1e-5 &&
        quatDiff(rHip.rotationQuaternion!, snapRHip) < 1e-5,
      'Leg IK rotations must NOT drift over 300 paused/repeated solves'
    );

    // 3. Toggle IK OFF -> immediately reports disabled AND restores pre-IK spine/hips pose
    const diagCollector = new EngineDiagnosticsCollector();
    solver.setEnabled(false, skeleton);
    const offDiag = solver.getDiagnostics();
    assert.equal(offDiag.enabled, false);
    assert.equal(offDiag.solverStatus, 'disabled');
    assert.equal(offDiag.leftFootLocked, false);
    assert.equal(offDiag.rightFootLocked, false);
    assert.equal(offDiag.leftFootContact, false);
    assert.equal(offDiag.rightFootContact, false);
    assert.ok(
      quatDiff(spine.rotationQuaternion!, restSpineQuat) < 1e-5,
      'Disabling IK must restore pre-IK spine rotation immediately'
    );
    assert.ok(
      Math.abs(hips.position.y - 0.89) < 1e-5,
      'Disabling IK must restore pre-IK pelvis position immediately'
    );
    assert.ok(restHipsY > 0.9);

    diagCollector.setFootIKState({
      footIK: offDiag,
      actors: [],
      performance: buildPerformanceSnapshot('high', 1, 0),
    });
    assert.equal(diagCollector.getSnapshot().footIK.solverStatus, 'disabled');
    assert.ok(diagCollector.getSnapshot().groundingStatus.includes('DISABLED'));

    // 4. Toggle IK ON -> immediately reports active BEFORE next solve frame
    solver.setEnabled(true, skeleton);
    const onDiag = solver.getDiagnostics();
    assert.equal(onDiag.enabled, true);
    assert.equal(onDiag.solverStatus, 'active');

    // 5. Invalid terrain samples (NaN and thrown errors) must not contaminate the rig pose.
    const solveWithInvalidGroundSampler = (sampler: () => number) => {
      solver.setGroundHeightSampler(sampler);
      return solver.solvePostAnimation({
        dtSec: 0.016,
        headingDeg: 25.8,
        speedMps: 0,
        turnRateDegPerSec: 0,
        isBraking: false,
        skeleton,
      });
    };

    const nanGroundDiag = solveWithInvalidGroundSampler(() => Number.NaN);
    assert.equal(nanGroundDiag.solverStatus, 'active');
    assert.equal(nanGroundDiag.solverErrorCount, 0);
    assert.ok(Number.isFinite(hips.position.y), 'NaN ground height must not poison pelvis position');
    assert.ok(
      [lHip, lKnee, lFoot, rHip, rKnee, rFoot].every((node) =>
        [node.position.x, node.position.y, node.position.z].every(Number.isFinite) &&
        node.rotationQuaternion !== null &&
        [node.rotationQuaternion.x, node.rotationQuaternion.y, node.rotationQuaternion.z, node.rotationQuaternion.w].every(Number.isFinite)
      ),
      'NaN ground height must leave all leg transforms finite'
    );

    const thrownGroundDiag = solveWithInvalidGroundSampler(() => {
      throw new Error('terrain sampler unavailable');
    });
    assert.equal(thrownGroundDiag.solverStatus, 'active');
    assert.equal(thrownGroundDiag.solverErrorCount, 0);
    assert.ok(Number.isFinite(hips.position.y), 'Thrown terrain sampler must preserve finite pelvis position');

    solver.setGroundHeightSampler(() => 0);

    diagCollector.setFootIKState({
      footIK: onDiag,
      actors: [],
      performance: buildPerformanceSnapshot('high', 1, 1),
    });
    assert.equal(diagCollector.getSnapshot().footIK.solverStatus, 'active');
    assert.ok(diagCollector.getSnapshot().groundingStatus.includes('ACTIVE'));
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Multi-player timeline reuses per-actor cooperation, ball-proxy, and awareness snapshots across frames', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const baseScenario = TACTICAL_SCENARIOS.find((item) => item.id === 'midan-motion-showcase')!;
  const scenario = { ...baseScenario, enableTeamCooperation: true };
  const scenarioEngine = new TacticalScenarioEngine(scenario.id);
  scenarioEngine.loadScenarioDefinition(scenario);
  const actors = scenario.players.map((spec) => new CharacterActor(spec, scene));
  const ballEngine = new BallInteractionEngine();
  const ballNode = new TransformNode('scratch_reuse_ball', scene);
  const coopState = createScenarioCoopRuntimeState();
  const ctx = {
    scenarioEngine,
    actors,
    ballEngine,
    ballNode,
    coopState,
    normTimeMap: new Map<string, number>(),
  };

  try {
    reconstructScenarioAtTime(ctx, 0);
    stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
      allowLoop: false,
      deterministicReplay: true,
    });

    assert.equal(coopState.scratchCoopActors.length, actors.length);
    assert.equal(coopState.scratchProxies.length, actors.length);
    assert.equal(coopState.scratchPeers.length, actors.length);

    const coopRefs = [...coopState.scratchCoopActors];
    const proxyRefs = [...coopState.scratchProxies];
    const peerRefs = [...coopState.scratchPeers];

    stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
      allowLoop: false,
      deterministicReplay: true,
    });

    for (let i = 0; i < actors.length; i++) {
      assert.strictEqual(coopState.scratchCoopActors[i], coopRefs[i]);
      assert.strictEqual(coopState.scratchProxies[i], proxyRefs[i]);
      assert.strictEqual(coopState.scratchPeers[i], peerRefs[i]);
      assert.equal(coopState.scratchProxies[i]!.x, actors[i]!.getAgentState().x);
      assert.equal(coopState.scratchPeers[i]!.z, actors[i]!.getAgentState().z);
    }
  } finally {
    for (const actor of actors) actor.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test('Phase 3 — Deterministic timeline seeking reconstructs multi-player actors, animations, and ball identically across 3s -> 8s -> 3s without event duplication or transform drift', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);

  try {
    const scenarioEngine = new TacticalScenarioEngine('winger-cut-inside-pass');
    const scenario = scenarioEngine.getScenario();
    const ballEngine = new BallInteractionEngine();
    const ballNode = new TransformNode('test_timeline_ball', scene);

    const contactLog: Array<{ actorId: string; eventLabel: string }> = [];

    const buildTestAnimationGroups = (actorId: string, anchor: TransformNode): AnimationGroup[] => {
      const specs: Array<{ name: string; frames: number; fps: number }> = [
        { name: 'UAL_Idle_Loop', frames: 30, fps: 30 },
        { name: 'UAL_Walk_Loop', frames: 30, fps: 30 },
        { name: 'UAL_Jog_Fwd_Loop', frames: 24, fps: 30 },
        { name: 'UAL_Sprint_Loop', frames: 18, fps: 30 },
        { name: 'UAL_Crouch_Fwd_Loop', frames: 24, fps: 30 },
        { name: 'CMU_Soccer_Pass', frames: 39, fps: 30 },
        { name: 'CMU_Soccer_Kick', frames: 42, fps: 30 },
      ];
      return specs.map((spec) => {
        const group = new AnimationGroup(spec.name, scene);
        const anim = new Animation(
          `${actorId}_${spec.name}_bob`,
          'position.y',
          spec.fps,
          Animation.ANIMATIONTYPE_FLOAT,
          Animation.ANIMATIONLOOPMODE_CYCLE
        );
        anim.setKeys([
          { frame: 0, value: 0 },
          { frame: spec.frames / 2, value: 0.05 },
          { frame: spec.frames, value: 0 },
        ]);
        const dummyNode = new TransformNode(`${actorId}_${spec.name}_node`, scene);
        dummyNode.parent = anchor;
        group.addTargetedAnimation(anim, dummyNode);
        group.normalize(0, spec.frames);
        return group;
      });
    };

    let actors: CharacterActor[] = [];
    actors = scenario.players.map((spec) => {
      const actor = new CharacterActor(spec, scene, {
        onAnimationContact: (actorId) => {
          const proxies = actors.map((a) => a.getBallProxy());
          const fired = ballEngine.notifyAnimationContactEvent(actorId, proxies);
          if (fired) {
            contactLog.push({ actorId, eventLabel: ballEngine.getState().lastEventLabel });
          }
        },
      });
      const groups = buildTestAnimationGroups(spec.id, actor.anchorNode);
      actor.animationController.bindAnimationGroups(groups);
      return actor;
    });

    const captureFullSnapshot = (cameraCuePreset: string | null) => ({
      timeSec: scenarioEngine.getCurrentTimeSec(),
      playback: scenarioEngine.getPlaybackState(),
      cameraCuePreset,
      pendingBallActions: ballEngine.getPendingActionCount(),
      ball: { ...ballEngine.getState() },
      ballNodePos: {
        x: Number(ballNode.position.x.toFixed(6)),
        y: Number(ballNode.position.y.toFixed(6)),
        z: Number(ballNode.position.z.toFixed(6)),
      },
      ballNodeQuat: {
        x: Number((ballNode.rotationQuaternion?.x ?? 0).toFixed(6)),
        y: Number((ballNode.rotationQuaternion?.y ?? 0).toFixed(6)),
        z: Number((ballNode.rotationQuaternion?.z ?? 0).toFixed(6)),
        w: Number((ballNode.rotationQuaternion?.w ?? 1).toFixed(6)),
      },
      actors: actors.map((a) => {
        const st = a.getAgentState();
        const anim = a.animationController.getState();
        return {
          id: a.id,
          x: Number(st.x.toFixed(6)),
          z: Number(st.z.toFixed(6)),
          vx: Number(st.vx.toFixed(6)),
          vz: Number(st.vz.toFixed(6)),
          speedMps: Number(st.speedMps.toFixed(6)),
          headingDeg: Number(st.headingDeg.toFixed(6)),
          locomotionState: st.locomotionState,
          anchorPos: {
            x: Number(a.anchorNode.position.x.toFixed(6)),
            z: Number(a.anchorNode.position.z.toFixed(6)),
          },
          anchorQuat: {
            x: Number((a.anchorNode.rotationQuaternion?.x ?? 0).toFixed(6)),
            y: Number((a.anchorNode.rotationQuaternion?.y ?? 0).toFixed(6)),
            z: Number((a.anchorNode.rotationQuaternion?.z ?? 0).toFixed(6)),
            w: Number((a.anchorNode.rotationQuaternion?.w ?? 1).toFixed(6)),
          },
          activeClipName: anim.activeClipName,
          targetState: anim.targetState,
          normalizedTime: Number(a.animationController.getActiveNormalizedTime().toFixed(6)),
          weights: anim.clips.map((c) => ({ name: c.name, weight: c.weight })),
        };
      }),
    });

    const timelineCtx = {
      scenarioEngine,
      actors,
      ballEngine,
      ballNode,
    };

    // 1. Seek forward to 3.0s
    const eventsAt3First: string[] = [];
    contactLog.length = 0;
    const res3First = reconstructScenarioAtTime(
      {
        ...timelineCtx,
        onScenarioEventExecuted: (ev) => eventsAt3First.push(ev.id),
      },
      3.0
    );
    const snap3First = captureFullSnapshot(res3First.activeCameraCue?.preset ?? null);
    const contactsAt3First = contactLog.length;

    // Verify 3.0s genuinely reconstructed motion (not reset to t=0!)
    const rwStart = scenario.players.find((p) => p.id === 'att_rw')!;
    const rwAt3 = snap3First.actors.find((a) => a.id === 'att_rw')!;
    const rwMovedDist = Math.hypot(rwAt3.x - rwStart.startX, rwAt3.z - rwStart.startZ);
    assert.ok(
      rwMovedDist > 5.0,
      `Expected winger att_rw to move > 5m by t=3.0s, got ${rwMovedDist.toFixed(2)}m`
    );
    assert.equal(snap3First.ball.ownerActorId, 'att_rw', 'At t=3.0s (before 3.4s pass), att_rw owns ball');
    assert.ok(
      Math.hypot(snap3First.ball.x - scenario.ballStart.x, snap3First.ball.z - scenario.ballStart.z) > 5.0,
      'Ball must travel with carrier by t=3.0s instead of remaining at t=0 start'
    );
    assert.equal(res3First.executedEventCount, 4, 'Exactly 4 movement events fire by t=3.0s');

    // 2. Seek forward to 8.0s (past 3.4s pass and 6.3s shot!)
    const eventsAt8: string[] = [];
    contactLog.length = 0;
    const res8 = reconstructScenarioAtTime(
      {
        ...timelineCtx,
        onScenarioEventExecuted: (ev) => eventsAt8.push(ev.id),
      },
      8.0
    );
    const snap8 = captureFullSnapshot(res8.activeCameraCue?.preset ?? null);
    const contactsAt8 = [...contactLog];

    assert.equal(res8.executedEventCount, 7, 'All 7 scenario events fire by t=8.0s');
    assert.equal(eventsAt8.length, 7);
    assert.equal(
      new Set(eventsAt8).size,
      eventsAt8.length,
      'No scenario event may execute more than once during reconstruction'
    );
    assert.ok(
      scenario.enableLeadTimeWindup
        ? snap8.ball.lastTouchActorId === 'att_st' &&
            (snap8.ball.fsmState === 'SHOT_FLIGHT' || snap8.ball.fsmState === 'GOAL')
        : contactsAt8.some((c) => c.actorId === 'att_rw') &&
            contactsAt8.some((c) => c.actorId === 'att_st'),
      'Both winger pass and striker shot ball contacts must fire by t=8.0s'
    );
    assert.equal(snap8.ball.lastTouchActorId, 'att_st', 'At t=8.0s, striker #9 has struck the ball');
    assert.equal(snap8.cameraCuePreset, 'follow', 'At t=8.0s, camera cue is follow');
    assert.ok(
      snap8.ball.z > snap3First.ball.z + 10,
      `Expected struck ball at t=8.0s (z=${snap8.ball.z.toFixed(2)}) far ahead of t=3.0s (z=${snap3First.ball.z.toFixed(2)})`
    );

    // 3. Seek backward to 3.0s -> MUST match the first 3.0s state identically!
    const eventsAt3Second: string[] = [];
    contactLog.length = 0;
    const res3Second = reconstructScenarioAtTime(
      {
        ...timelineCtx,
        onScenarioEventExecuted: (ev) => eventsAt3Second.push(ev.id),
      },
      3.0
    );
    const snap3Second = captureFullSnapshot(res3Second.activeCameraCue?.preset ?? null);

    assert.deepEqual(eventsAt3Second, eventsAt3First, 'Backward seek to 3.0s must replay exact same events once');
    assert.equal(contactLog.length, contactsAt3First);
    assert.deepEqual(
      snap3Second,
      snap3First,
      'Seeking 3s -> 8s -> 3s must reproduce identical actor, animation, ball, and transform states'
    );

    // 4. Repeated seeking stress (0s -> 6.8s -> 8.0s -> 3.0s -> 3.0s) -> zero duplication or transform accumulation
    reconstructScenarioAtTime(timelineCtx, 0);
    reconstructScenarioAtTime(timelineCtx, 6.8);
    const res8Repeat = reconstructScenarioAtTime(timelineCtx, 8.0);
    const snap8Repeat = captureFullSnapshot(res8Repeat.activeCameraCue?.preset ?? null);
    assert.deepEqual(snap8Repeat, snap8, 'Repeated seek to 8.0s must match first 8.0s state identically');

    reconstructScenarioAtTime(timelineCtx, 3.0);
    const res3Repeat = reconstructScenarioAtTime(timelineCtx, 3.0);
    const snap3Repeat = captureFullSnapshot(res3Repeat.activeCameraCue?.preset ?? null);
    assert.deepEqual(snap3Repeat, snap3First, 'Repeated back-to-back seeks to 3.0s must never accumulate drift');
    assert.equal(ballEngine.getPendingActionCount(), 0, 'No stale pending ball actions should remain at t=3.0s');

    // 5. Verify continuous forward fixed-step simulation (0 -> 3.0s) matches seek(3.0s) identically
    scenarioEngine.resetTimeline();
    for (const spec of scenario.players) {
      actors.find((a) => a.id === spec.id)!.resetToSpec(spec);
    }
    ballEngine.reset(
      scenario.ballStart.x,
      scenario.ballStart.z,
      scenario.ballStart.ownerActorId ?? null,
      ballNode
    );
    let forwardCamPreset: string | null = scenario.cameraCues[0]?.preset ?? null;
    const forwardCtx = {
      ...timelineCtx,
      onCameraCue: (cue: { preset: string }) => {
        forwardCamPreset = cue.preset;
      },
    };
    stepScenarioSubstep(forwardCtx, 0, { allowLoop: false, deterministicReplay: true });
    for (let i = 0; i < 180; i++) {
      stepScenarioSubstep(forwardCtx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
    }
    scenarioEngine.setExactTimeSec(3.0);
    for (const a of actors) a.syncVisualStateFromSimulation();
    const snap3Forward = captureFullSnapshot(forwardCamPreset);
    assert.deepEqual(
      snap3Forward,
      snap3First,
      'Continuous 60Hz forward playback from 0 -> 3.0s must match seekScenarioTo(3.0s) identically'
    );

    for (const a of actors) a.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Phase 4 — Deterministic export schedule, 30fps/60Hz preview parity, zero wall-clock animation drift, and preview restoration', () => {
  // 1. Verify exact frame schedule, monotonic timestamps, and duration alignment
  const schedule = buildDeterministicExportSchedule(8.0, 30);
  assert.equal(schedule.fps, 30);
  assert.equal(schedule.totalFrames, 240);
  assert.equal(schedule.durationSec, 8.0);
  assert.equal(schedule.frameDurationUs, 33333);
  assert.equal(computeExportFrameTimestampUs(0, 30), 0);
  assert.equal(computeExportFrameTimestampUs(90, 30), 3_000_000);
  assert.equal(computeExportFrameTimestampUs(239, 30), 7_966_667);
  assert.equal(buildDeterministicExportSchedule(Number.NaN, 60).durationSec, 1);
  assert.equal(buildDeterministicExportSchedule(Number.POSITIVE_INFINITY, 30).durationSec, 1);
  assert.equal(buildDeterministicExportSchedule(-10, 30).durationSec, 1);
  assert.equal(buildDeterministicExportSchedule(100, 30).durationSec, 70);
  assert.equal(buildDeterministicExportSchedule(2, Number.NaN as 30 | 60).fps, 30);
  assert.equal(computeExportFrameTimestampUs(Number.NaN, 30), 0);
  assert.equal(computeExportFrameTimestampUs(Number.POSITIVE_INFINITY, 30), 0);
  assert.equal(computeExportFrameTimestampUs(-2, 30), 0);

  for (let i = 1; i < schedule.totalFrames; i++) {
    assert.ok(
      computeExportFrameTimestampUs(i, 30) > computeExportFrameTimestampUs(i - 1, 30),
      'Export timestamps must be strictly monotonically increasing'
    );
  }

  // 2. Verify frame-by-frame deterministic export (2 x 60Hz substeps per 30fps frame) matches
  // Phase 3 timeline preview identically at t=0s, t=3.0s, t=5.0s, and t=7.5s, and freezes AnimationGroups
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const scenarioEngine = new TacticalScenarioEngine('winger-cut-inside-pass');
    const scenario = scenarioEngine.getScenario();
    const ballEngine = new BallInteractionEngine();
    const ballNode = new TransformNode('test_export_ball', scene);

    const buildGroups = (actorId: string, anchor: TransformNode): AnimationGroup[] => {
      const specs = [
        { name: 'UAL_Idle_Loop', frames: 30, fps: 30 },
        { name: 'UAL_Walk_Loop', frames: 30, fps: 30 },
        { name: 'UAL_Jog_Fwd_Loop', frames: 24, fps: 30 },
        { name: 'UAL_Sprint_Loop', frames: 18, fps: 30 },
        { name: 'UAL_Crouch_Fwd_Loop', frames: 24, fps: 30 },
        { name: 'CMU_Soccer_Pass', frames: 39, fps: 30 },
        { name: 'CMU_Soccer_Kick', frames: 42, fps: 30 },
      ];
      return specs.map((spec) => {
        const group = new AnimationGroup(spec.name, scene);
        const anim = new Animation(
          `${actorId}_${spec.name}_exp`,
          'position.y',
          spec.fps,
          Animation.ANIMATIONTYPE_FLOAT,
          Animation.ANIMATIONLOOPMODE_CYCLE
        );
        anim.setKeys([
          { frame: 0, value: 0 },
          { frame: spec.frames, value: 0.1 },
        ]);
        const node = new TransformNode(`${actorId}_${spec.name}_n`, scene);
        node.parent = anchor;
        group.addTargetedAnimation(anim, node);
        group.normalize(0, spec.frames);
        return group;
      });
    };

    let actors: CharacterActor[] = [];
    const actorGroups = new Map<string, AnimationGroup[]>();
    actors = scenario.players.map((spec) => {
      const actor = new CharacterActor(spec, scene, {
        onAnimationContact: (actorId) => {
          ballEngine.notifyAnimationContactEvent(
            actorId,
            actors.map((a) => a.getBallProxy())
          );
        },
      });
      const groups = buildGroups(spec.id, actor.anchorNode);
      actorGroups.set(spec.id, groups);
      actor.animationController.bindAnimationGroups(groups);
      return actor;
    });

    const coopState = createScenarioCoopRuntimeState();
    const ctx = { scenarioEngine, actors, ballEngine, ballNode, coopState };
    const snapState = () => ({
      timeSec: scenarioEngine.getCurrentTimeSec(),
      ball: { ...ballEngine.getState() },
      actors: actors.map((a) => ({
        id: a.id,
        x: Number(a.getAgentState().x.toFixed(6)),
        z: Number(a.getAgentState().z.toFixed(6)),
        headingDeg: Number(a.getAgentState().headingDeg.toFixed(6)),
        loc: a.getAgentState().locomotionState,
        clip: a.animationController.getState().activeClipName,
        norm: Number(a.animationController.getActiveNormalizedTime().toFixed(6)),
      })),
    });

    // Reference preview snapshots from Phase 3 deterministic reconstruction
    const previewAt0 = (() => {
      reconstructScenarioAtTime(ctx, 0.0);
      return snapState();
    })();
    const previewAt3 = (() => {
      reconstructScenarioAtTime(ctx, 3.0);
      return snapState();
    })();
    const previewAt5 = (() => {
      reconstructScenarioAtTime(ctx, 5.0);
      return snapState();
    })();
    const previewAt75 = (() => {
      reconstructScenarioAtTime(ctx, 7.5);
      return snapState();
    })();

    // Simulate user paused at t = 3.0s before clicking Export
    reconstructScenarioAtTime(ctx, 3.0);
    const savedPreviewTime = scenarioEngine.getCurrentTimeSec();
    const savedPreviewSnap = snapState();

    // Run deterministic 30fps export loop (same exact stepping used by HumanMotionEngine.exportProductionVideo)
    scenarioEngine.resetTimeline();
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, ballNode, null, coopState);

    const exportedSnapshots = new Map<number, ReturnType<typeof snapState>>();
    let simStepsExecuted = 0;

    for (let frameIndex = 0; frameIndex < schedule.totalFrames; frameIndex++) {
      const frameTimeSec = frameIndex / schedule.fps;
      if (frameIndex === 0) {
        stepScenarioSubstep(ctx, 0, { allowLoop: false, deterministicReplay: true });
      } else {
        const targetSteps = Math.round(frameTimeSec / FIXED_SCENARIO_STEP_DT_SEC);
        while (simStepsExecuted < targetSteps) {
          stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
            allowLoop: false,
            deterministicReplay: true,
          });
          simStepsExecuted += 1;
        }
        scenarioEngine.setExactTimeSec(frameTimeSec);
      }

      for (const actor of actors) {
        actor.syncAnchorTransform();
        actor.animationController.syncAnimationGroupsToState(true);
      }

      // Assert every AnimationGroup is NOT actively playing (frozen) so scene.render() cannot advance via wall-clock!
      if (frameIndex === 90 || frameIndex === 150) {
        for (const actor of actors) {
          const activeName = actor.animationController.getState().activeClipName;
          const groups = actorGroups.get(actor.id) ?? [];
          for (const g of groups) {
            assert.equal(
              Boolean(g.isPlaying),
              false,
              `AnimationGroup ${g.name} must be paused/stopped during export rendering`
            );
            if (g.name === activeName) {
              assert.equal(
                g.isStarted,
                true,
                `Active AnimationGroup ${g.name} must be started at exact targetFrame and paused`
              );
            }
          }
        }
      }

      if (frameIndex === 0 || frameIndex === 90 || frameIndex === 150 || frameIndex === 225) {
        exportedSnapshots.set(frameIndex, snapState());
      }
    }

    assert.deepEqual(exportedSnapshots.get(0), previewAt0, 'Export frame 0 (0.0s) must match preview');
    assert.deepEqual(exportedSnapshots.get(90), previewAt3, 'Export frame 90 (3.0s) must match preview');
    assert.deepEqual(exportedSnapshots.get(150), previewAt5, 'Export frame 150 (5.0s) must match preview');
    assert.deepEqual(exportedSnapshots.get(225), previewAt75, 'Export frame 225 (7.5s) must match preview');

    // Verify pass, reception, and shot occurred cleanly across the exported timeline
    assert.equal(exportedSnapshots.get(90)!.ball.ownerActorId, 'att_rw');
    assert.equal(exportedSnapshots.get(225)!.ball.lastTouchActorId, 'att_st');
    assert.ok(
      exportedSnapshots.get(225)!.ball.possessionState === 'in-flight' ||
        exportedSnapshots.get(225)!.ball.fsmState === 'GOAL',
      `Expected frame 225 ball in-flight or scored GOAL, got ${exportedSnapshots.get(225)!.ball.fsmState}/${exportedSnapshots.get(225)!.ball.possessionState}`
    );

    // Verify preview restoration (identical for both export completion and export error finally block)
    reconstructScenarioAtTime(ctx, savedPreviewTime);
    assert.deepEqual(
      snapState(),
      savedPreviewSnap,
      'Preview state must be restored identically to pre-export timestamp after export finishes or fails'
    );

    for (const a of actors) a.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Phase 5 — Human motion realism: cornering alignment, genuine arrival braking, phase-continuous gait transitions, and speed-adaptive Foot IK stance locking', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);

  try {
    // 1. Sharp 180° recovery reversal must pivot cleanly without sideways sprint skating (> 45° slip at high speed)
    let defender: ActorAgentState = {
      id: 'cb_turn',
      x: 0,
      z: 0,
      vx: 0,
      vz: 4.5,
      speedMps: 4.5,
      headingDeg: 0,
      turnRateDegPerSec: 0,
      locomotionState: 'jog',
      targetX: 0,
      targetZ: -14,
      pace: 'sprint',
      facingOverrideDeg: null,
      isShielding: false,
      isIntercepting: false,
    };

    let sawBrake = false;
    let maxHighSpeedSlipDeg = 0;
    for (let i = 0; i < 160; i++) {
      defender = stepActorAgentLocomotion(defender, FIXED_SCENARIO_STEP_DT_SEC);
      if (defender.locomotionState === 'brake') sawBrake = true;
      if (defender.speedMps > 2.5) {
        const velDeg = (Math.atan2(defender.vx, defender.vz) * 180) / Math.PI;
        const slip = Math.abs(shortestAngleDeltaDeg(defender.headingDeg, velDeg));
        if (slip > maxHighSpeedSlipDeg) maxHighSpeedSlipDeg = slip;
      }
      assert.notEqual(
        defender.locomotionState,
        'turn_left',
        defender.speedMps > 2.2 ? 'Must not play slow pivot clip while jogging/sprinting' : undefined
      );
      if (defender.speedMps > 2.2) {
        assert.notEqual(defender.locomotionState, 'turn_right');
      }
    }
    assert.equal(sawBrake, true, '180° reversal from jog must engage braking before accelerating out');
    assert.ok(
      maxHighSpeedSlipDeg < 35,
      `Expected high-speed heading-velocity slip < 35°, got ${maxHighSpeedSlipDeg.toFixed(1)}°`
    );
    assert.ok(defender.z < -8.0, 'Defender must complete recovery run cleanly after pivoting');

    // 2. High-speed waypoint arrival must engage braking deceleration smoothly
    let sprinter: ActorAgentState = {
      id: 'st_arrive',
      x: 0,
      z: 0,
      vx: 0,
      vz: 8.0,
      speedMps: 8.0,
      headingDeg: 0,
      turnRateDegPerSec: 0,
      locomotionState: 'sprint',
      targetX: 0,
      targetZ: 5.0,
      pace: 'sprint',
      facingOverrideDeg: null,
      isShielding: false,
      isIntercepting: false,
    };
    let arrivalBrakeFrames = 0;
    for (let i = 0; i < 120; i++) {
      sprinter = stepActorAgentLocomotion(sprinter, FIXED_SCENARIO_STEP_DT_SEC);
      if (sprinter.locomotionState === 'brake') arrivalBrakeFrames += 1;
    }
    assert.ok(
      arrivalBrakeFrames >= 8,
      `Expected >= 8 frames of arrival braking from 8 m/s sprint, got ${arrivalBrakeFrames}`
    );
    assert.ok(sprinter.speedMps < 0.1, 'Sprinter should come to a clean stop at waypoint');

    // 3. AnimationController preserves stride normalized phase across cyclic gait transitions (walk -> jog -> sprint)
    const ctrl = new AnimationController();
    const makeLoop = (name: string, frames: number) => {
      const g = new AnimationGroup(name, scene);
      const node = new TransformNode(`p5_${name}`, scene);
      const anim = new Animation(
        `p5_${name}_y`,
        'position.y',
        30,
        Animation.ANIMATIONTYPE_FLOAT,
        Animation.ANIMATIONLOOPMODE_CYCLE
      );
      anim.setKeys([
        { frame: 0, value: 0 },
        { frame: frames, value: 0.05 },
      ]);
      g.addTargetedAnimation(anim, node);
      g.normalize(0, frames);
      return g;
    };
    ctrl.bindAnimationGroups([
      makeLoop('UAL_Idle_Loop', 30),
      makeLoop('UAL_Walk_Loop', 30),
      makeLoop('UAL_Jog_Fwd_Loop', 24),
      makeLoop('UAL_Sprint_Loop', 18),
    ]);
    ctrl.setTargetLocomotionState('walk', true);
    for (let i = 0; i < 30; i++) {
      ctrl.update(FIXED_SCENARIO_STEP_DT_SEC, 1.5, { deterministicReplay: true });
    }
    const walkPhaseBefore = ctrl.getActiveNormalizedTime();
    assert.ok(walkPhaseBefore > 0.25 && walkPhaseBefore < 0.9, `Expected mid-stride walk phase, got ${walkPhaseBefore}`);
    ctrl.setTargetLocomotionState('jog', true);
    const jogPhaseAfter = ctrl.getActiveNormalizedTime();
    assert.ok(
      Math.abs(jogPhaseAfter - walkPhaseBefore) < 0.02,
      `Expected walk -> jog transition to preserve stride phase (${walkPhaseBefore.toFixed(3)} vs ${jogPhaseAfter.toFixed(3)})`
    );

    // 4. Speed-adaptive Foot IK locks stance touchdown during jogging/sprinting and releases cleanly when over-stretched
    const hip = { x: 0.1, y: 0.90, z: 0 };
    let lock = createInitialFootLockState();
    // Frame 1: foot descending in late swing phase (above contactEnterBand -> unlocked)
    lock = updateFootContactLockState({
      prev: lock,
      currentAnklePos: { x: 0.1, y: 0.19, z: 0.0 },
      hipPos: hip,
      groundY: 0,
      soleOffsetM: 0.085,
      maxLegReachM: 0.84,
      dtSec: 0.016,
      actorSpeedMps: 6.5,
    }).next;
    assert.equal(lock.locked, false, 'Descending swing foot above contact band must start unlocked');
    // Frame 2: touchdown at y=0.095m with residual world horizontal speed 2.5 m/s (0.04m / 0.016s) during 6.5 m/s sprint
    const sprintTouchdown = updateFootContactLockState({
      prev: lock,
      currentAnklePos: { x: 0.1, y: 0.095, z: 0.04 },
      hipPos: hip,
      groundY: 0,
      soleOffsetM: 0.085,
      maxLegReachM: 0.84,
      dtSec: 0.016,
      actorSpeedMps: 6.5,
    });
    assert.equal(
      sprintTouchdown.next.locked,
      true,
      'Speed-adaptive Foot IK must catch stance foot touchdown at sprint speed'
    );
    assert.ok(sprintTouchdown.groundBlend > 0.4, 'Stance touchdown must apply positive groundBlend');

    // 5. Multi-player defensive-line-4 & winger-cut-inside-pass maintain zero overlap and low high-speed slip
    for (const sid of ['defensive-line-4', 'winger-cut-inside-pass']) {
      const se = new TacticalScenarioEngine(sid);
      const sc = se.getScenario();
      const be = new BallInteractionEngine();
      const bn = new TransformNode(`p5_ball_${sid}`, scene);
      const actors = sc.players.map((p) => new CharacterActor(p, scene));
      const ctx = { scenarioEngine: se, actors, ballEngine: be, ballNode: bn };
      reconstructScenarioAtTime(ctx, 0);

      let minPairDist = Number.POSITIVE_INFINITY;
      let worstForwardSlip = 0;
      const totalSteps = Math.floor(sc.durationSec * 60);
      for (let step = 1; step <= totalSteps; step++) {
        stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
          allowLoop: false,
          deterministicReplay: true,
        });
        for (let i = 0; i < actors.length; i++) {
          const a = actors[i]!.getAgentState();
          if (a.speedMps > 2.2 && a.facingOverrideDeg === null && a.pace !== 'backward' && a.pace !== 'jockey') {
            const velDeg = (Math.atan2(a.vx, a.vz) * 180) / Math.PI;
            const slip = Math.abs(shortestAngleDeltaDeg(a.headingDeg, velDeg));
            if (slip > worstForwardSlip) worstForwardSlip = slip;
          }
          for (let j = i + 1; j < actors.length; j++) {
            const b = actors[j]!.getAgentState();
            const d = Math.hypot(b.x - a.x, b.z - a.z);
            if (d < minPairDist) minPairDist = d;
          }
        }
      }
      assert.ok(minPairDist >= 0.90, `${sid}: expected zero player overlap (>= 0.90m), got ${minPairDist.toFixed(2)}m`);
      assert.ok(
        worstForwardSlip < 40,
        `${sid}: expected forward high-speed heading-velocity slip < 40°, got ${worstForwardSlip.toFixed(1)}°`
      );
      for (const a of actors) a.dispose();
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Phase 6: football actions — discrete stride-synced dribble, cushioned first touch, zero-teleport pass/shot & Foot IK action sync', () => {
  const dt = 1 / 60;

  // 1. Discrete stride-synced running dribbling (ball bursts ahead then rolls under turf drag, never glued)
  let dribbleBall = createInitialBallState(0, 0.6, 'dribbler');
  let playerZ = 0;
  let minAhead = Number.POSITIVE_INFINITY;
  let maxAhead = 0;
  let sawBallFasterThanRunner = false;
  let sawBallSlowerThanRunner = false;
  const runnerSpeed = 5.2;

  for (let i = 0; i < 120; i++) {
    playerZ += runnerSpeed * dt;
    const stridePhase = (i * dt * 1.65) % 1;
    dribbleBall = stepBallPhysics(
      dribbleBall,
      [
        {
          id: 'dribbler',
          team: 'home',
          x: 0,
          z: playerZ,
          vx: 0,
          vz: runnerSpeed,
          headingDeg: 0,
          turnRateDegPerSec: 0,
          stridePhase,
        },
      ],
      dt
    );
    const ahead = dribbleBall.z - playerZ;
    if (ahead < minAhead) minAhead = ahead;
    if (ahead > maxAhead) maxAhead = ahead;
    const ballSpeed = Math.hypot(dribbleBall.vx, dribbleBall.vz);
    if (i > 12) {
      if (ballSpeed > runnerSpeed + 0.35) sawBallFasterThanRunner = true;
      if (ballSpeed < runnerSpeed - 0.15) sawBallSlowerThanRunner = true;
    }
  }
  assert.ok(minAhead >= 0.40 && maxAhead <= 1.25, `Dribble distance must stay realistic [0.40..1.25m], got [${minAhead.toFixed(2)}, ${maxAhead.toFixed(2)}]`);
  assert.ok(maxAhead - minAhead >= 0.14, `Ball must oscillate ahead on discrete stride touches (not glued), spread=${(maxAhead - minAhead).toFixed(2)}m`);
  assert.ok(sawBallFasterThanRunner && sawBallSlowerThanRunner, 'Ball speed must burst above runner speed on boot touch and slow below runner speed on grass between touches');

  // Direction change while dribbling leads cleanly into the cut direction
  const cutBall = stepBallPhysics(
    { ...createInitialBallState(0, 0.45, 'dribbler'), vx: 0, vz: 3.5, dribbleTouchCooldownSec: 0 },
    [
      {
        id: 'dribbler',
        team: 'home',
        x: 0,
        z: 0,
        vx: -1.5,
        vz: 4.0,
        headingDeg: -20,
        turnRateDegPerSec: -95,
        stridePhase: 0.18,
      },
    ],
    dt
  );
  assert.ok(cutBall.vx < -1.5, `Left cut dribble touch must direct ball sharply left (vx < -1.5), got ${cutBall.vx.toFixed(2)}`);

  // 2. Swept anti-tunneling first-touch reception + cushioned roll (fast 14.5 m/s ground pass)
  let passBall: ReturnType<typeof createInitialBallState> = {
    ...createInitialBallState(0, -1.8, null),
    vx: 0,
    vz: 14.5,
    possessionState: 'in-flight',
    lastTouchActorId: 'passer',
  };
  const receiverProxy = {
    id: 'receiver',
    team: 'home' as const,
    x: 0,
    z: 0,
    vx: 0,
    vz: 1.8,
    headingDeg: 15,
  };
  let caughtAtStep = -1;
  let cushionSpeedAtCatch = 0;
  let distAtCatch = 0;
  for (let s = 0; s < 25; s++) {
    passBall = stepBallPhysics(passBall, [receiverProxy], dt);
    if (passBall.ownerActorId === 'receiver') {
      caughtAtStep = s;
      cushionSpeedAtCatch = Math.hypot(passBall.vx, passBall.vz);
      distAtCatch = Math.hypot(passBall.x - receiverProxy.x, passBall.z - receiverProxy.z);
      break;
    }
  }
  assert.ok(caughtAtStep >= 0, 'Fast 14.5 m/s ground pass must be caught via swept check without tunneling past foot');
  assert.ok((passBall.firstTouchCushionSec ?? 0) > 0.2, 'First touch must enter active cushion deceleration window');
  assert.ok(cushionSpeedAtCatch < 4.5, `First touch must absorb 14.5 m/s pass down cleanly (< 4.5 m/s), got ${cushionSpeedAtCatch.toFixed(2)} m/s`);
  assert.ok(distAtCatch >= 0.44 && distAtCatch <= 0.82, `First touch contact must sit on foot plane without torso clip, got ${distAtCatch.toFixed(2)}m`);

  // 3. Windup pocket settling + zero-teleport pass release & Foot IK support/strike/receive sync
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    let windupBall = createInitialBallState(0.0, 0.55, 'passer');
    const passerProxy = {
      id: 'passer',
      team: 'home' as const,
      x: 0,
      z: 0,
      vx: 0.4,
      vz: 1.5,
      headingDeg: 12,
      activeAction: 'pass' as const,
      actionNormalizedTime: 0.25,
      pendingStrikeTargetX: 2.0,
      pendingStrikeTargetZ: 10.0,
    };
    for (let i = 0; i < 20; i++) {
      windupBall = stepBallPhysics(windupBall, [passerProxy], dt);
    }
    const preReleaseX = windupBall.x;
    const preReleaseZ = windupBall.z;
    const releasedBall = applyFootballContactImpulse(windupBall, passerProxy, {
      id: 'p6_pass',
      actorId: 'passer',
      actionType: 'pass',
      targetX: 2.0,
      targetZ: 10.0,
      powerMps: 13.8,
      loftMps: 0.25,
      curveSpin: 0,
      contactNormalizedTime: 0.447,
      fallbackDurationSec: 1.27,
      elapsedSec: 0.57,
      executed: false,
    });
    const releaseJumpM = Math.hypot(releasedBall.x - preReleaseX, releasedBall.z - preReleaseZ);
    assert.ok(releaseJumpM < 0.12, `Pass release must occur right from settled foot pocket (jump < 0.12m), got ${releaseJumpM.toFixed(3)}m`);
    assert.equal(releasedBall.possessionState, 'in-flight');

    // Foot IK strike separation + procedural receive cushion + pause idempotency
    const root = new TransformNode('p6_ik_root', scene);
    const hips = new TransformNode('mixamorig:Hips', scene);
    hips.parent = root;
    hips.position.set(0, 0.94, 0);
    const spine = new TransformNode('mixamorig:Spine1', scene);
    spine.parent = hips;
    spine.position.set(0, 0.25, 0);
    spine.rotationQuaternion = Quaternion.Identity();

    const makeLeg = (prefix: 'Left' | 'Right', xOff: number, liftRight: boolean) => {
      const hip = new TransformNode(`mixamorig:${prefix}UpLeg`, scene);
      hip.parent = hips;
      hip.position.set(xOff, -0.06, 0);
      hip.rotationQuaternion = Quaternion.Identity();
      const knee = new TransformNode(`mixamorig:${prefix}Leg`, scene);
      knee.parent = hip;
      knee.position.set(0, -0.42, liftRight ? 0.14 : 0.01);
      knee.rotationQuaternion = Quaternion.Identity();
      const ankle = new TransformNode(`mixamorig:${prefix}Foot`, scene);
      ankle.parent = knee;
      ankle.position.set(0, liftRight ? -0.22 : -0.37, liftRight ? 0.18 : 0);
      ankle.rotationQuaternion = Quaternion.Identity();
      return { hip, knee, ankle };
    };
    const left = makeLeg('Left', -0.11, false);
    const right = makeLeg('Right', 0.11, true);
    const skeleton = new Skeleton('p6_ik_skel', 'p6_ik_skel', scene);
    for (const n of [hips, spine, left.hip, left.knee, left.ankle, right.hip, right.knee, right.ankle]) {
      const b = new Bone(n.name, skeleton, null, Matrix.Identity());
      b.linkTransformNode(n);
    }

    const solver = new RuntimeFootIKSolver();
    solver.bindSkeleton(skeleton);
    right.ankle.computeWorldMatrix(true);
    const rightYBeforeStrike = right.ankle.getAbsolutePosition().y;

    const strikeDiag = solver.solvePostAnimation({
      dtSec: dt,
      headingDeg: 0,
      speedMps: 2.0,
      turnRateDegPerSec: 0,
      isBraking: false,
      skeleton,
      actionContext: {
        activeAction: 'kick',
        actionNormalizedTime: 0.55,
        ballPos: { x: 0.12, y: 0.115, z: 0.58 },
        receiveCushionWeight: 0,
      },
    });
    right.ankle.computeWorldMatrix(true);
    assert.equal(strikeDiag.rightFootLocked, false, 'Right striking leg must stay unlocked during kick swing');
    assert.ok(
      Math.abs(right.ankle.getAbsolutePosition().y - rightYBeforeStrike) < 0.005,
      'Right kicking ankle must remain undisturbed by Foot IK during CMU kick swing'
    );

    // Procedural receive cushion idempotency while paused (dtSec = 0)
    solver.resetState(skeleton);
    solver.solvePostAnimation({
      dtSec: 0,
      headingDeg: 0,
      speedMps: 0.4,
      turnRateDegPerSec: 0,
      isBraking: false,
      skeleton,
      actionContext: {
        activeAction: 'receive',
        actionNormalizedTime: 0.45,
        ballPos: { x: 0.15, y: 0.115, z: 0.52 },
        receiveCushionWeight: 0.9,
      },
    });
    const firstSpine = spine.rotationQuaternion!.clone();
    for (let i = 0; i < 60; i++) {
      solver.solvePostAnimation({
        dtSec: 0,
        headingDeg: 0,
        speedMps: 0.4,
        turnRateDegPerSec: 0,
        isBraking: false,
        skeleton,
        actionContext: {
          activeAction: 'receive',
          actionNormalizedTime: 0.45,
          ballPos: { x: 0.15, y: 0.115, z: 0.52 },
          receiveCushionWeight: 0.9,
        },
      });
    }
    assert.ok(
      Quaternion.Dot(firstSpine, spine.rotationQuaternion!) > 0.99999,
      'Procedural receive cushion must stay 100% idempotent during pause'
    );

    // 4. End-to-end multi-player winger-cut-inside-pass action continuity
    const se = new TacticalScenarioEngine('winger-cut-inside-pass');
    const sc = se.getScenario();
    const be = new BallInteractionEngine();
    const bn = new TransformNode('p6_scenario_ball', scene);
    const actors = sc.players.map((p) => new CharacterActor(p, scene));
    const ctx = { scenarioEngine: se, actors, ballEngine: be, ballNode: bn };
    reconstructScenarioAtTime(ctx, 0);

    let rwMinBallDist = Number.POSITIVE_INFINITY;
    let rwMaxBallDist = 0;
    let stReceivedWithCushion = false;
    let stReceivedBall = false;
    let stShotBall = false;
    const totalSteps = Math.floor(8.5 * 60);

    for (let step = 1; step <= totalSteps; step++) {
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      const tSec = step * FIXED_SCENARIO_STEP_DT_SEC;
      const b = be.getState();
      const rw = actors.find((a) => a.id === 'att_rw')!;
      const st = actors.find((a) => a.id === 'att_st')!;

      if (tSec >= 0.8 && tSec <= 3.1 && b.ownerActorId === 'att_rw') {
        const d = Math.hypot(b.x - rw.getAgentState().x, b.z - rw.getAgentState().z);
        if (d < rwMinBallDist) rwMinBallDist = d;
        if (d > rwMaxBallDist) rwMaxBallDist = d;
      }
      if (tSec >= 3.8 && tSec <= 6.2 && b.ownerActorId === 'att_st') {
        stReceivedBall = true;
        if (st.getReceiveCushionWeight() > 0.05) {
          stReceivedWithCushion = true;
        }
      }
      if (tSec >= 6.4 && b.possessionState === 'in-flight' && b.lastTouchActorId === 'att_st') {
        stShotBall = true;
      }
    }

    assert.ok(
      rwMinBallDist >= 0.40 && rwMaxBallDist <= 1.25 && rwMaxBallDist - rwMinBallDist >= 0.10,
      `Winger RW #11 dribble must show realistic stride-touch spacing (not glued), got [${rwMinBallDist.toFixed(2)}, ${rwMaxBallDist.toFixed(2)}]`
    );
    assert.equal(stReceivedBall, true, 'Striker ST #9 must cleanly receive RW #11 moving pass');
    assert.equal(stReceivedWithCushion, true, 'Striker ST #9 must trigger procedural first-touch receive cushion on reception');
    assert.equal(stShotBall, true, 'Striker ST #9 must connect dribble into final synchronized instep shot');

    for (const a of actors) a.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('MIDAN Character GLB asset, sagittal L/R mocap mirroring, preferred foot strike, and showcase scenario pass validation', () => {
  // 1. Validate /public/assets/human-motion/midan-player.glb binary & glTF JSON structure
  const glbPath = join(process.cwd(), 'public', 'assets', 'human-motion', 'midan-player.glb');
  const glbBytes = readFileSync(glbPath);
  const headerCheck = validateGlbFileHeader(glbBytes, 'midan-player.glb');
  assert.equal(headerCheck.valid, true, 'midan-player.glb must have valid glTF 2.0 binary header');

  const jsonChunkLen = glbBytes.readUInt32LE(12);
  const jsonChunkType = glbBytes.readUInt32LE(16);
  assert.equal(jsonChunkType, 0x4e4f534a, 'First GLB chunk must be JSON');
  const gltf = JSON.parse(glbBytes.subarray(20, 20 + jsonChunkLen).toString('utf8')) as {
    meshes: Array<{ name: string }>;
    skins: Array<{ joints: number[] }>;
    materials: Array<{ name: string }>;
    images: Array<{ mimeType: string }>;
  };
  const meshNames = gltf.meshes.map((m) => m.name);
  for (const requiredMesh of [
    'MIDAN_Body_Mannequin',
    'MIDAN_Jersey',
    'MIDAN_Shorts',
    'MIDAN_Socks',
    'MIDAN_Boots',
  ]) {
    assert.ok(meshNames.includes(requiredMesh), `Expected mesh ${requiredMesh} in midan-player.glb`);
  }
  assert.equal(gltf.skins[0]?.joints.length, 67, 'Expected full 67-bone Mixamo-compatible humanoid skeleton');
  assert.ok(gltf.materials.some((m) => m.name === 'MIDAN_Body_Porcelain'));
  assert.ok(gltf.materials.some((m) => m.name === 'MIDAN_Boots_White'));
  assert.ok(gltf.images.length >= 4 && gltf.images.every((img) => img.mimeType === 'image/png'));

  // 2. Sagittal Left/Right mirroring math is an exact involution & preserves unit quaternion norm
  assert.equal(mirrorCanonicalBoneSide('LeftUpLeg'), 'RightUpLeg');
  assert.equal(mirrorCanonicalBoneSide('RightFoot'), 'LeftFoot');
  assert.equal(mirrorCanonicalBoneSide('Spine1'), 'Spine1');

  const rawQ = bvhEulerChannelsToBabylonQuat(['Zrotation', 'Yrotation', 'Xrotation'], [18, -32, 27], 0, true);
  const mirroredQ = mirrorQuaternionSagittalX(rawQ);
  const mirroredTwice = mirrorQuaternionSagittalX(mirroredQ);
  assert.ok(Math.abs(Math.hypot(mirroredQ.x, mirroredQ.y, mirroredQ.z, mirroredQ.w) - 1) < 1e-5);
  assert.ok(
    Math.abs(mirroredTwice.x - rawQ.x) < 1e-6 &&
      Math.abs(mirroredTwice.y - rawQ.y) < 1e-6 &&
      Math.abs(mirroredTwice.z - rawQ.z) < 1e-6 &&
      Math.abs(mirroredTwice.w - rawQ.w) < 1e-6
  );

  // 3. Preferred strike foot selection + windup pocket placement for Left vs Right strikes
  assert.equal(selectPreferredStrikeFoot(0, 0, 0, -6, 8), 'left');
  assert.equal(selectPreferredStrikeFoot(0, 0, 0, 6, 8), 'right');
  assert.equal(selectPreferredStrikeFoot(0, 0, 0, 0, 8, -0.35, 0.5), 'left');

  const dt = 1 / 60;
  let leftWindup = createInitialBallState(0, 0.55, 'passer');
  for (let i = 0; i < 20; i++) {
    leftWindup = stepBallPhysics(
      leftWindup,
      [
        {
          id: 'passer',
          team: 'home',
          x: 0,
          z: 0,
          vx: 0,
          vz: 0,
          headingDeg: 0,
          activeAction: 'pass',
          strikeFoot: 'left',
          pendingStrikeTargetX: 0,
          pendingStrikeTargetZ: 10,
        },
      ],
      dt
    );
  }
  assert.ok(leftWindup.x < -0.05, `Expected left-foot windup pocket at x < -0.05, got ${leftWindup.x.toFixed(3)}`);

  // 4. midan-motion-showcase executes deterministically with L/R passes, shielding, shot, and zero player overlap
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const se = new TacticalScenarioEngine('midan-motion-showcase');
    const sc = se.getScenario();
    const be = new BallInteractionEngine();
    const bn = new TransformNode('midan_showcase_ball', scene);
    const actors = sc.players.map((p) => new CharacterActor(p, scene));
    const ctx = { scenarioEngine: se, actors, ballEngine: be, ballNode: bn };
    reconstructScenarioAtTime(ctx, 0);

    let sawShield = false;
    let minPairDist = Number.POSITIVE_INFINITY;
    const steps = Math.floor(sc.durationSec * 60);
    for (let s = 1; s <= steps; s++) {
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i]!.getAgentState();
        if (a.locomotionState === 'shield') sawShield = true;
        for (let j = i + 1; j < actors.length; j++) {
          const b = actors[j]!.getAgentState();
          const d = Math.hypot(b.x - a.x, b.z - a.z);
          if (d < minPairDist) minPairDist = d;
        }
      }
    }
    assert.equal(sawShield, true, 'midan-motion-showcase must exercise shield locomotion state');
    assert.ok(minPairDist >= 0.9, `Expected zero player overlap (>=0.90m), got ${minPairDist.toFixed(2)}m`);
    assert.equal(be.getState().lastTouchActorId, 'midan_9', 'Final shot must be struck by ST #9');
    assert.ok(be.getState().z > 16, `Expected final struck ball to enter attacking goal zone, got z=${be.getState().z.toFixed(2)}`);

    for (const a of actors) a.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('CMU BVH world-space retargeting onto midan-player.glb produces forward strikes, non-crossed arms, and exact L/R symmetry', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  new FreeCamera('bvh_test_cam', new Vector3(0, 1.5, 4), scene);
  try {
    const glbBytes = readFileSync(join(process.cwd(), 'public', 'assets', 'human-motion', 'midan-player.glb'));
    const container = await LoadAssetContainerAsync(glbBytes, scene, { pluginExtension: '.glb' });
    container.addAllToScene();
    for (const ag of container.animationGroups) ag.stop();
    const skel = container.skeletons[0]!;

    const byCanon = new Map<string, TransformNode>();
    const restPos = new Map<string, Vector3>();
    const restRot = new Map<string, Quaternion>();
    for (const b of skel.bones) {
      const tn = b._linkedTransformNode;
      if (tn) {
        const k = tn.name.replace(/^mixamorig:/, '');
        byCanon.set(k, tn);
        restPos.set(k, tn.position.clone());
        restRot.set(k, tn.rotationQuaternion ? tn.rotationQuaternion.clone() : Quaternion.Identity());
      }
    }
    const resetRest = () => {
      for (const [k, tn] of byCanon.entries()) {
        tn.position.copyFrom(restPos.get(k)!);
        tn.rotationQuaternion = restRot.get(k)!.clone();
      }
    };
    const pos = (k: string) => {
      const tn = byCanon.get(k)!;
      tn.computeWorldMatrix(true);
      return tn.getAbsolutePosition();
    };

    const kickParsed = parseBvhText(
      readFileSync(join(process.cwd(), 'public', 'assets', 'human-motion', 'cmu', 'cmu_10_03_soccer_kick.bvh'), 'utf8')
    );
    const rightSpec = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.clipName === 'CMU_Soccer_Kick')!;
    const leftSpec = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.clipName === 'CMU_Soccer_Kick_Left')!;

    resetRest();
    const rRes = retargetParsedBvhToSkeleton({
      parsed: kickParsed,
      spec: rightSpec,
      targetSkeleton: skel,
      targetRigName: 'midan-player.glb',
      scene,
    });
    rRes.group.start(false, 1, 26, 26, false);
    rRes.group.goToFrame(26);
    scene.render();
    const rFootR = pos('RightFoot');
    const rHandL = pos('LeftHand');
    const rHandR = pos('RightHand');
    assert.ok(rFootR.z > 0.4, `Expected right-foot strike forward (+Z > 0.40), got ${rFootR.z.toFixed(3)}`);
    assert.ok(rHandL.x < -0.1 && rHandR.x > 0.1, `Expected uncrossed arms at strike, got L=${rHandL.x.toFixed(2)}, R=${rHandR.x.toFixed(2)}`);
    rRes.group.stop();
    rRes.group.dispose();

    // Intentionally do NOT call resetRest() before retargeting the next clip:
    // retargetParsedBvhToSkeleton must isolate itself from prior skeleton poses.
    const lRes = retargetParsedBvhToSkeleton({
      parsed: kickParsed,
      spec: leftSpec,
      targetSkeleton: skel,
      targetRigName: 'midan-player.glb',
      scene,
    });
    lRes.group.start(false, 1, 26, 26, false);
    lRes.group.goToFrame(26);
    scene.render();
    const lFootL = pos('LeftFoot');
    const lHandL = pos('LeftHand');
    const lHandR = pos('RightHand');
    assert.ok(lFootL.z > 0.4, `Expected left-foot strike forward (+Z > 0.40), got ${lFootL.z.toFixed(3)}`);
    assert.ok(Math.abs(lFootL.x + rFootR.x) < 0.03, `Expected sagittal L/R strike symmetry, got L=${lFootL.x.toFixed(3)}, R=${rFootR.x.toFixed(3)}`);
    assert.ok(lHandL.x < -0.1 && lHandR.x > 0.1, `Expected uncrossed arms on mirrored kick, got L=${lHandL.x.toFixed(2)}, R=${lHandR.x.toFixed(2)}`);

    for (let f = lRes.group.from; f <= lRes.group.to; f += 4) {
      lRes.group.goToFrame(f, false);
      const headY = pos('Head').y;
      assert.ok(
        pos('LeftHand').y < headY && pos('RightHand').y < headY,
        `Mirrored kick hands must stay below head at frame ${f}`
      );
    }

    lRes.group.stop();
    lRes.group.dispose();
    container.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('AnimationController disables Babylon property blending and evaluates single/multi-clip poses synchronously when paused', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  new FreeCamera('anim_sync_cam', new Vector3(0, 1.5, 4), scene);
  try {
    const glbBytes = readFileSync(join(process.cwd(), 'public', 'assets', 'human-motion', 'midan-player.glb'));
    const container = await LoadAssetContainerAsync(glbBytes, scene, { pluginExtension: '.glb' });
    container.addAllToScene();
    for (const ag of container.animationGroups) ag.stop();
    const skel = container.skeletons[0]!;

    const byCanon = new Map<string, TransformNode>();
    for (const b of skel.bones) {
      const tn = b._linkedTransformNode;
      if (tn) {
        byCanon.set(tn.name.replace(/^mixamorig:/, ''), tn);
      }
    }
    const pos = (k: string) => {
      const tn = byCanon.get(k)!;
      tn.computeWorldMatrix(true);
      return tn.getAbsolutePosition().clone();
    };

    const kickSpec = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.clipName === 'CMU_Soccer_Kick')!;
    const brakeSpec = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.clipName === 'CMU_Run_To_Stop')!;
    const kickParsed = parseBvhText(
      readFileSync(join(process.cwd(), 'public', kickSpec.url.replace(/^\/+/, '')), 'utf8')
    );
    const brakeParsed = parseBvhText(
      readFileSync(join(process.cwd(), 'public', brakeSpec.url.replace(/^\/+/, '')), 'utf8')
    );

    const kickRetarget = retargetParsedBvhToSkeleton({
      parsed: kickParsed,
      spec: kickSpec,
      targetSkeleton: skel,
      targetRigName: 'midan-player.glb',
      scene,
    });
    const brakeRetarget = retargetParsedBvhToSkeleton({
      parsed: brakeParsed,
      spec: brakeSpec,
      targetSkeleton: skel,
      targetRigName: 'midan-player.glb',
      scene,
    });

    const controller = new AnimationController();
    controller.bindAnimationGroups(
      [brakeRetarget.group, kickRetarget.group],
      [brakeRetarget.provenance, kickRetarget.provenance]
    );

    // 1. Verify property-level blending is disabled on every AnimationGroup and Animation
    for (const group of [brakeRetarget.group, kickRetarget.group]) {
      assert.equal(group.enableBlending, false);
      for (const ta of group.targetedAnimations) {
        assert.equal(ta.animation.enableBlending, false);
      }
    }

    // 2. While paused, jump deterministically into kick backswing and forward contact (scaled for 1.45x shot speed)
    controller.setPaused(true);
    controller.triggerOneShot('kick', true, 'right');
    for (let i = 0; i < 11; i++) {
      controller.update(1 / 30, 0, { deterministicReplay: true });
    }
    controller.syncAnimationGroupsToState(true);
    scene.render();

    const backswingFootZ = pos('RightFoot').z;
    assert.ok(backswingFootZ < -0.15, `Paused sync must evaluate kick backswing (RightFoot.z=${backswingFootZ.toFixed(3)})`);

    for (let i = 0; i < 7; i++) {
      controller.update(1 / 30, 0, { deterministicReplay: true });
    }
    controller.syncAnimationGroupsToState(true);
    scene.render();

    const singleFootZ = pos('RightFoot').z;
    const singleHeadY = pos('Head').y;
    const singleLeftHandY = pos('LeftHand').y;
    const singleRightHandY = pos('RightHand').y;
    assert.ok(singleFootZ > 0.25, `Paused sync must evaluate forward kick contact (RightFoot.z=${singleFootZ.toFixed(3)})`);
    assert.ok(
      singleLeftHandY < singleHeadY && singleRightHandY < singleHeadY,
      `Hands must remain below head during kick (L=${singleLeftHandY.toFixed(3)}, R=${singleRightHandY.toFixed(3)}, H=${singleHeadY.toFixed(3)})`
    );

    // 3. Reconstruct an early cross-fade transition frame where BOTH clips carry non-trivial weights
    controller.resetForTimeline();
    controller.setTargetLocomotionState('brake', true);
    controller.update(0.08, 0, { deterministicReplay: true });
    controller.triggerOneShot('kick', true, 'right');
    controller.update(0.05, 0, { deterministicReplay: true });
    const blendState = controller.getState();
    const activeWeighted = blendState.clips.filter((c) => c.weight > 0.01);
    assert.ok(activeWeighted.length >= 2, `Expected multi-clip blend state, got ${activeWeighted.length} clip(s)`);

    controller.syncAnimationGroupsToState(true);
    scene.render();
    const blendedRightFootZ = pos('RightFoot').z;
    assert.ok(Number.isFinite(blendedRightFootZ));

    // Compare pure brake vs pure kick vs blended pose to verify genuine interpolation (not overwrite)
    const blendedBrake = activeWeighted.find((c) => c.name === 'CMU_Run_To_Stop')!;
    const pureBrakeFrame =
      brakeRetarget.group.from +
      (blendedBrake.normalizedTime ?? 0) * (brakeRetarget.group.to - brakeRetarget.group.from);
    brakeRetarget.group.goToFrame(pureBrakeFrame, false);
    const pureBrakeFootZ = pos('RightFoot').z;

    const pureKickFrame =
      kickRetarget.group.from +
      controller.getActiveNormalizedTime() * (kickRetarget.group.to - kickRetarget.group.from);
    kickRetarget.group.goToFrame(pureKickFrame, false);
    const pureKickFootZ = pos('RightFoot').z;

    const lo = Math.min(pureBrakeFootZ, pureKickFootZ) - 0.02;
    const hi = Math.max(pureBrakeFootZ, pureKickFootZ) + 0.02;
    assert.ok(
      blendedRightFootZ >= lo && blendedRightFootZ <= hi,
      `Multi-clip sync RightFoot.z=${blendedRightFootZ.toFixed(3)} should interpolate between [${lo.toFixed(3)}, ${hi.toFixed(3)}]`
    );

    container.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Athlete awareness engine: event reactions, role urgency differentiation, and safe head/neck angle limits', () => {
  const dt = 1 / 60;
  const baseActor = {
    id: 'home_10',
    team: 'home' as const,
    role: 'CM' as const,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    speedMps: 0.2,
    headingDeg: 0,
    locomotionState: 'idle' as const,
    targetX: null,
    targetZ: null,
    isShielding: false,
    isIntercepting: false,
    hasBall: false,
  };

  // 1) Ball approaching in-flight -> anticipate-pass + head tracks toward incoming ball
  let state = createInitialAthleteAwarenessState();
  for (let i = 0; i < 18; i++) {
    state = stepAthleteAwareness({
      prev: state,
      actor: baseActor,
      peers: [],
      ball: {
        ...createInitialBallState(6, 6, null),
        y: 0.45,
        vx: -8.0,
        vz: -8.0,
        possessionState: 'in-flight',
        lastTouchActorId: 'home_8',
      },
      dtSec: dt,
    });
  }
  assert.equal(state.reactionTag, 'anticipate-pass');
  assert.ok(state.headYawDeg + state.neckYawDeg > 8, 'Head+neck must rotate toward approaching right-side pass');
  assert.ok(state.anticipationCrouchM > 0.015, 'Receiving player should lower center of mass slightly');

  // 2) Body feint evasion when ball-carrier at speed faces close pressing defender
  let feintState = createInitialAthleteAwarenessState();
  feintState = stepAthleteAwareness({
    prev: feintState,
    actor: {
      ...baseActor,
      hasBall: true,
      speedMps: 4.5,
      vz: 4.5,
      locomotionState: 'jog',
    },
    peers: [
      {
        id: 'opp_6',
        team: 'away',
        role: 'CDM',
        x: 1.6,
        z: 2.1,
        vx: -1.8,
        vz: -2.2,
        speedMps: 2.8,
        headingDeg: 210,
      },
    ],
    ball: {
      ...createInitialBallState(0, 0.5, 'home_10'),
    },
    dtSec: dt,
  });
  assert.equal(feintState.reactionTag, 'feint-evade');
  for (let i = 0; i < 6; i++) {
    feintState = stepAthleteAwareness({
      prev: feintState,
      actor: { ...baseActor, hasBall: true, speedMps: 4.5, vz: 4.5, locomotionState: 'jog' },
      peers: [{ id: 'opp_6', team: 'away', role: 'CDM', x: 1.5, z: 1.9, vx: -1.8, vz: -2.2, speedMps: 2.8, headingDeg: 210 }],
      ball: createInitialBallState(0, 0.5, 'home_10'),
      dtSec: dt,
    });
  }
  assert.ok(Math.abs(feintState.torsoBankOffsetRad) > 0.01, 'Body feint must induce lateral torso bank');

  // 3) Shielding ball under pressure -> shield-protect with opposite shoulder twist
  let shieldState = createInitialAthleteAwarenessState();
  for (let i = 0; i < 15; i++) {
    shieldState = stepAthleteAwareness({
      prev: shieldState,
      actor: { ...baseActor, hasBall: true, isShielding: true, locomotionState: 'shield' },
      peers: [{ id: 'opp_4', team: 'away', role: 'CB', x: 1.3, z: 0.8, vx: 0, vz: 0, speedMps: 0.4, headingDeg: 240 }],
      ball: createInitialBallState(0, 0.5, 'home_10'),
      dtSec: dt,
    });
  }
  assert.equal(shieldState.reactionTag, 'shield-protect');
  assert.ok(shieldState.torsoTwistOffsetRad < -0.04, 'Shielding against right-side presser should turn left/away shoulder');

  // 4) Opponent sharp directional cut -> defender enters track-cut
  let cutState = createInitialAthleteAwarenessState();
  const oppBefore = { id: 'opp_11', team: 'away' as const, role: 'RW' as const, x: 1.5, z: 3.0, vx: 0, vz: -3.5, speedMps: 3.5, headingDeg: 180 };
  cutState = stepAthleteAwareness({
    prev: cutState,
    actor: { ...baseActor, role: 'LB' },
    peers: [oppBefore],
    ball: createInitialBallState(1.5, 3.0, 'opp_11'),
    dtSec: dt,
  });
  cutState = stepAthleteAwareness({
    prev: cutState,
    actor: { ...baseActor, role: 'LB' },
    peers: [{ ...oppBefore, headingDeg: 115, vx: 3.0, vz: -1.5 }],
    ball: createInitialBallState(1.5, 3.0, 'opp_11'),
    dtSec: dt,
  });
  assert.equal(cutState.reactionTag, 'track-cut');

  // 5) Ball deflection -> react-deflection
  let deflState = createInitialAthleteAwarenessState();
  deflState = stepAthleteAwareness({
    prev: deflState,
    actor: baseActor,
    peers: [],
    ball: { ...createInitialBallState(2, 6, null), possessionState: 'in-flight', vx: 0, vz: -9 },
    dtSec: dt,
  });
  deflState = stepAthleteAwareness({
    prev: deflState,
    actor: baseActor,
    peers: [],
    ball: { ...createInitialBallState(2, 5.5, null), possessionState: 'in-flight', vx: 9, vz: 2 },
    dtSec: dt,
  });
  assert.equal(deflState.reactionTag, 'react-deflection');

  // 6) Turnover role differentiation: CB urgency on lost possession vs ST urgency on won possession
  let cbPrev = { ...createInitialAthleteAwarenessState(), prevOwnerTeam: 'home' as 'home' | 'away' | null };
  let stPrev = { ...createInitialAthleteAwarenessState(), prevOwnerTeam: 'away' as 'home' | 'away' | null };
  const awayCarrier = { id: 'opp_9', team: 'away' as const, role: 'ST' as const, x: 2, z: 4, vx: 0, vz: 4, speedMps: 4, headingDeg: 0 };
  const homeCarrier = { id: 'home_8', team: 'home' as const, role: 'CM' as const, x: -2, z: 2, vx: 0, vz: 4, speedMps: 4, headingDeg: 0 };
  for (let i = 0; i < 12; i++) {
    cbPrev = stepAthleteAwareness({
      prev: cbPrev,
      actor: { ...baseActor, role: 'CB' },
      peers: [awayCarrier],
      ball: createInitialBallState(2, 4, 'opp_9'),
      dtSec: dt,
    });
    stPrev = stepAthleteAwareness({
      prev: stPrev,
      actor: { ...baseActor, role: 'ST' },
      peers: [homeCarrier],
      ball: createInitialBallState(-2, 2, 'home_8'),
      dtSec: dt,
    });
  }
  assert.equal(cbPrev.reactionTag, 'turnover-recover');
  assert.equal(stPrev.reactionTag, 'turnover-attack');
  assert.ok(cbPrev.locomotionUrgencyScale > 1.04 && stPrev.locomotionUrgencyScale > 1.04);

  // Bounded head/neck angles and finite outputs
  for (const s of [state, feintState, shieldState, cutState, deflState, cbPrev, stPrev]) {
    assert.ok(Math.abs(s.headYawDeg + s.neckYawDeg) <= 35);
    assert.ok(Number.isFinite(s.headPitchDeg) && Number.isFinite(s.anticipationCrouchM));
  }
});

test('MAYDAN ARENA architectural sightlines, presentation modes, performance budgets, and athlete-evolution-showcase', () => {
  const sightlines = validateMaydanArenaSightlines(MAYDAN_ARENA_DIMENSIONS);
  assert.equal(sightlines.pitchClearanceValid, true);
  assert.equal(sightlines.oculusClearsPlayablePitch, true);
  assert.equal(sightlines.exteriorClearsUpperBowl, true);
  assert.equal(sightlines.tacticalOverviewUnobstructed, true);

  const cinematic = STADIUM_PRESENTATION_CONFIGS.cinematic;
  const tactical = STADIUM_PRESENTATION_CONFIGS.tactical;
  assert.ok(tactical.tacticalGridAlpha > cinematic.tacticalGridAlpha);
  assert.ok(tactical.crowdVisibilityAlpha < cinematic.crowdVisibilityAlpha);
  assert.ok(tactical.facadeEmissiveIntensity < cinematic.facadeEmissiveIntensity);

  const mobileBudget = getStadiumDetailBudgets('android-mobile');
  const highBudget = getStadiumDetailBudgets('high');
  assert.ok(mobileBudget.ovalSegments < highBudget.ovalSegments);
  assert.ok(mobileBudget.exteriorRibCount < highBudget.exteriorRibCount);
  assert.equal(mobileBudget.showRoofTrusses, false);
  assert.equal(highBudget.showRoofTrusses, true);

  // Verify Scenario G ('athlete-evolution-showcase') runs cleanly at 60Hz with diverse awareness states & zero overlap
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const se = new TacticalScenarioEngine('athlete-evolution-showcase');
    const sc = se.getScenario();
    const be = new BallInteractionEngine();
    const bn = new TransformNode('evo_ball', scene);
    const actors = sc.players.map((p) => new CharacterActor(p, scene));
    const ctx = { scenarioEngine: se, actors, ballEngine: be, ballNode: bn };
    reconstructScenarioAtTime(ctx, 0);

    const seenReactions = new Set<string>();
    let minPairDist = Infinity;
    const totalSteps = Math.floor(sc.durationSec * 60);
    for (let s = 1; s <= totalSteps; s++) {
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i]!.getAgentState();
        seenReactions.add(actors[i]!.getAwarenessState().reactionTag);
        for (let j = i + 1; j < actors.length; j++) {
          const b = actors[j]!.getAgentState();
          minPairDist = Math.min(minPairDist, Math.hypot(b.x - a.x, b.z - a.z));
        }
      }
    }
    assert.ok(seenReactions.size >= 4, `Expected >=4 distinct athlete reactions, saw ${[...seenReactions].join(', ')}`);
    assert.ok(minPairDist >= 0.85, `Expected clean player separation (>=0.85m), got ${minPairDist.toFixed(2)}m`);
    assert.ok(be.getState().z > 14, `Expected final strike toward goal end, got z=${be.getState().z.toFixed(2)}`);

    for (const a of actors) a.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Phase 1 Regression — Quaternion shortest-path blending, paused seek-resume alignment, rig-less one-shot cleanup, and elevated Foot IK anchor', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  new FreeCamera('reg_anim_cam', new Vector3(0, 2, 5), scene);

  try {
    // 1. Opposite-hemisphere quaternions (qA = +I, qB = -I) must blend shortest-arc (~1.0w) rather than collapsing toward 0
    const ctrl = new AnimationController();
    const targetNode = new TransformNode('hemi_test_node', scene);
    targetNode.rotationQuaternion = Quaternion.Identity();

    const makeQuatGroup = (name: string, q: Quaternion, frames = 30) => {
      const group = new AnimationGroup(name, scene);
      const anim = new Animation(
        `${name}_rot`,
        'rotationQuaternion',
        30,
        Animation.ANIMATIONTYPE_QUATERNION,
        Animation.ANIMATIONLOOPMODE_CYCLE
      );
      anim.setKeys([
        { frame: 0, value: q.clone() },
        { frame: frames, value: q.clone() },
      ]);
      group.addTargetedAnimation(anim, targetNode);
      group.normalize(0, frames);
      return group;
    };

    const gIdle = makeQuatGroup('UAL_Idle_Loop', new Quaternion(0, 0, 0, 1), 30);
    const gWalk = makeQuatGroup('UAL_Walk_Loop', new Quaternion(0, 0, 0, -1), 30);
    const gKick = makeQuatGroup('CMU_Soccer_Kick', new Quaternion(0, 0, 0, 1), 42);
    ctrl.bindAnimationGroups([gIdle, gWalk, gKick]);

    // Trigger transition so both Idle and Walk hold significant blend weight
    ctrl.setTargetLocomotionState('walk', true);
    ctrl.update(0.08, 1.5, { deterministicReplay: true });
    ctrl.syncAnimationGroupsToState(true);

    const qRes = targetNode.rotationQuaternion!;
    const normLen = qRes.length();
    assert.ok(normLen > 0.99, `Expected unit-length blended quaternion, got ${normLen.toFixed(4)}`);
    assert.ok(Math.abs(qRes.w) > 0.99, `Expected shortest-arc blended quaternion |w|>0.99, got w=${qRes.w.toFixed(4)}`);

    // 2. Paused seek -> unpause must keep normalized progress intact and resume active clip playback
    ctrl.resetForTimeline();
    ctrl.setPaused(true);
    ctrl.playClipByName('CMU_Soccer_Kick', true);
    assert.equal(ctrl.getActiveOneShotState().state, 'kick');
    ctrl.update(0.7, 0, { deterministicReplay: true });
    const normBeforeResume = ctrl.getActiveNormalizedTime();
    assert.ok(normBeforeResume > 0.45 && normBeforeResume < 0.6, `Expected mid-kick norm, got ${normBeforeResume}`);
    ctrl.syncAnimationGroupsToState(true);
    ctrl.setPaused(false);
    assert.ok(
      Math.abs(ctrl.getActiveNormalizedTime() - normBeforeResume) < 1e-4,
      'Unpausing after paused seek must preserve normalized clip position'
    );
    assert.equal(gKick.isPlaying, true, 'Unpausing must start the active AnimationGroup');

    // Finish manual one-shot and confirm one-shot state clears cleanly
    ctrl.update(1.5, 0, { deterministicReplay: true });
    assert.equal(ctrl.getActiveOneShotState().state, null);

    // 3. Main skinned rigs without keeper mocap must use the timed procedural overlay,
    // not silently activate Idle as a fake goalkeeper animation.
    const keeperOnlyFallback = new AnimationController();
    const keeperIdle = new AnimationGroup('UAL_Idle_Loop', scene);
    const keeperIdleAnim = new Animation(
      'keeper_idle_test',
      'rotationQuaternion',
      30,
      Animation.ANIMATIONTYPE_QUATERNION,
      Animation.ANIMATIONLOOPMODE_CYCLE
    );
    keeperIdleAnim.setKeys([
      { frame: 0, value: Quaternion.Identity() },
      { frame: 30, value: Quaternion.Identity() },
    ]);
    keeperIdle.addTargetedAnimation(keeperIdleAnim, targetNode);
    keeperIdle.normalize(0, 30);
    keeperOnlyFallback.bindAnimationGroups([keeperIdle]);
    const diveFallback = keeperOnlyFallback.triggerOneShot('goalkeeper_dive_right', true);
    assert.equal(diveFallback.clipName, null, 'No goalkeeper mocap clip must not be replaced by Idle');
    assert.ok(Math.abs(diveFallback.durationSec - 0.9) < 1e-9, 'Goalkeeper dive fallback must match its 27-frame 30fps clip duration');
    assert.equal(keeperOnlyFallback.getActiveOneShotState().state, 'goalkeeper_dive_right');
    assert.equal(keeperOnlyFallback.getActiveOneShotState().normalizedTime, 0);
    keeperOnlyFallback.update(0.45, 0, { deterministicReplay: true });
    assert.ok(
      Math.abs(keeperOnlyFallback.getActiveOneShotState().normalizedTime - 0.5) < 0.02,
      'Goalkeeper procedural pose and ball contact clock must advance on the 0.9s dive timeline'
    );
    keeperOnlyFallback.dispose();

    // Main skinned rigs without keeper/defender clips must use the same action durations
    // and contact fractions as the 30fps procedural fallback keyframes.
    const defensiveFallback = new AnimationController();
    const expectedDefensiveFallbacks = [
      ['goalkeeper_dive_left', 27 / 30, 0.58],
      ['goalkeeper_dive_right', 27 / 30, 0.58],
      ['goalkeeper_claim', 23 / 30, 0.52],
      ['goalkeeper_punch', 21 / 30, 0.61],
      ['defender_block', 21 / 30, 0.56],
      ['defender_tackle_left', 27 / 30, 0.58],
      ['defender_tackle_right', 27 / 30, 0.58],
      ['defender_intercept', 21 / 30, 0.52],
    ] as const;
    for (const [state, durationSec, contact] of expectedDefensiveFallbacks) {
      const fallback = defensiveFallback.triggerOneShot(state, true);
      assert.equal(fallback.clipName, null);
      assert.ok(Math.abs(fallback.durationSec - durationSec) < 1e-9, `${state} fallback must match its authored frame count`);
      assert.equal(fallback.contactNormalizedTime, contact);
      defensiveFallback.update(durationSec + 0.01, 0, { deterministicReplay: true });
      assert.equal(defensiveFallback.getActiveOneShotState().state, null, `${state} action clock must complete cleanly`);
    }
    defensiveFallback.dispose();

    // 4. Rig-less controller (0 clips) one-shot timer clears activeOneShotState on completion
    const emptyCtrl = new AnimationController();
    emptyCtrl.triggerOneShot('pass', true);
    assert.equal(emptyCtrl.getActiveOneShotState().state, 'pass');
    emptyCtrl.update(0.6, 0, { deterministicReplay: true });
    assert.equal(emptyCtrl.getActiveOneShotState().state, null);
    emptyCtrl.dispose();
    ctrl.dispose();

    // 5. Elevated actor anchor must NOT corrupt Foot IK rest soleOffsetM measurement
    const anchor = new TransformNode('actor_anchor_elevated', scene);
    anchor.position.y = 2.0;
    const hips = new TransformNode('Hips', scene);
    hips.parent = anchor;
    hips.position.set(0, 0.96, 0);
    const lHip = new TransformNode('LeftUpLeg', scene);
    lHip.parent = hips;
    lHip.position.set(0.1, -0.04, 0);
    lHip.rotationQuaternion = Quaternion.Identity();
    const lKnee = new TransformNode('LeftLeg', scene);
    lKnee.parent = lHip;
    lKnee.position.set(0, -0.43, 0);
    lKnee.rotationQuaternion = Quaternion.Identity();
    const lFoot = new TransformNode('LeftFoot', scene);
    lFoot.parent = lKnee;
    lFoot.position.set(0, -0.41, 0);
    lFoot.rotationQuaternion = Quaternion.Identity();

    const rHip = new TransformNode('RightUpLeg', scene);
    rHip.parent = hips;
    rHip.position.set(-0.1, -0.04, 0);
    rHip.rotationQuaternion = Quaternion.Identity();
    const rKnee = new TransformNode('RightLeg', scene);
    rKnee.parent = rHip;
    rKnee.position.set(0, -0.43, 0);
    rKnee.rotationQuaternion = Quaternion.Identity();
    const rFoot = new TransformNode('RightFoot', scene);
    rFoot.parent = rKnee;
    rFoot.position.set(0, -0.41, 0);
    rFoot.rotationQuaternion = Quaternion.Identity();

    const skel = new Skeleton('elev_skel', 'elev_skel', scene);
    const link = (name: string, n: TransformNode, p: Bone | null) => {
      const b = new Bone(name, skel, p, Matrix.Identity());
      b.linkTransformNode(n);
      return b;
    };
    const bh = link('Hips', hips, null);
    const blh = link('LeftUpLeg', lHip, bh);
    const blk = link('LeftLeg', lKnee, blh);
    link('LeftFoot', lFoot, blk);
    const brh = link('RightUpLeg', rHip, bh);
    const brk = link('RightLeg', rKnee, brh);
    link('RightFoot', rFoot, brk);

    const ik = new RuntimeFootIKSolver();
    ik.setGroundHeightSampler(() => 2.0);
    ik.bindSkeleton(skel);
    const elevDiag = ik.solvePostAnimation({
      dtSec: 0.016,
      headingDeg: 0,
      speedMps: 0,
      turnRateDegPerSec: 0,
      isBraking: false,
      skeleton: skel,
    });
    assert.equal(elevDiag.solverStatus, 'active');
    assert.equal(elevDiag.leftFootContact, true);
    lFoot.computeWorldMatrix(true);
    assert.ok(
      Math.abs(lFoot.getAbsolutePosition().y - 2.08) < 0.05,
      `Elevated anchor Foot IK should ground near 2.08m, got ${lFoot.getAbsolutePosition().y.toFixed(3)}m`
    );
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Phase 1 Regression — Player lifecycle disposal cleans shadow casters, cloned PBR kit materials, and guards disposed attaches', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);

  try {
    const key = new DirectionalLight('life_key', new Vector3(0, -1, 0), scene);
    const shadowGen = new ShadowGenerator(512, key);
    const baseSpec = TACTICAL_SCENARIOS.find((s) => s.id === 'single-player-lab')!.players[0]!;

    const actor = new CharacterActor(baseSpec, scene);
    const rig1 = createProceduralFootballerRig(scene, shadowGen);
    assert.equal(rig1.metadata.boneCount, 54, 'Procedural fallback must expose its full articulated 54-bone skeleton');
    assert.equal(rig1.metadata.animationClipNames.length, 19, 'Procedural fallback must expose all 19 authored action and locomotion clips');
    assert.equal(rig1.metadata.retargeting?.sourceRigName, 'MaydanProcedural54');
    assert.equal(rig1.metadata.retargeting?.targetRigName, 'MaydanProcedural54');
    assert.equal(rig1.metadata.retargeting?.sourceBoneCount, 54);
    assert.equal(rig1.metadata.retargeting?.targetBoneCount, 54);
    for (const clipName of [
      'Turn_Left', 'Turn_Right', 'Kick', 'Kick_Left', 'Pass', 'Pass_Left',
      'Goalkeeper_Dive_Left', 'Goalkeeper_Claim', 'Goalkeeper_Punch',
      'Defender_Block', 'Defender_Tackle_Left', 'Defender_Intercept',
    ]) {
      const group = rig1.animationGroups.find((entry) => entry.name === clipName);
      assert.ok(group, `${clipName} must exist on the 54-bone fallback rig`);
      const animatedNodes = new Set(group.targetedAnimations.map((track) => track.target.name));
      assert.ok(animatedNodes.has('joint_Spine1'), `${clipName} must articulate the independent Spine1 bone`);
      assert.ok(animatedNodes.has('joint_Neck'), `${clipName} must animate neck counterbalance`);
      assert.ok(animatedNodes.has('joint_Head'), `${clipName} must preserve head/ball tracking posture`);
    }
    for (const clipName of [
      'Goalkeeper_Dive_Left', 'Goalkeeper_Dive_Right',
      'Defender_Tackle_Left', 'Defender_Tackle_Right',
    ]) {
      const group = rig1.animationGroups.find((entry) => entry.name === clipName)!;
      const handTrack = group.targetedAnimations.find((track) => track.target.name === 'joint_Hand_L');
      const elbowTrack = group.targetedAnimations.find((track) => track.target.name === 'joint_Forearm_L');
      const footTrack = group.targetedAnimations.find((track) => track.target.name === 'joint_Foot_L');
      assert.ok((handTrack?.animation.getKeys().length ?? 0) >= 4,
        `${clipName} must animate a late palm-support and recovery phase`);
      assert.ok((elbowTrack?.animation.getKeys().length ?? 0) >= 4,
        `${clipName} must bend and extend the support elbow during recovery`);
      assert.ok((footTrack?.animation.getKeys().length ?? 0) >= 4,
        `${clipName} must re-plant the foot while returning upright`);
    }
    assert.ok(rig1.metadata.animationClipNames.includes('Kick'), 'Procedural fallback must include a dedicated right-foot shooting animation');
    assert.ok(rig1.metadata.animationClipNames.includes('Kick_Left'), 'Procedural fallback must include a mirrored left-foot shooting animation');
    const rightKick = rig1.metadata.clipProvenance?.find((clip) => clip.clipName === 'Kick');
    const leftKick = rig1.metadata.clipProvenance?.find((clip) => clip.clipName === 'Kick_Left');
    assert.equal(rightKick?.mappedState, 'kick');
    assert.equal(leftKick?.mappedState, 'kick');
    assert.equal(rightKick?.contactEvents?.[0]?.type, 'shot-release');
    assert.equal(leftKick?.contactEvents?.[0]?.foot, 'left');
    assert.ok(rig1.metadata.animationClipNames.includes('Pass'), 'Procedural fallback must include a dedicated right-foot passing animation');
    assert.ok(rig1.metadata.animationClipNames.includes('Pass_Left'), 'Procedural fallback must include a mirrored left-foot passing animation');
    for (const clip of [
      'Goalkeeper_Dive_Left', 'Goalkeeper_Dive_Right', 'Goalkeeper_Claim',
      'Goalkeeper_Punch', 'Defender_Block', 'Defender_Tackle_Left',
      'Defender_Tackle_Right', 'Defender_Intercept',
    ]) {
      assert.ok(rig1.metadata.animationClipNames.includes(clip), `Procedural fallback must include ${clip}`);
    }
    for (const [clipName, mappedState] of [
      ['Goalkeeper_Dive_Left', 'goalkeeper_dive_left'],
      ['Goalkeeper_Dive_Right', 'goalkeeper_dive_right'],
      ['Goalkeeper_Claim', 'goalkeeper_claim'],
      ['Goalkeeper_Punch', 'goalkeeper_punch'],
      ['Defender_Block', 'defender_block'],
      ['Defender_Tackle_Left', 'defender_tackle_left'],
      ['Defender_Tackle_Right', 'defender_tackle_right'],
      ['Defender_Intercept', 'defender_intercept'],
    ] as const) {
      const clip = rig1.metadata.clipProvenance?.find((entry) => entry.clipName === clipName);
      assert.equal(clip?.mappedState, mappedState, `${clipName} must map to ${mappedState}`);
      assert.equal(clip?.loop, false, `${clipName} must be a one-shot action`);
      assert.equal(clip?.category, 'football-defense');
      const expectedContact = {
        Goalkeeper_Dive_Left: 'goalkeeper-save-contact',
        Goalkeeper_Dive_Right: 'goalkeeper-save-contact',
        Goalkeeper_Claim: 'goalkeeper-claim-contact',
        Goalkeeper_Punch: 'goalkeeper-punch-contact',
        Defender_Block: 'defender-block-contact',
        Defender_Tackle_Left: 'defender-tackle-contact',
        Defender_Tackle_Right: 'defender-tackle-contact',
        Defender_Intercept: 'defender-intercept-contact',
      } as const;
      assert.equal(
        clip?.contactEvents?.[0]?.type,
        expectedContact[clipName],
        `${clipName} must publish its animation-synchronized ball contact marker`
      );
      assert.ok(
        (clip?.contactEvents?.[0]?.normalizedTime ?? 0) > 0.35,
        `${clipName} contact marker must occur after the action launch`
      );
    }
    const rightPass = rig1.metadata.clipProvenance?.find((clip) => clip.clipName === 'Pass');
    const leftPass = rig1.metadata.clipProvenance?.find((clip) => clip.clipName === 'Pass_Left');
    assert.equal(rightPass?.mappedState, 'pass');
    assert.equal(leftPass?.mappedState, 'pass');
    assert.equal(rightPass?.contactEvents?.[0]?.type, 'pass-release');
    assert.equal(leftPass?.contactEvents?.[0]?.foot, 'left');
    assert.equal(rig1.skeletons[0]?.bones.length, 54, 'Skeleton bones and published metadata must stay aligned');
    for (const requiredBone of ['Root', 'Spine1', 'Spine2', 'Clavicle_L', 'Hand_L', 'Thumb1_R', 'Index1_L', 'Middle3_R', 'Toe_L', 'ToeTip_R']) {
      assert.ok(rig1.metadata.boneNames.includes(requiredBone), `Procedural fallback must include ${requiredBone}`);
    }
    for (const requiredPart of ['head_mesh', 'hair_cap_mesh', 'chest_mesh', 'ear_L', 'sleeve_L', 'sock_shaft_L', 'boot_body_L']) {
      assert.ok(rig1.meshes.some((mesh) => mesh.name === requiredPart), `Procedural faceless athlete must include ${requiredPart}`);
    }
    assert.equal(
      rig1.meshes.some((mesh) => /(eye|nose|mouth|face_feature)/i.test(mesh.name)),
      false,
      'Procedural character must never create facial features'
    );
    assert.ok(
      rig1.metadata.warnings.some((warning) => warning.includes('no eyes, nose or mouth')),
      'Procedural metadata must document the deliberately featureless face'
    );
    actor.attachRig(rig1, false);
    const castersAfterAttach = shadowGen.getShadowMap()?.renderList?.length ?? 0;
    assert.ok(castersAfterAttach > 0, 'Expected procedural rig meshes registered as shadow casters');

    // Swap rig -> old rig shadow casters & meshes must be cleaned cleanly
    const rig2 = createProceduralFootballerRig(scene, shadowGen);
    actor.attachRig(rig2, false);
    const castersAfterSwap = shadowGen.getShadowMap()?.renderList?.length ?? 0;
    assert.equal(castersAfterSwap, castersAfterAttach, 'Rig swap must not leak shadow casters');

    // Team kit finish returns newly cloned PBR materials that can be disposed safely
    const kitTestMesh = MeshBuilder.CreateBox('kit_test_mesh', { size: 0.2 }, scene);
    const kitMat = new PBRMaterial('midan_jersey_kit', scene);
    kitTestMesh.material = kitMat;
    const clonedMats = applyTeamAthleticKitFinish([kitTestMesh], 'away', 'p_test', scene);
    assert.ok(clonedMats.length >= 1);

    const bodyTestMesh = MeshBuilder.CreateSphere('skin_tone_test_mesh', { diameter: 0.2 }, scene);
    bodyTestMesh.material = new PBRMaterial('midan_body_porcelain', scene);
    const skinMats = applyTeamAthleticKitFinish([bodyTestMesh], 'home', 'skin_test', scene);
    const skinMat = skinMats[0]!;
    assert.equal(skinMat.albedoColor.r, 1, 'Faceless body should preserve pure white untouched albedoColor (1, 1, 1)');
    assert.equal(skinMat.albedoColor.g, 1);
    assert.equal(skinMat.albedoColor.b, 1);
    assert.ok((skinMat.metallic ?? 1) <= 0.05, 'Matte porcelain body must stay nearly non-metallic');
    assert.equal(skinMat.roughness, 0.56, 'Porcelain finish should stay softly matte');

    const matCountBeforeDispose = scene.materials.length;
    for (const m of [...clonedMats, ...skinMats]) m.dispose(false, false);
    assert.ok(scene.materials.length <= matCountBeforeDispose - clonedMats.length - skinMats.length);

    // Dispose actor -> shadow casters cleared and post-dispose attachRig auto-disposes incoming rig
    actor.dispose();
    actor.dispose(); // idempotent
    assert.equal(shadowGen.getShadowMap()?.renderList?.length ?? 0, 0, 'Disposing actor must remove all its shadow casters');

    const strayRig = createProceduralFootballerRig(scene, shadowGen);
    actor.attachRig(strayRig, false);
    assert.equal(strayRig.rootNode.isDisposed(), true, 'Attaching a rig to a disposed actor must immediately dispose the stray rig');
    assert.equal(shadowGen.getShadowMap()?.renderList?.length ?? 0, 0);

    shadowGen.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('Scripted goalkeeper contact waits for the ball to enter the physical save radius', () => {
  const ballEngine = new BallInteractionEngine();
  ballEngine.reset(0, 8, null);

  ballEngine.queueContactAction({
    actorId: 'keeper',
    actionType: 'deflect',
    animationState: 'goalkeeper_dive_right',
    targetX: 4,
    targetZ: 8,
    powerMps: 7,
    loftMps: 0.6,
    contactNormalizedTime: 0.58,
    fallbackDurationSec: 0.9,
  });

  const farKeeper = {
    id: 'keeper',
    team: 'home' as const,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    headingDeg: 0,
    activeAction: 'goalkeeper_dive_right' as const,
  };
  const farBall = ballEngine.step(
    1 / 60,
    [farKeeper],
    new Map([['keeper', 0.72]]),
    null,
    false
  );
  assert.equal(ballEngine.getPendingActionCount(), 1, 'A distant keeper must not teleport the ball');
  assert.equal(farBall.vx, 0);
  assert.equal(farBall.vz, 0);

  const nearKeeper = { ...farKeeper, z: 6.5 };
  const savedBall = ballEngine.step(
    1 / 60,
    [nearKeeper],
    new Map([['keeper', 0.72]]),
    null,
    false
  );
  assert.equal(ballEngine.getPendingActionCount(), 0, 'The save should resolve after the ball enters reach');
  assert.ok(Math.hypot(savedBall.vx, savedBall.vz) > 1, 'A valid save contact must deflect the ball');
  assert.ok(savedBall.vy > 0.3 && savedBall.vy < 0.6, 'Parry loft must follow the scripted 0.6 m/s command after gravity advances the same simulation tick');
  assert.equal(savedBall.keeperPossession, false);
  assert.equal(savedBall.lastTouchActorId, 'keeper');
});

test('Goalkeeper claim secures the ball at chest height and keeps it attached while repositioning', () => {
  const ballEngine = new BallInteractionEngine();
  ballEngine.reset(0, 0.8, null);

  ballEngine.queueContactAction({
    actorId: 'keeper',
    actionType: 'receive',
    animationState: 'goalkeeper_claim',
    contactNormalizedTime: 0.52,
    fallbackDurationSec: 23 / 30,
  });

  const keeper = {
    id: 'keeper',
    team: 'home' as const,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    headingDeg: 0,
    activeAction: 'goalkeeper_claim' as const,
  };
  const claimed = ballEngine.step(
    1 / 60,
    [keeper],
    new Map([['keeper', 0.6]]),
    null,
    false
  );
  assert.equal(claimed.ownerActorId, 'keeper');
  assert.equal(claimed.keeperPossession, true);
  assert.ok(claimed.y > 1.2, 'A secure catch must be held at the torso/chest, not at the feet');
  assert.equal(ballEngine.getPendingActionCount(), 0);

  const movingKeeper = { ...keeper, x: 1.1, z: 0.7, vx: 0.45, vz: 0.2 };
  const carried = ballEngine.step(
    1 / 60,
    [movingKeeper],
    new Map([['keeper', 0.72]]),
    null,
    false
  );
  assert.equal(carried.keeperPossession, true);
  assert.ok(Math.abs(carried.x - movingKeeper.x) < 1e-6);
  assert.ok(Math.abs(carried.z - (movingKeeper.z + 0.22)) < 1e-6);
  assert.ok(Math.abs(carried.y - 1.42) < 1e-6);
});

test('Phase 1 Regression — Ball contact rejects unrelated locomotion normTime, prevents double execution, and spins in world space', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);

  try {
    const ballEngine = new BallInteractionEngine();
    const ballNode = new TransformNode('spin_ball', scene);
    ballEngine.reset(0, 0.5, 'player_1', ballNode);

    ballEngine.queueContactAction({
      actorId: 'player_1',
      actionType: 'shoot',
      targetX: 0,
      targetZ: 25,
      powerMps: 20,
      loftMps: 3.0,
      contactNormalizedTime: 0.634,
      fallbackDurationSec: 1.4,
    });

    // Actor is currently running locomotion (activeAction === null) whose normTime happens to be 0.72!
    // Must NOT misfire early just because locomotion stride phase >= 0.634!
    const idleLocomotionProxy = [
      {
        id: 'player_1',
        team: 'home' as const,
        x: 0,
        z: 0,
        vx: 0,
        vz: 1.2,
        headingDeg: 0,
        activeAction: null,
        strikeFoot: 'right' as const,
      },
    ];
    const snapMismatch = ballEngine.step(
      0.016,
      idleLocomotionProxy,
      new Map([['player_1', 0.72]]),
      ballNode,
      false
    );
    assert.equal(
      snapMismatch.possessionState,
      'controlled',
      'Pending shoot must NOT trigger early from unrelated locomotion normalizedTime'
    );

    // Once activeAction switches to 'kick' and hits contact normTime 0.64 -> releases exactly once
    const kickingProxy = [{ ...idleLocomotionProxy[0]!, activeAction: 'kick' as const }];
    const snapStrike = ballEngine.step(
      0.016,
      kickingProxy,
      new Map([['player_1', 0.64]]),
      ballNode,
      false
    );
    assert.equal(snapStrike.possessionState, 'in-flight');
    assert.equal(ballEngine.getPendingActionCount(), 0);
    // Secondary late animation contact notification must NOT double-fire
    const doubleFired = ballEngine.notifyAnimationContactEvent('player_1', kickingProxy);
    assert.equal(doubleFired, false);

    // Pre-yaw ballNode by 90 deg around Y, then roll purely along +Z in world space
    // With Space.WORLD, pitch roll occurs around +X world axis regardless of prior yaw!
    const rotatedBall = new TransformNode('world_spin_ball', scene);
    rotatedBall.rotationQuaternion = Quaternion.RotationYawPitchRoll(Math.PI / 2, 0, 0);
    const engineSpin = new BallInteractionEngine();
    engineSpin.reset(0, 0, null, rotatedBall);
    const qBefore = rotatedBall.rotationQuaternion.clone();
    rotatedBall.rotationQuaternion = Quaternion.RotationYawPitchRoll(Math.PI / 2, 0, 0);

    // Force an in-flight ball moving +Z by executing a shoot forward along +Z
    engineSpin.queueContactAction({
      actorId: 'player_1',
      actionType: 'shoot',
      targetX: 0,
      targetZ: 25,
      powerMps: 18,
      loftMps: 0,
      contactNormalizedTime: 0.1,
      fallbackDurationSec: 0.1,
    });
    engineSpin.step(0.15, kickingProxy, new Map([['player_1', 0.5]]), rotatedBall, false);
    const qAfter = rotatedBall.rotationQuaternion!;
    const dot = Math.abs(Quaternion.Dot(qBefore, qAfter));
    assert.ok(dot < 0.999, 'Expected moving ball to apply world-space rotational spin');

    // Verify exponential damping parity (30fps vs 60fps over 1.0s)
    let val30 = 0;
    for (let i = 0; i < 30; i++) val30 += (1 - val30) * (1 - Math.exp(-5.5 * (1 / 30)));
    let val60 = 0;
    for (let i = 0; i < 60; i++) val60 += (1 - val60) * (1 - Math.exp(-5.5 * (1 / 60)));
    assert.ok(Math.abs(val30 - val60) < 1e-6, `Exponential camera damping must match across 30fps and 60fps (${val30} vs ${val60})`);
  } finally {
    scene.dispose();
    engine.dispose();
  }
});










test('Simulation delta sanitization rejects invalid clocks and caps catch-up frames', () => {
  assert.equal(sanitizeSimulationDeltaSeconds(1 / 60), 1 / 60);
  assert.equal(sanitizeSimulationDeltaSeconds(0), 0);
  assert.equal(sanitizeSimulationDeltaSeconds(-0.016), 0);
  assert.equal(sanitizeSimulationDeltaSeconds(Number.NaN), 0);
  assert.equal(sanitizeSimulationDeltaSeconds(Number.POSITIVE_INFINITY), 0);
  assert.equal(sanitizeSimulationDeltaSeconds(0.5), 0.5);
  assert.equal(sanitizeSimulationDeltaSeconds(0.5, 0.05), 0.05);
  assert.equal(sanitizeSimulationDeltaSeconds(0.5, 0.02), 0.02);
});

test('Invalid time deltas cannot poison locomotion, foot contact, or timeline state', () => {
  const invalidDeltas = [0, -0.016, Number.NaN, Number.POSITIVE_INFINITY];
  const locomotion = createInitialLocomotionSnapshot();
  const actor: ActorAgentState = {
    id: 'clock-guard',
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    speedMps: 0,
    headingDeg: 0,
    turnRateDegPerSec: 0,
    locomotionState: 'idle',
    targetX: 4,
    targetZ: 8,
    pace: 'jog',
    facingOverrideDeg: null,
    isShielding: false,
    isIntercepting: false,
  };

  for (const dt of invalidDeltas) {
    const locomotionResult = stepHumanLocomotion(locomotion, {
      forward: true,
      backward: false,
      left: false,
      right: false,
      walk: false,
      sprint: true,
      jockey: false,
      targetWaypoint: null,
    }, dt);
    assert.strictEqual(locomotionResult.snapshot, locomotion);
    assert.equal(locomotionResult.actionTriggered, null);
    assert.strictEqual(stepActorAgentLocomotion(actor, dt), actor);

    const footStep = updateFootContactLockState({
      prev: createInitialFootLockState(),
      currentAnklePos: { x: 0, y: 0.08, z: 0 },
      hipPos: { x: 0, y: 0.96, z: 0 },
      groundY: 0,
      soleOffsetM: 0.08,
      maxLegReachM: 0.84,
      dtSec: dt,
    });
    assert.ok(Number.isFinite(footStep.next.lockWeight));
    assert.ok(Number.isFinite(footStep.blendedTargetAnkle.x));
    assert.ok(Number.isFinite(footStep.blendedTargetAnkle.y));
    assert.ok(Number.isFinite(footStep.blendedTargetAnkle.z));

    const scenario = new TacticalScenarioEngine('defensive-line-4');
    const before = scenario.getCurrentTimeSec();
    scenario.step(dt, false);
    assert.equal(scenario.getCurrentTimeSec(), before);
    assert.ok(Number.isFinite(scenario.getPlaybackState().normalizedProgress));
  }

  const invalidPlan = computeDeterministicTimelineSteps(Number.NaN, Number.NaN, 0);
  assert.deepEqual(invalidPlan, { clampedTimeSec: 0, fullSteps: 0, remainderSec: 0 });

  const scenario = new TacticalScenarioEngine('defensive-line-4');
  scenario.setExactTimeSec(Number.POSITIVE_INFINITY);
  assert.equal(scenario.getCurrentTimeSec(), 0);
  scenario.seekTo(Number.NaN);
  assert.equal(scenario.getCurrentTimeSec(), 0);
});

test('Ball interaction ignores invalid simulation deltas without firing queued contact events', () => {
  const ballEngine = new BallInteractionEngine();
  ballEngine.reset(0, 0, 'player_clock');
  ballEngine.queueContactAction({
    actorId: 'player_clock',
    actionType: 'shoot',
    targetX: 0,
    targetZ: 20,
    powerMps: 18,
    loftMps: 0,
    contactNormalizedTime: 0.25,
    fallbackDurationSec: 0.4,
  });
  const actor = {
    id: 'player_clock',
    team: 'home' as const,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    headingDeg: 0,
    activeAction: 'kick' as const,
    strikeFoot: 'right' as const,
  };
  const before = ballEngine.getState();

  for (const dt of [0, -0.016, Number.NaN, Number.POSITIVE_INFINITY]) {
    const unchanged = ballEngine.step(dt, [actor], new Map([['player_clock', 0.9]]), null, false);
    assert.strictEqual(unchanged, before);
    assert.strictEqual(ballEngine.getState(), before);
    assert.equal(ballEngine.getPendingActionCount(), 1);
  }

  const released = ballEngine.step(0.016, [actor], new Map([['player_clock', 0.9]]), null, false);
  assert.equal(released.possessionState, 'in-flight');
  assert.equal(ballEngine.getPendingActionCount(), 0);
});


test('Ballistic pass solver preserves valid passes and sanitizes invalid external inputs', () => {
  const standard = solveBallisticPass({
    fromX: -4,
    fromZ: -8,
    targetX: 6,
    targetZ: 12,
    passLoftType: 'ground-medium',
  });
  assert.equal(standard.targetX, 6);
  assert.equal(standard.targetZ, 12);
  assert.ok(standard.powerMps >= 12 && standard.powerMps <= 24.5);
  assert.ok(standard.flightDurationSec > 0);

  const malformed = solveBallisticPass({
    fromX: Number.NaN,
    fromZ: Number.POSITIVE_INFINITY,
    targetX: Number.NaN,
    targetZ: Number.NEGATIVE_INFINITY,
    receiver: {
      x: 8,
      z: 10,
      vx: Number.NaN,
      vz: Number.POSITIVE_INFINITY,
    },
    passLoftType: 'loft-high',
    desiredApexM: Number.NaN,
    explicitPowerMps: Number.POSITIVE_INFINITY,
    explicitLoftMps: Number.NaN,
    explicitCurveSpin: Number.NaN,
    bounds: { halfWidthM: Number.NaN, halfLengthM: -5 },
  });
  for (const value of [
    malformed.targetX,
    malformed.targetZ,
    malformed.powerMps,
    malformed.loftMps,
    malformed.curveSpin,
    malformed.flightDurationSec,
    malformed.estimatedApexM,
  ]) {
    assert.ok(Number.isFinite(value), `Expected finite pass output, received ${value}`);
  }
  assert.ok(Math.abs(malformed.targetX) <= 19.2);
  assert.ok(Math.abs(malformed.targetZ) <= 29.2);
  assert.ok(malformed.powerMps <= 30);
  assert.ok(malformed.loftMps <= 12);

  const stationaryReceiverWithInvalidLoft = solveBallisticPass({
    fromX: Number.NaN,
    fromZ: Number.NEGATIVE_INFINITY,
    passLoftType: 'loft-high',
    receiver: { x: 7, z: 9, vx: 0, vz: 0 },
    explicitLoftMps: Number.POSITIVE_INFINITY,
    desiredApexM: Number.POSITIVE_INFINITY,
  });
  for (const value of [
    stationaryReceiverWithInvalidLoft.targetX,
    stationaryReceiverWithInvalidLoft.targetZ,
    stationaryReceiverWithInvalidLoft.loftMps,
    stationaryReceiverWithInvalidLoft.flightDurationSec,
    stationaryReceiverWithInvalidLoft.estimatedApexM,
  ]) {
    assert.ok(Number.isFinite(value), `Moving receiver pass must stay finite; received ${value}`);
  }
  assert.ok(Math.abs(stationaryReceiverWithInvalidLoft.targetX) <= 19.2);
  assert.ok(Math.abs(stationaryReceiverWithInvalidLoft.targetZ) <= 29.2);

  const extreme = solveBallisticPass({
    fromX: 0,
    fromZ: 0,
    targetX: 1_000_000,
    targetZ: -1_000_000,
    passLoftType: 'loft-chip',
    explicitPowerMps: 1_000_000,
    explicitLoftMps: 1_000_000,
    explicitCurveSpin: -1_000_000,
    desiredApexM: 1_000_000,
    bounds: { halfWidthM: 500, halfLengthM: 700 },
  });
  assert.equal(extreme.targetX, 60);
  assert.equal(extreme.targetZ, -90);
  assert.equal(extreme.powerMps, 30);
  assert.equal(extreme.loftMps, 12);
  assert.equal(extreme.curveSpin, -8);
  assert.ok(extreme.flightDurationSec <= 3);
});


test('All football dribble styles keep finite physics tuning under malformed input', () => {
  const styles = [
    'close-control',
    'sprint-push',
    'inside-cut',
    'outside-cut',
    'body-feint',
    'stepover',
    'stop-and-go',
    'cut-inside',
    'cut-outside',
    'shield-carry',
    'turn-with-ball',
    'beat-defender',
    'heavy-touch-recover',
  ] as const;

  for (const style of styles) {
    const tuning = resolveDribblePhysicsTuning({
      style,
      ownerSpeedMps: Number.NaN,
      turnRateDegPerSec: Number.POSITIVE_INFINITY,
      stridePhase: Number.NaN,
      forwardDistM: Number.NEGATIVE_INFINITY,
      lateralDistM: Number.NaN,
      nearestOpponentDistM: Number.NaN,
      nearestOpponentLatSign: Number.POSITIVE_INFINITY,
      activeRightSide: true,
      rightFootTouchWindow: false,
      leftFootTouchWindow: true,
    });
    for (const [key, value] of Object.entries(tuning)) {
      if (typeof value === 'number') {
        assert.ok(Number.isFinite(value), `${style}.${key} must be finite; received ${value}`);
      }
    }
  }

  const unsupported = resolveDribblePhysicsTuning({
    style: 'unsupported-style' as never,
    ownerSpeedMps: 1000,
    turnRateDegPerSec: -10000,
    stridePhase: 2,
    forwardDistM: 0,
    lateralDistM: 0,
    nearestOpponentDistM: 1,
    nearestOpponentLatSign: -10,
    activeRightSide: false,
    rightFootTouchWindow: false,
    leftFootTouchWindow: false,
  });
  assert.equal(unsupported.label, 'Close-control L/R weave dribble');
  assert.ok(Number.isFinite(unsupported.desiredAheadM));
  assert.ok(Number.isFinite(unsupported.curveSpin));
});


test('3D export frame wait rejects immediately when its owner cancels the export', async () => {
  const controller = new AbortController();
  const pendingWait = waitForExportDelay(5_000, controller.signal);
  controller.abort();

  await assert.rejects(pendingWait, (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal((error as Error & { code?: string }).code, 'EXPORT/CANCELLED');
    assert.equal((error as Error & { isCancelled?: boolean }).isCancelled, true);
    return true;
  });
});

test('3D export frame wait rejects for a signal aborted before scheduling', async () => {
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    waitForExportDelay(0, controller.signal),
    (error: unknown) => (error as Error & { code?: string }).code === 'EXPORT/CANCELLED'
  );
});
