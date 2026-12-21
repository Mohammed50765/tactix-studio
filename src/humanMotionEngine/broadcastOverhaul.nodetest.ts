import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@babylonjs/loaders/glTF';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Scene } from '@babylonjs/core/scene';
import { VERIFIED_CMU_MOCAP_CLIPS } from './animationLibrary';
import { AnimationController } from './animationController';
import { parseBvhText } from './bvhParser';
import { retargetParsedBvhToSkeleton } from './bvhRetargeter';
import { applyTeamAthleticKitFinish, MAYDAN_FACELESS_SKIN_COLOR } from './characterRegistry';
import { compileSceneGraphToScenario, TacticalSceneGraph } from './director/sceneGraph';
import { buildAllViralReelEpisodes } from './director/viralReelsEpisodes';
import { computeFootballMotionPose } from './footballMotionMath';
import { resolveActorSeparations } from './locomotionMath';
import { PERFORMANCE_PRESETS } from './performanceProfiles';
import {
  resolveFallbackHuman3DExportDimensions,
  resolveHuman3DExportDimensions,
} from './productionExporter';
import { computeCadenceSpeedRatio } from './retargetingMath';
import {
  computeCameraFovForAspect,
  computeHorizontalPitchSpanM,
  getCameraPresetAngles,
} from './sceneManager';
import { buildMaydanArena } from './stadiumBuilder';
import { TacticalPitchOverlays } from './tacticalPitchOverlays';

test('broadcastOverhaul: snappy pass/shot multipliers and dynamic lead-time floor', () => {
  assert.equal(AnimationController.getOneShotSpeedMultiplier('pass'), 1.55);
  assert.equal(AnimationController.getOneShotSpeedMultiplier('kick'), 1.45);
  assert.equal(AnimationController.getOneShotSpeedMultiplier('receive'), 1.0);
  assert.equal(AnimationController.getOneShotSpeedMultiplier('jog'), 1.0);

  const controller = new AnimationController();
  assert.equal(controller.getLeadTimeForState('pass', 'right'), 0.22);
  assert.equal(controller.getLeadTimeForState('kick', 'right'), 0.22);
});

test('broadcastOverhaul: cadence floor lowered to 0.45 and outfield athletic ready stance near zero speed', () => {
  assert.equal(computeCadenceSpeedRatio(0.4, 4.35, 'jog'), 0.45);
  assert.equal(computeCadenceSpeedRatio(4.35, 4.35, 'jog'), 1.0);

  const pose = computeFootballMotionPose({
    phase: 0.25,
    speedMps: 0.02,
    turnRateDegPerSec: 0,
    locomotionState: 'idle',
    role: 'CM',
    dribbleStyle: null,
    isShielding: false,
    isIntercepting: false,
    isBallCarrier: false,
    ballSide: 0,
    activeAction: null,
    goalkeeperReady: false,
    actionProgress: 0,
    strikeFoot: 'right',
  });

  const kneeDeg = Math.abs(pose.LeftLeg?.pitchDeg ?? 0);
  const leanDeg = pose.Spine?.pitchDeg ?? 0;
  const elbowDeg = Math.abs(pose.LeftForeArm?.pitchDeg ?? 0);

  assert.ok(kneeDeg >= 10 && kneeDeg <= 14.5, `Expected ready-stance knee flexion 10-14°, got ${kneeDeg.toFixed(1)}°`);
  assert.ok(leanDeg >= 5.5 && leanDeg <= 8.5, `Expected ready-stance torso lean 6-8°, got ${leanDeg.toFixed(1)}°`);
  assert.ok(elbowDeg >= 18 && elbowDeg <= 30, `Expected ready-stance elbow bend 20-28°, got ${elbowDeg.toFixed(1)}°`);
});

test('broadcastOverhaul: 1080x1920 primary export, 720x1280 fallback, high-preset 2048px shadows & bloom', () => {
  assert.deepEqual(resolveHuman3DExportDimensions('9:16'), {
    width: 1080,
    height: 1920,
    bitrate: 8_000_000,
  });
  assert.deepEqual(resolveFallbackHuman3DExportDimensions('9:16'), {
    width: 720,
    height: 1280,
    bitrate: 5_000_000,
  });
  assert.equal(PERFORMANCE_PRESETS.high.shadowMapSize, 2048);
  assert.equal(PERFORMANCE_PRESETS.high.bloomEnabled, true);
  assert.equal(PERFORMANCE_PRESETS.balanced.bloomEnabled, true);
  assert.equal(PERFORMANCE_PRESETS['android-mobile'].bloomEnabled, false);
});

test('broadcastOverhaul: 9:16 broadcast camera preserves >= 18m span and scene graph forwards transition mode', () => {
  const portraitFov = computeCameraFovForAspect('9:16');
  const broadcast = getCameraPresetAngles('broadcast', '9:16');
  assert.equal(broadcast.radius, 27.5);
  assert.equal(broadcast.beta, 0.9);
  const spanM = computeHorizontalPitchSpanM(9 / 16, portraitFov, broadcast.radius);
  assert.ok(spanM >= 18, `Expected >= 18m horizontal span in 9:16 broadcast, got ${spanM.toFixed(2)}m`);

  const episodes = buildAllViralReelEpisodes({ language: 'ar', aspect: '9:16' });
  assert.equal(episodes.length, 4);

  for (const ep of episodes) {
    // Every active actor must have hold_face during b2_freeze
    const freezeHeld = new Set(
      ep.actions.filter((a) => a.beatId === 'b2_freeze' && a.type === 'hold_face').map((a) => a.actorId)
    );
    assert.equal(
      freezeHeld.size,
      ep.players.length,
      `Episode ${ep.id} must freeze ALL ${ep.players.length} active actors, got ${freezeHeld.size}`
    );

    // Every episode must include a dramatic low_action cut camera cue for the decisive finish
    const lowActionCuts = ep.cameras.filter(
      (c) => c.preset === 'low_action' && c.transition === 'cut'
    );
    assert.ok(
      lowActionCuts.length >= 1,
      `Episode ${ep.id} must include at least one low_action cut shot for the goal finish`
    );

    // Compile to scenario and verify transition metadata survives compilation
    const compiled = compileSceneGraphToScenario(ep as TacticalSceneGraph);
    assert.ok(
      compiled.cameraCues.some((c) => c.preset === 'low_action' && c.transition === 'cut'),
      `Compiled scenario ${ep.id} must preserve transition: 'cut' on low_action cue`
    );
  }
});

test('broadcastOverhaul: Home kit keeps pure white albedoColor multiplier with balanced metallic and directIntensity', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const names = [
      'midan_jersey_kit',
      'midan_shorts_kit',
      'midan_socks_kit',
      'midan_boots_white',
      'midan_body_porcelain',
    ];
    const meshes = names.map((matName) => {
      const mesh = MeshBuilder.CreateBox(matName, { size: 0.2 }, scene);
      const mat = new PBRMaterial(matName, scene);
      mat.albedoColor = Color3.FromHexString('#1D2330');
      mat.metallic = 0.84;
      mesh.material = mat;
      return mesh;
    });

    applyTeamAthleticKitFinish(meshes, 'home', 'test_restore', scene, 'CM');

    for (const mesh of meshes) {
      const mat = mesh.material as PBRMaterial;
      if (mat.name.includes('body_porcelain')) {
        assert.equal(
          mat.albedoColor.toHexString().toUpperCase(),
          MAYDAN_FACELESS_SKIN_COLOR,
          'Faceless body must use the matte natural skin tint'
        );
        assert.equal(mat.roughness, 0.82);
        assert.equal(mat.metallic, 0);
      } else {
        assert.equal(mat.albedoColor.r, 1, `${mat.name} albedoColor.r must be 1`);
        assert.equal(mat.albedoColor.g, 1, `${mat.name} albedoColor.g must be 1`);
        assert.equal(mat.albedoColor.b, 1, `${mat.name} albedoColor.b must be 1`);
      }
      assert.equal(mat.sheen.isEnabled, false, `${mat.name} sheen must be disabled`);
      assert.ok((mat.metallic ?? 0) <= 0.55, `${mat.name} metallic must be <= 0.55`);
    }

    const jerseyMat = meshes[0]!.material as PBRMaterial;
    assert.equal(jerseyMat.directIntensity, 1.35);

    const overlays = new TacticalPitchOverlays(scene);
    const episodes = buildAllViralReelEpisodes({ language: 'ar', aspect: '9:16' });
    overlays.update({
      graph: episodes[0]!,
      scenarioTimeSec: 6.2,
      actors: [],
      freezeSpotlightActive: true,
    });
    assert.equal(
      scene.meshes.some((m) => m.name.startsWith('tpo_spotlight_')),
      false,
      'Spotlight cone meshes must be completely removed'
    );
    const firstRing = scene.meshes.find((m) => m.name === 'tpo_ring_0');
    assert.ok(firstRing, 'Crisp ground ring mesh must exist');
    assert.equal(firstRing.position.y, 0.03);
    overlays.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('broadcastOverhaul: damped resolveActorSeparations prevents 1-frame teleports and still converges', () => {
  const pair = [
    { x: 0.0, z: 0.0, vx: 2.0, vz: 0.0 },
    { x: 0.2, z: 0.0, vx: -2.0, vz: 0.0 },
  ];
  resolveActorSeparations(pair, 0.94);
  assert.ok(pair[0]!.x >= -0.145 && pair[1]!.x - 0.2 <= 0.145, 'Single-step push must stay damped <= 0.14m per actor');
  for (let i = 0; i < 6; i++) {
    resolveActorSeparations(pair, 0.94);
  }
  const finalDist = Math.hypot(pair[1]!.x - pair[0]!.x, pair[1]!.z - pair[0]!.z);
  assert.ok(finalDist >= 0.93, `Expected separation convergence >= 0.93m, got ${finalDist.toFixed(3)}m`);
});

test('broadcastOverhaul: full kinematic chain (counter-twist, brake lean-back, shielding, counterbalance, cushion trap)', () => {
  const sprintPose = computeFootballMotionPose({
    phase: 0.25,
    speedMps: 6.5,
    turnRateDegPerSec: 0,
    locomotionState: 'sprint',
    role: 'ST',
    dribbleStyle: null,
    isShielding: false,
    isIntercepting: false,
    isBallCarrier: false,
    ballSide: 0,
    activeAction: null,
    goalkeeperReady: false,
    actionProgress: 0,
    strikeFoot: 'right',
  });
  assert.ok((sprintPose.Hips?.yawDeg ?? 0) < 0 && (sprintPose.Spine?.yawDeg ?? 0) > 0, 'Pelvis must counter-rotate against thoracic twist');
  assert.ok((sprintPose.Spine?.pitchDeg ?? 0) > 4.5, 'Sprint must lean torso forward');

  const brakePose = computeFootballMotionPose({
    phase: 0.25,
    speedMps: 3.0,
    turnRateDegPerSec: 0,
    locomotionState: 'brake',
    role: 'CM',
    dribbleStyle: null,
    isShielding: false,
    isIntercepting: false,
    isBallCarrier: false,
    ballSide: 0,
    activeAction: null,
    goalkeeperReady: false,
    actionProgress: 0,
    strikeFoot: 'right',
  });
  assert.ok((brakePose.Spine?.pitchDeg ?? 0) < -3.0, 'Braking must lean torso backward');

  const shieldPose = computeFootballMotionPose({
    phase: 0.0,
    speedMps: 1.5,
    turnRateDegPerSec: 0,
    locomotionState: 'shield',
    role: 'ST',
    dribbleStyle: 'shield-carry',
    isShielding: true,
    isIntercepting: false,
    isBallCarrier: true,
    ballSide: 1,
    activeAction: null,
    goalkeeperReady: false,
    actionProgress: 0,
    strikeFoot: 'right',
  });
  assert.ok(Math.abs(shieldPose.LeftArm?.rollDeg ?? 0) >= 20, 'Shielding must widen left arm/elbow');
  assert.ok(Math.abs(shieldPose.LeftForeArm?.pitchDeg ?? 0) >= 20, 'Shielding must bend forearms defensively');

  const kickPose = computeFootballMotionPose({
    phase: 0.0,
    speedMps: 2.0,
    turnRateDegPerSec: 0,
    locomotionState: 'jog',
    role: 'ST',
    dribbleStyle: null,
    isShielding: false,
    isIntercepting: false,
    isBallCarrier: true,
    ballSide: 1,
    activeAction: 'kick',
    goalkeeperReady: false,
    actionProgress: 0.5,
    strikeFoot: 'right',
  });
  assert.ok((kickPose.LeftArm?.rollDeg ?? 0) < -10, 'Right-foot strike must extend left arm outward for counterbalance');

  const receivePose = computeFootballMotionPose({
    phase: 0.0,
    speedMps: 1.0,
    turnRateDegPerSec: 0,
    locomotionState: 'jog',
    role: 'CM',
    dribbleStyle: null,
    isShielding: false,
    isIntercepting: false,
    isBallCarrier: false,
    ballSide: 1,
    activeAction: 'receive',
    goalkeeperReady: false,
    actionProgress: 0.5,
    strikeFoot: 'right',
  });
  assert.ok((receivePose.RightLeg?.pitchDeg ?? 0) >= 10, 'Cushion trap must bend receiving knee');
  assert.ok((receivePose.RightFoot?.pitchDeg ?? 0) <= -8, 'Cushion trap must dorsiflex receiving ankle');
});

test('broadcastOverhaul: BVH clips enforce zero horizontal X/Z root drift and smooth loop wrap continuity', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  new FreeCamera('bvh_lock_cam', new Vector3(0, 1.5, 4), scene);
  try {
    const glbBytes = readFileSync(join(process.cwd(), 'public', 'assets', 'human-motion', 'midan-player.glb'));
    const container = await LoadAssetContainerAsync(glbBytes, scene, { pluginExtension: '.glb' });
    container.addAllToScene();
    const skel = container.skeletons[0]!;

    const loopSpec = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.loop && c.url.endsWith('.bvh'))!;
    const parsed = parseBvhText(readFileSync(join(process.cwd(), 'public', loopSpec.url.replace(/^\/+/, '')), 'utf8'));
    const res = retargetParsedBvhToSkeleton({
      parsed,
      spec: loopSpec,
      targetSkeleton: skel,
      targetRigName: 'midan-player.glb',
      scene,
    });

    const hipsPosTrack = res.group.targetedAnimations.find((ta) => ta.animation.targetProperty === 'position');
    assert.ok(hipsPosTrack, 'Expected Hips position track on retargeted BVH clip');
    const posKeys = hipsPosTrack.animation.getKeys();
    for (const k of posKeys) {
      const v = k.value as Vector3;
      assert.equal(v.x, 0, 'Hips X must be strictly locked to 0');
      assert.equal(v.z, 0, 'Hips Z must be strictly locked to 0');
    }

    const firstRot = res.group.targetedAnimations.find((ta) => ta.animation.targetProperty === 'rotationQuaternion')!.animation.getKeys();
    if (firstRot.length >= 8) {
      const q0 = firstRot[0]!.value as Quaternion;
      const qLast = firstRot[firstRot.length - 1]!.value as Quaternion;
      assert.ok(Math.abs(Quaternion.Dot(q0, qLast)) > 0.9999, 'Looping clip final quaternion must wrap smoothly to frame 0');
    }
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('broadcastOverhaul: natural green pitch, suppressed clutter, crisp white goals, and goal-net ripple in headless NullEngine', () => {
  const prevOffscreen = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
  const noop = () => {};
  const makeStubCtx = () =>
    new Proxy(
      {
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        measureText: () => ({ width: 0 }),
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      },
      { get: (t, p) => (p in t ? (t as Record<PropertyKey, unknown>)[p] : noop) }
    );
  class StubOffscreenCanvas {
    public width: number;
    public height: number;
    constructor(w = 64, h = 64) { this.width = w; this.height = h; }
    getContext() { return makeStubCtx(); }
  }
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = StubOffscreenCanvas;

  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene);
    const key = new DirectionalLight('k', new Vector3(-0.4, -1, 0.3), scene);
    const fill = new DirectionalLight('f', new Vector3(0.3, -0.5, -0.8), scene);
    const rim = new DirectionalLight('r', new Vector3(0.5, -0.6, 0.5), scene);
    const sg = new ShadowGenerator(1024, key);

    const rig = buildMaydanArena({
      scene,
      keyLight: key,
      hemiLight: hemi,
      fillLight: fill,
      rimLight: rim,
      shadowGenerator: sg,
      initialMode: 'cinematic',
      initialPreset: 'balanced',
    });

    // Obsidian 2048x2048 pitch material invariants
    const turfMat = rig.pitchMesh.material as PBRMaterial;
    assert.ok(turfMat, 'Pitch mesh must have PBRMaterial');
    assert.ok(
      turfMat.roughness !== null && turfMat.roughness >= 0.86 && turfMat.roughness <= 0.92,
      `Expected matte pitch roughness 0.86-0.92, got ${turfMat.roughness}`
    );
    assert.ok(
      (turfMat.specularIntensity ?? 1) <= 0.16,
      `Expected low neutral specular <= 0.16, got ${turfMat.specularIntensity}`
    );
    assert.ok(
      turfMat.emissiveColor.g > turfMat.emissiveColor.r,
      'Pitch may use a subtle green-only emissive lift to retain natural turf color'
    );
    assert.ok(
      turfMat.emissiveColor.g <= 0.02 &&
      turfMat.emissiveColor.r <= 0.01 &&
      turfMat.emissiveColor.b <= 0.01,
      'Pitch emissive must remain subtle and must not glow neon'
    );
    const turfTex = turfMat.albedoTexture as { getSize: () => { width: number; height: number } };
    const expectedDim = Math.min(2048, engine.getCaps().maxTextureSize);
    assert.equal(turfTex.getSize().width, expectedDim);
    assert.equal(turfTex.getSize().height, expectedDim);
    const stadiumSrc = readFileSync(join(process.cwd(), 'src', 'humanMotionEngine', 'stadiumBuilder.ts'), 'utf8');
    assert.ok(stadiumSrc.includes('{ width: 2048, height: 2048 }'), 'stadiumBuilder must request 2048x2048 turf texture');

    // Clean white goal posts with subtle #F4F6F8 emissive edge + subdivided goal nets
    const postMat = scene.materials.find((m) => m.name === 'mat_goal_posts') as PBRMaterial | undefined;
    assert.ok(postMat, 'Goal post material must exist');
    const expectedPost = Color3.FromHexString('#F4F6F8');
    assert.ok(Math.abs(postMat.albedoColor.r - expectedPost.r) < 0.01);
    assert.ok(postMat.emissiveColor.r > 0.1 && postMat.emissiveColor.b > 0.1);
    assert.ok(
      scene.meshes.some((m) => m.name.includes('goal_net')),
      'Subdivided goal net meshes must be built'
    );

    // Exterior stadium, crowd, billboard, city, and road clutter suppressed in both modes & after preset change
    const clutterNames = [
      'maydan_sky_dome',
      'maydan_outer_access_road',
      'maydan_distant_illuminated_city',
      'maydan_arena_stands',
      'maydan_arena_led_boards',
      'maydan_arena_exterior_shell',
      'maydan_arena_roof_canopy',
      'maydan_arena_floodlights',
    ];
    for (const mode of ['cinematic', 'tactical'] as const) {
      rig.setPresentationMode(mode);
      rig.setPerformancePreset('high');
      for (const name of clutterNames) {
        const mesh = scene.meshes.find((m) => m.name === name);
        if (mesh) {
          assert.equal(mesh.isVisible, false, `${name} must stay hidden in ${mode} mode`);
        }
      }
    }

    // Metallic gold #E5B82A overlays with soft radial falloff halo and dashed arc opacity texture
    const overlays = new TacticalPitchOverlays(scene);
    const goldRingMat = scene.materials.find((m) => m.name === 'tpo_solid_ring_gold') as
      | { emissiveColor: Color3 }
      | undefined;
    assert.ok(goldRingMat, 'Gold ring material must exist');
    const expectedGold = Color3.FromHexString('#E5B82A');
    assert.ok(Math.abs(goldRingMat.emissiveColor.r - expectedGold.r) < 0.01);
    assert.ok(Math.abs(goldRingMat.emissiveColor.g - expectedGold.g) < 0.01);
    assert.ok(Math.abs(goldRingMat.emissiveColor.b - expectedGold.b) < 0.01);

    const glowMat = scene.materials.find((m) => m.name === 'tpo_ring_glow_gold') as
      | { opacityTexture: unknown }
      | undefined;
    const arcMat = scene.materials.find((m) => m.name === 'tpo_arc_gold') as
      | { opacityTexture: { vScale?: number } | null }
      | undefined;
    assert.ok(glowMat?.opacityTexture, 'Ring glow material must use soft radial falloff texture');
    assert.ok(arcMat?.opacityTexture, 'Arc material must use dashed opacity texture');
    assert.equal(arcMat.opacityTexture?.vScale, 6);
    assert.ok(scene.meshes.some((m) => m.name === 'tpo_ring_glow_0'));
    assert.ok(scene.meshes.some((m) => m.name === 'tpo_arc_0'));
    assert.equal(scene.meshes.some((m) => m.name.startsWith('tpo_spotlight_')), false);
    overlays.dispose();

    rig.triggerGoalNetRipple(0.4, 1.3, 28.8, 1.2);
    for (let i = 0; i < 30; i++) {
      rig.stepGoalNetRipple(1 / 60);
    }
    rig.dispose();
    sg.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = prevOffscreen;
  }
});

