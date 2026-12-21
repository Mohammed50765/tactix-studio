import '@babylonjs/core/Culling/ray';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PointerEventTypes, PointerInfo } from '@babylonjs/core/Events/pointerEvents';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Observer } from '@babylonjs/core/Misc/observable';
import { Scene } from '@babylonjs/core/scene';
import { BALL_RADIUS_M, clampToPitchBounds } from './locomotionMath';
import { PERFORMANCE_PRESETS, resolveHardwareScalingLevel } from './performanceProfiles';
import { buildMaydanArena, MaydanArenaRig } from './stadiumBuilder';
import { resolveArenaFieldDimensions } from './stadiumSpec';
import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';
import {
  CameraPresetId,
  GoalDimensionsSpec,
  MAYDAN_3D_PITCH_BOUNDS,
  PerformanceQualityPreset,
  PitchZoneBounds,
  StadiumPresentationMode,
} from './types';

export interface SceneManagerCallbacks {
  onPitchGroundClick: (x: number, z: number) => void;
  onContextLostChange: (lost: boolean) => void;
  onBeforeFrame: (dtSec: number) => void;
  onBeforeAnimationFrame?: () => void;
  onPostAnimationFrame?: (dtSec: number) => void;
}

/**
 * Vertical FOV in radians for each aspect mode.
 * Portrait (9:16) widens vertical FOV to 1.12 rad (~64°) so horizontal FOV shows ~20.8m
 * at broadcast radius 29.5m without cropping wide wingers or strikers.
 */
/**
 * Resolves an equivalent target alpha on the shortest angular arc.
 * ArcRotateCamera.alpha can accumulate beyond +/- 2π after user orbit input;
 * interpolating directly to a preset angle can otherwise spin almost a full turn.
 */
export function resolveShortestCameraAlpha(currentAlpha: number, targetAlpha: number): number {
  const safeCurrent = Number.isFinite(currentAlpha) ? currentAlpha : 0;
  const safeTarget = Number.isFinite(targetAlpha) ? targetAlpha : safeCurrent;
  const delta = Math.atan2(
    Math.sin(safeTarget - safeCurrent),
    Math.cos(safeTarget - safeCurrent)
  );
  return safeCurrent + delta;
}

/**
 * Adds a small velocity-based composition lead without allowing the camera to drift
 * too far ahead of the action. Invalid motion data safely resolves to the current point.
 */
export function resolveCameraLookAhead(
  position: { x: number; z: number },
  velocity: { x: number; z: number },
  leadTimeSec: number,
  maxLeadDistanceM = 2.6
): { x: number; z: number } {
  const safeX = Number.isFinite(position.x) ? position.x : 0;
  const safeZ = Number.isFinite(position.z) ? position.z : 0;
  const safeLeadTime = Number.isFinite(leadTimeSec)
    ? Math.max(0, Math.min(0.65, leadTimeSec))
    : 0;
  const safeMaxLead = Number.isFinite(maxLeadDistanceM)
    ? Math.max(0, Math.min(8, maxLeadDistanceM))
    : 0;
  let leadX = Number.isFinite(velocity.x) ? velocity.x * safeLeadTime : 0;
  let leadZ = Number.isFinite(velocity.z) ? velocity.z * safeLeadTime : 0;
  const leadDistance = Math.hypot(leadX, leadZ);

  if (leadDistance > safeMaxLead && leadDistance > 0) {
    const scale = safeMaxLead / leadDistance;
    leadX *= scale;
    leadZ *= scale;
  }

  return { x: safeX + leadX, z: safeZ + leadZ };
}

export function computeCameraFovForAspect(aspectMode: '16:9' | '9:16'): number {
  return aspectMode === '9:16' ? 1.14 : 0.80;
}

/**
 * Computes the horizontal pitch span (meters) visible at the camera target plane.
 */
export function computeHorizontalPitchSpanM(
  aspectRatio: number,
  verticalFovRad: number,
  radiusM: number
): number {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 9 / 16;
  const safeFov = Number.isFinite(verticalFovRad) ? Math.max(0.1, Math.min(2.2, verticalFovRad)) : 0.8;
  const safeRadius = Number.isFinite(radiusM) && radiusM > 0 ? radiusM : 1;
  return 2 * safeRadius * safeAspect * Math.tan(safeFov * 0.5);
}

export function getCameraPresetAngles(
  preset: CameraPresetId,
  aspectMode: '16:9' | '9:16'
): { alpha: number; beta: number; radius: number } {
  const isPortrait = aspectMode === '9:16';
  switch (preset) {
    case 'stadium_aerial':
      return { alpha: -0.78, beta: 0.78, radius: 112.0 };
    case 'stadium_exterior':
      // Elevated three-quarter architectural view, matching the reference's wide exterior composition.
      return { alpha: -2.32, beta: 1.12, radius: 190.0 };
    case 'broadcast':
      return { alpha: -Math.PI / 2, beta: isPortrait ? 0.90 : 1.04, radius: isPortrait ? 27.5 : 13.5 };
    case 'tactical_overview':
      return { alpha: -Math.PI / 2, beta: isPortrait ? 0.78 : 0.62, radius: isPortrait ? 36.5 : 25.0 };
    case 'follow':
      return { alpha: -Math.PI / 2, beta: 1.15, radius: isPortrait ? 9.5 : 6.4 };
    case 'player_track':
      return { alpha: -Math.PI / 2 + 0.32, beta: 1.24, radius: 5.2 };
    case 'low_action':
      return { alpha: -Math.PI / 2 + 0.42, beta: 1.35, radius: isPortrait ? 6.2 : 4.5 };
    case 'action_closeup':
      return { alpha: -Math.PI / 2 + 0.56, beta: 1.28, radius: isPortrait ? 4.4 : 3.1 };
    case 'touchline':
      return { alpha: -0.18, beta: 1.18, radius: isPortrait ? 18.0 : 14.5 };
    case 'topdown':
      return { alpha: -Math.PI / 2, beta: isPortrait ? 0.50 : 0.28, radius: isPortrait ? 38.0 : 27.0 };
    case 'side':
      return { alpha: 0, beta: 1.38, radius: 4.6 };
    case 'front':
      return { alpha: Math.PI / 2, beta: 1.36, radius: 4.4 };
    case 'rear':
      return { alpha: -Math.PI / 2, beta: 1.34, radius: 4.4 };
    case 'three_quarter':
      return { alpha: Math.PI / 4, beta: 1.18, radius: 6.6 };
  }
}

export function resolveCameraTargetForPreset(
  preset: CameraPresetId,
  aspectMode: '16:9' | '9:16',
  focusPos: { x: number; z: number }
): { x: number; y: number; z: number } {
  if (preset === 'stadium_exterior') {
    return { x: 0, y: 9.5, z: 0 };
  }
  if (preset === 'stadium_aerial') {
    return { x: 0, y: 4.0, z: 0 };
  }
  if (preset === 'topdown' || preset === 'tactical_overview') {
    return {
      x: aspectMode === '9:16' ? focusPos.x * 0.2 : focusPos.x * 0.5,
      y: preset === 'topdown' ? 0.3 : 0.6,
      z: focusPos.z * 0.45,
    };
  }
  if (preset === 'broadcast' && aspectMode === '9:16') {
    return { x: focusPos.x * 0.5, y: 1.0, z: focusPos.z };
  }
  if (preset === 'action_closeup' || preset === 'low_action') {
    return { x: focusPos.x, y: 0.85, z: focusPos.z };
  }
  return { x: focusPos.x, y: 1.0, z: focusPos.z };
}

interface CameraGoal {
  alpha: number;
  beta: number;
  radius: number;
  startAlpha: number;
  startBeta: number;
  startRadius: number;
  elapsedSec: number;
  durationSec: number;
  active: boolean;
}

export interface SceneCameraSnapshot {
  preset: CameraPresetId;
  alpha: number;
  beta: number;
  radius: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  cameraGoal: CameraGoal;
}

export class SceneManager {
  public readonly engine: Engine;
  public readonly scene: Scene;
  public readonly camera: ArcRotateCamera;
  public readonly shadowGenerator: ShadowGenerator;
  public readonly ballNode: TransformNode;
  public readonly ballShadowDisc: Mesh;
  private readonly waypointRing: Mesh;
  private readonly keyLight: DirectionalLight;
  private readonly hemiLight: HemisphericLight;
  private readonly frontFillLight: DirectionalLight;
  private readonly rimLight: DirectionalLight;
  private readonly arenaRig: MaydanArenaRig;
  private pitchMesh: Mesh;
  private activePitchBounds: PitchZoneBounds = { ...MAYDAN_3D_PITCH_BOUNDS };
  private cameraPreset: CameraPresetId = 'player_track';
  private aspectMode: '16:9' | '9:16' = '9:16';
  private presentationMode: StadiumPresentationMode = 'cinematic';
  private cameraGoal: CameraGoal = {
    alpha: -Math.PI / 2,
    beta: 1.04,
    radius: 5.2,
    startAlpha: -Math.PI / 2,
    startBeta: 1.04,
    startRadius: 5.2,
    elapsedSec: 0,
    durationSec: 0.55,
    active: false,
  };
  private baseExposure = 1.12;
  private baseContrast = 1.14;
  private baseSaturation = 0;
  private rewindWeight = 0.0;
  private shakeRemainingSec = 0;
  private shakeTotalSec = 0.18;
  private fovPunchWeight = 0;
  private savedExportSize: { width: number; height: number; scaling: number } | null = null;
  private lastDtSec = 1 / 60;
  private performancePreset: PerformanceQualityPreset = 'high';
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId: number | null = null;
  private beforeRenderObserver: Observer<Scene> | null = null;
  private pointerObserver: Observer<PointerInfo> | null = null;
  private liveLoopActive = false;
  private disposed = false;

  // Scratch vectors for zero-allocation camera updates
  private readonly desiredCameraTarget = new Vector3();
  private readonly tmpCameraTargetVec = new Vector3();

  private readonly liveRenderLoopTick = () => {
    if (this.disposed || !this.liveLoopActive) return;
    const dtSec = sanitizeSimulationDeltaSeconds(
      this.engine.getDeltaTime() / 1000,
      DEFAULT_MAX_SIMULATION_DELTA_SEC,
      0.001
    );
    this.lastDtSec = dtSec;
    this.callbacks.onBeforeFrame(dtSec);
    this.callbacks.onBeforeAnimationFrame?.();
    this.scene.render();
  };

  private readonly onWebGLContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLostChange(true);
  };

  private readonly onWebGLContextRestored = () => {
    this.callbacks.onContextLostChange(false);
  };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: SceneManagerCallbacks
  ) {
    this.engine = new Engine(canvas, true, {
      preserveDrawingBuffer: true,
      stencil: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.engine.setHardwareScalingLevel(resolveHardwareScalingLevel('high', dpr));

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.035, 0.043, 0.055, 1);
    this.scene.ambientColor = new Color3(0.22, 0.23, 0.26);

    // 3-Point Broadcast Stadium Lighting (bright, crisp direct-lit PBR without HDR IBL darkening)
    this.hemiLight = new HemisphericLight('stadium_ambient', new Vector3(0, 1, 0), this.scene);
    this.hemiLight.intensity = 0.88;
    this.hemiLight.diffuse = new Color3(0.96, 0.98, 1.0);
    this.hemiLight.groundColor = new Color3(0.11, 0.11, 0.09);

    this.keyLight = new DirectionalLight(
      'stadium_key_light',
      new Vector3(-0.45, -1.0, 0.38).normalize(),
      this.scene
    );
    this.keyLight.position = new Vector3(16, 32, -14);
    this.keyLight.intensity = 1.95;
    this.keyLight.diffuse = new Color3(1.0, 0.98, 0.93);

    this.frontFillLight = new DirectionalLight(
      'stadium_front_fill',
      new Vector3(0.28, -0.45, -0.85).normalize(),
      this.scene
    );
    this.frontFillLight.intensity = 0.65;
    this.frontFillLight.diffuse = new Color3(0.90, 0.94, 1.0);

    this.rimLight = new DirectionalLight(
      'stadium_gold_rim',
      new Vector3(0.55, -0.65, 0.5).normalize(),
      this.scene
    );
    this.rimLight.intensity = 0.72;
    this.rimLight.diffuse = Color3.FromHexString('#FFE69C');

    // Broadcast ACES Filmic Tone Mapping + subtle cinematic vignette (native WebGL2 MSAA, zero blur)
    const ipc = this.scene.imageProcessingConfiguration;
    ipc.toneMappingEnabled = true;
    ipc.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ipc.exposure = this.baseExposure;
    ipc.contrast = this.baseContrast;
    ipc.vignetteEnabled = true;
    ipc.vignetteWeight = 0.75;
    ipc.vignetteStretch = 0.45;
    ipc.vignetteColor = new Color4(0.02, 0.03, 0.05, 0);

    // Explicitly keep environmentTexture null so direct-lit PBR metallic gold stays brilliant
    this.scene.environmentTexture = null;

    this.shadowGenerator = new ShadowGenerator(2048, this.keyLight);
    this.shadowGenerator.usePercentageCloserFiltering = true;
    this.shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    this.shadowGenerator.bias = 0.00045;
    this.shadowGenerator.normalBias = 0.014;
    this.shadowGenerator.darkness = 0.30;
    this.fitShadowFrustumToPitch(this.activePitchBounds);

    // Frame the athlete first. The wide stadium remains available through the camera presets.
    this.camera = new ArcRotateCamera(
      'maydan_human_camera',
      -Math.PI / 2 + 0.32,
      1.24,
      5.2,
      new Vector3(0, 1.0, -4.0),
      this.scene
    );
    this.camera.fov = computeCameraFovForAspect(this.aspectMode);
    this.camera.attachControl(canvas, true);
    this.camera.lowerBetaLimit = 0.16;
    this.camera.upperBetaLimit = Math.PI / 2 - 0.02;
    this.camera.lowerRadiusLimit = 1.4;
    this.camera.upperRadiusLimit = 185;
    this.camera.maxZ = 650;
    this.camera.wheelPrecision = 18;
    this.camera.panningSensibility = 450;

    // Build Complete MAYDAN ARENA 3D Stadium (Exterior Shell, Illuminated Facades, Diagrid Roof, Stands, Goals+Nets, Dugouts, Turf)
    this.arenaRig = buildMaydanArena({
      scene: this.scene,
      keyLight: this.keyLight,
      hemiLight: this.hemiLight,
      fillLight: this.frontFillLight,
      rimLight: this.rimLight,
      shadowGenerator: this.shadowGenerator,
      initialMode: this.presentationMode,
      initialPreset: this.performancePreset,
    });
    this.pitchMesh = this.arenaRig.pitchMesh;

    // PBR Match Football & Dynamic Ground Contact Shadow Disc
    this.ballNode = this.buildStarFootball();
    this.ballShadowDisc = this.buildBallShadowDisc();

    // Ground Waypoint Indicator Ring
    this.waypointRing = this.buildWaypointRing();

    // Post-animation hook: executes strictly AFTER scene.animate() and BEFORE GPU render!
    this.beforeRenderObserver = this.scene.onBeforeRenderObservable.add(() => {
      if (this.disposed) return;
      this.callbacks.onPostAnimationFrame?.(this.lastDtSec);
    });

    // Ground click-to-move raycasting
    let pointerDownPos: { x: number; y: number } | null = null;
    this.pointerObserver = this.scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type === PointerEventTypes.POINTERDOWN) {
        pointerDownPos = {
          x: pointerInfo.event.clientX,
          y: pointerInfo.event.clientY,
        };
        // Stop smooth auto-transition if user drags camera manually
        this.cameraGoal.active = false;
      } else if (pointerInfo.type === PointerEventTypes.POINTERUP && pointerDownPos) {
        const moveDist = Math.hypot(
          pointerInfo.event.clientX - pointerDownPos.x,
          pointerInfo.event.clientY - pointerDownPos.y
        );
        pointerDownPos = null;
        if (moveDist > 6 || pointerInfo.event.button !== 0) return;

        const pick = this.scene.pick(
          this.scene.pointerX,
          this.scene.pointerY,
          (mesh) => mesh === this.pitchMesh
        );
        if (pick?.hit && pick.pickedPoint) {
          const clamped = clampToPitchBounds(
            pick.pickedPoint.x,
            pick.pickedPoint.z,
            this.activePitchBounds
          );
          this.callbacks.onPitchGroundClick(clamped.x, clamped.z);
        }
      }
    });

    // Context Loss Listeners
    canvas.addEventListener('webglcontextlost', this.onWebGLContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onWebGLContextRestored, false);

    // ResizeObserver for clean responsive sizing (coalesced via rAF to avoid ResizeObserver loop errors)
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.disposed || this.resizeRafId !== null) return;
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          if (!this.disposed) this.engine.resize();
        });
      });
      this.resizeObserver.observe(canvas);
    }

    // Start dedicated 3D render loop
    this.resumeLiveRenderLoop();
  }

  /**
   * Completely detaches the live requestAnimationFrame render loop during deterministic
   * video export so live playback cannot compete for scene state or advance wall-clock animations.
   */
  public suspendLiveRenderLoop(): void {
    if (this.disposed) return;
    this.liveLoopActive = false;
    this.engine.stopRenderLoop(this.liveRenderLoopTick);
  }

  public resumeLiveRenderLoop(): void {
    if (this.disposed || this.liveLoopActive) return;
    this.liveLoopActive = true;
    this.engine.runRenderLoop(this.liveRenderLoopTick);
  }

  public isLiveRenderLoopActive(): boolean {
    return this.liveLoopActive;
  }

  /**
   * Renders a single deterministic export frame with an explicit simulation dt
   * (without invoking the live rAF `onBeforeFrame` callback).
   */
  public renderExportFrame(dtSec: number): void {
    if (this.disposed) return;
    this.lastDtSec = sanitizeSimulationDeltaSeconds(dtSec);
    this.callbacks.onBeforeAnimationFrame?.();
    this.scene.render();
  }

  public renderDeterministicFrame(dtSec: number): void {
    if (this.disposed) return;
    const safeDtSec = sanitizeSimulationDeltaSeconds(dtSec);
    this.lastDtSec = safeDtSec;
    this.callbacks.onBeforeFrame(safeDtSec);
    this.callbacks.onBeforeAnimationFrame?.();
    this.scene.render();
  }

  public getCameraSnapshot(): SceneCameraSnapshot {
    return {
      preset: this.cameraPreset,
      alpha: this.camera.alpha,
      beta: this.camera.beta,
      radius: this.camera.radius,
      targetX: this.camera.target.x,
      targetY: this.camera.target.y,
      targetZ: this.camera.target.z,
      cameraGoal: { ...this.cameraGoal },
    };
  }

  public restoreCameraSnapshot(snap: SceneCameraSnapshot): void {
    this.cameraPreset = snap.preset;
    this.cameraGoal = { ...snap.cameraGoal };
    this.camera.inertialAlphaOffset = 0;
    this.camera.inertialBetaOffset = 0;
    this.camera.inertialRadiusOffset = 0;
    this.tmpCameraTargetVec.set(snap.targetX, snap.targetY, snap.targetZ);
    this.camera.setTarget(this.tmpCameraTargetVec);
    this.camera.alpha = snap.alpha;
    this.camera.beta = snap.beta;
    this.camera.radius = snap.radius;
  }

  private fitShadowFrustumToPitch(bounds: PitchZoneBounds): void {
    const padX = 5.0;
    const padZ = 6.0;
    const halfW = Math.max(12, bounds.halfWidthM + padX);
    const halfL = Math.max(18, bounds.halfLengthM + padZ);
    this.keyLight.autoCalcShadowZBounds = false;
    this.keyLight.orthoLeft = -halfW;
    this.keyLight.orthoRight = halfW;
    this.keyLight.orthoBottom = -halfL;
    this.keyLight.orthoTop = halfL;
    this.keyLight.shadowMinZ = 4.0;
    this.keyLight.shadowMaxZ = Math.max(70, halfL * 2.6 + 24);
  }

  public applyPerformancePreset(preset: PerformanceQualityPreset): void {
    this.performancePreset = preset;
    const cfg = PERFORMANCE_PRESETS[preset];
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.engine.setHardwareScalingLevel(resolveHardwareScalingLevel(preset, dpr));
    this.keyLight.shadowEnabled = cfg.shadowsEnabled;
    this.arenaRig.setPerformancePreset(preset);
  }

  public getPerformancePreset(): PerformanceQualityPreset {
    return this.performancePreset;
  }

  public setPresentationMode(mode: StadiumPresentationMode): void {
    this.presentationMode = mode;
    this.arenaRig.setPresentationMode(mode);
  }

  public setAspectMode(mode: '16:9' | '9:16', focusPos?: { x: number; z: number }): void {
    this.aspectMode = mode;
    this.camera.fov = computeCameraFovForAspect(mode);
    if (focusPos && (this.cameraPreset === 'tactical_overview' || this.cameraPreset === 'topdown' || this.cameraPreset === 'broadcast')) {
      this.setCameraPreset(this.cameraPreset, focusPos, false);
    }
  }

  public getPresentationMode(): StadiumPresentationMode {
    return this.presentationMode;
  }

  public getArenaStats(): { stadiumMeshes: number; mode: StadiumPresentationMode } {
    return this.arenaRig.getArenaStats();
  }

  public triggerGoalNetRipple(hitX: number, hitY: number, hitZ: number, intensity = 1.0): void {
    this.arenaRig.triggerGoalNetRipple(hitX, hitY, hitZ, intensity);
  }

  public stepGoalNetRipple(dtSec: number): void {
    this.arenaRig.stepGoalNetRipple(dtSec);
  }

  /** Subtle desaturation cue during rewind/reset transition beats. */
  public setRewindEffectWeight(weight: number): void {
    this.rewindWeight = Math.max(0, Math.min(1, weight));
    const ipc = this.scene.imageProcessingConfiguration;
    ipc.colorCurvesEnabled = this.rewindWeight > 0.02;
    if (ipc.colorCurves) {
      ipc.colorCurves.globalSaturation = this.baseSaturation - this.rewindWeight * 55;
    }
  }

  /** Triggers a brief camera micro-shake and 5% FOV punch on GOAL net hit. */
  public triggerImpactShake(durationSec = 0.18): void {
    this.shakeTotalSec = Math.max(0.08, durationSec);
    this.shakeRemainingSec = this.shakeTotalSec;
    this.fovPunchWeight = 1.0;
  }

  /** Locks WebGL backing buffer directly to export dimensions (e.g. 1080×1920) to avoid low-res upscaling. */
  public setSizeForExport(width: number, height: number): void {
    if (this.disposed) return;
    if (!this.savedExportSize) {
      this.savedExportSize = {
        width: this.engine.getRenderWidth(true),
        height: this.engine.getRenderHeight(true),
        scaling: this.engine.getHardwareScalingLevel(),
      };
    }
    this.engine.setHardwareScalingLevel(1);
    this.engine.setSize(width, height, true);
  }

  public restoreSizeAfterExport(): void {
    if (this.disposed || !this.savedExportSize) return;
    const saved = this.savedExportSize;
    this.savedExportSize = null;
    this.engine.setHardwareScalingLevel(saved.scaling);
    this.engine.resize();
  }

  public setFieldDimensions(bounds: PitchZoneBounds, goalDims?: GoalDimensionsSpec): void {
    this.activePitchBounds = { ...bounds };
    this.fitShadowFrustumToPitch(this.activePitchBounds);
    this.arenaRig.setFieldDimensions(resolveArenaFieldDimensions(bounds, goalDims));
  }

  public getActivePitchBounds(): PitchZoneBounds {
    return this.activePitchBounds;
  }

  public getBallMeshCount(): number {
    return this.scene.meshes.filter((m) => m.name === 'maydan_football_mesh' && !m.isDisposed()).length;
  }

  private buildStarFootball(): TransformNode {
    const existingNode = this.scene.getTransformNodeByName('maydan_football_node');
    if (existingNode && !existingNode.isDisposed() && this.getBallMeshCount() > 0) {
      return existingNode;
    }
    const ballNode = new TransformNode('maydan_football_node', this.scene);
    const sphere = MeshBuilder.CreateSphere(
      'maydan_football_mesh',
      { diameter: BALL_RADIUS_M * 2, segments: 32 },
      this.scene
    );
    sphere.parent = ballNode;

    // 1024x512 FIFA Match Ball Albedo: pearlescent polyurethane panels, dark geometric motifs, MAYDAN gold arcs & seam lines
    const tex = new DynamicTexture('football_panel_tex', { width: 1024, height: 512 }, this.scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;

    // Pearlescent white composite base
    const baseGrad = ctx.createLinearGradient(0, 0, 0, 512);
    baseGrad.addColorStop(0, '#F1F5F9');
    baseGrad.addColorStop(0.5, '#F8FAFC');
    baseGrad.addColorStop(1, '#E8EEF5');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle micro-pebble grain across composite panels
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    for (let y = 0; y < 512; y += 6) {
      for (let x = (y % 12 === 0 ? 0 : 3); x < 1024; x += 6) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    // Matching 512x256 Seam Bump Texture (dark recessed panel seams + embossed micro-grain)
    const bumpTex = new DynamicTexture('football_seam_bump', { width: 512, height: 256 }, this.scene, true);
    const bCtx = bumpTex.getContext() as unknown as CanvasRenderingContext2D;
    bCtx.fillStyle = '#D8D8D8';
    bCtx.fillRect(0, 0, 512, 256);
    bCtx.fillStyle = '#C4C4C4';
    for (let y = 0; y < 256; y += 3) {
      for (let x = (y % 6 === 0 ? 0 : 1); x < 512; x += 3) {
        bCtx.fillRect(x, y, 1, 1);
      }
    }

    const drawPolygonPanel = (
      targetCtx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      sides: number,
      rot: number,
      fill: string | null,
      stroke: string,
      lineW: number
    ) => {
      targetCtx.beginPath();
      for (let i = 0; i <= sides; i++) {
        const a = rot + (i / sides) * Math.PI * 2;
        const px = cx + Math.cos(a) * rx;
        const py = cy + Math.sin(a) * ry;
        if (i === 0) targetCtx.moveTo(px, py);
        else targetCtx.lineTo(px, py);
      }
      targetCtx.closePath();
      if (fill) {
        targetCtx.fillStyle = fill;
        targetCtx.fill();
      }
      targetCtx.strokeStyle = stroke;
      targetCtx.lineWidth = lineW;
      targetCtx.stroke();
    };

    // Geometric panel grid wrapped cleanly around equirectangular UV
    const cols = 6;
    const rows = 3;
    const cellW = 1024 / cols;
    const cellH = 512 / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const offsetX = (r % 2) * (cellW * 0.5);
        const cx = c * cellW + offsetX;
        const cy = (r + 0.5) * cellH;
        // Outer white hex/star panel seam
        drawPolygonPanel(ctx, cx, cy, cellW * 0.52, cellH * 0.54, 6, Math.PI / 6, null, '#475569', 3.5);
        drawPolygonPanel(bCtx, cx * 0.5, cy * 0.5, cellW * 0.26, cellH * 0.27, 6, Math.PI / 6, null, '#242424', 3.0);

        // Dark tactical obsidian geometric motif with gold trim edge
        drawPolygonPanel(ctx, cx, cy, cellW * 0.27, cellH * 0.28, 5, -Math.PI / 2, '#131A26', '#D4AF37', 3.2);
        drawPolygonPanel(bCtx, cx * 0.5, cy * 0.5, cellW * 0.135, cellH * 0.14, 5, -Math.PI / 2, null, '#181818', 2.4);

        // Inner triangular gold speed-mark accents
        ctx.strokeStyle = '#C9A233';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx - cellW * 0.14, cy);
        ctx.lineTo(cx, cy - cellH * 0.13);
        ctx.lineTo(cx + cellW * 0.14, cy);
        ctx.stroke();
      }
    }

    // Polar caps + equatorial MAYDAN championship gold-and-slate band
    ctx.fillStyle = '#131A26';
    ctx.fillRect(0, 0, 1024, 34);
    ctx.fillRect(0, 478, 1024, 34);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.lineTo(1024, 34);
    ctx.moveTo(0, 478);
    ctx.lineTo(1024, 478);
    ctx.stroke();

    // Subtle MAYDAN match stamp on equatorial panels
    ctx.fillStyle = '#D4AF37';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    for (let x = 170; x < 1024; x += 341) {
      ctx.fillText('MAYDAN PRO', x, 260);
    }

    tex.update();
    bumpTex.update();

    const mat = new PBRMaterial('mat_football', this.scene);
    mat.albedoTexture = tex;
    mat.bumpTexture = bumpTex;
    mat.bumpTexture.level = 0.72;
    mat.metallic = 0.1;
    mat.roughness = 0.28;
    mat.emissiveColor = new Color3(0.06, 0.065, 0.07);
    mat.clearCoat.isEnabled = true;
    mat.clearCoat.intensity = 0.45;
    mat.clearCoat.roughness = 0.22;
    sphere.material = mat;
    sphere.receiveShadows = true;
    this.shadowGenerator.addShadowCaster(sphere);

    ballNode.position.set(0, BALL_RADIUS_M, -3.28);
    return ballNode;
  }

  private buildBallShadowDisc(): Mesh {
    const disc = MeshBuilder.CreateDisc(
      'maydan_ball_shadow_disc',
      { radius: BALL_RADIUS_M * 1.55, tessellation: 24 },
      this.scene
    );
    disc.rotation.x = Math.PI / 2;
    disc.position.set(0, 0.014, -3.28);
    disc.isPickable = false;

    const shadowTex = new DynamicTexture('ball_shadow_radial_tex', { width: 128, height: 128 }, this.scene, true);
    shadowTex.hasAlpha = true;
    const sCtx = shadowTex.getContext();
    sCtx.clearRect(0, 0, 128, 128);
    const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 128, 128);
    shadowTex.update();

    const mat = new StandardMaterial('mat_ball_shadow_disc', this.scene);
    mat.diffuseColor = Color3.Black();
    mat.opacityTexture = shadowTex;
    mat.disableLighting = true;
    mat.specularColor = Color3.Black();
    mat.alpha = 0.56;
    disc.material = mat;
    return disc;
  }

  private buildWaypointRing(): Mesh {
    const ring = MeshBuilder.CreateTorus(
      'pitch_waypoint_ring',
      { diameter: 0.9, thickness: 0.06, tessellation: 28 },
      this.scene
    );
    const mat = new StandardMaterial('mat_waypoint_ring', this.scene);
    mat.diffuseColor = Color3.FromHexString('#F5C518');
    mat.emissiveColor = Color3.FromHexString('#B58A0E');
    ring.material = mat;
    ring.position.y = 0.03;
    ring.isVisible = false;
    return ring;
  }

  public setWaypointMarker(waypoint: { x: number; z: number } | null): void {
    if (!waypoint) {
      this.waypointRing.isVisible = false;
      return;
    }
    this.waypointRing.position.x = waypoint.x;
    this.waypointRing.position.z = waypoint.z;
    this.waypointRing.isVisible = true;
  }

  private getPresetAngles(preset: CameraPresetId): { alpha: number; beta: number; radius: number } {
    return getCameraPresetAngles(preset, this.aspectMode);
  }

  private resolveTargetForPreset(
    preset: CameraPresetId,
    focusPos: { x: number; z: number }
  ): { x: number; y: number; z: number } {
    return resolveCameraTargetForPreset(preset, this.aspectMode, focusPos);
  }

  public setCameraPreset(
    preset: CameraPresetId,
    focusPos: { x: number; z: number },
    smoothTransition = false
  ): void {
    this.cameraPreset = preset;
    const angles = this.getPresetAngles(preset);
    const target = this.resolveTargetForPreset(preset, focusPos);
    const isLargeArchitecturalJump =
      preset === 'stadium_exterior' ||
      preset === 'stadium_aerial' ||
      Math.abs(angles.radius - this.camera.radius) > 30;

    if (smoothTransition && !isLargeArchitecturalJump) {
      this.cameraGoal = {
        ...angles,
        alpha: resolveShortestCameraAlpha(this.camera.alpha, angles.alpha),
        startAlpha: this.camera.alpha,
        startBeta: this.camera.beta,
        startRadius: this.camera.radius,
        elapsedSec: 0,
        durationSec: 0.62,
        active: true,
      };
      return;
    }

    this.cameraGoal = {
      ...angles,
      startAlpha: angles.alpha,
      startBeta: angles.beta,
      startRadius: angles.radius,
      elapsedSec: 0,
      durationSec: 0.01,
      active: false,
    };
    this.camera.inertialAlphaOffset = 0;
    this.camera.inertialBetaOffset = 0;
    this.camera.inertialRadiusOffset = 0;
    this.tmpCameraTargetVec.set(target.x, target.y, target.z);
    this.camera.setTarget(this.tmpCameraTargetVec);
    this.camera.fov = computeCameraFovForAspect(this.aspectMode);
    this.camera.alpha = angles.alpha;
    this.camera.beta = angles.beta;
    this.camera.radius = angles.radius;
  }

  public updateCameraTracking(focusPos: { x: number; z: number }, dtSec: number): void {
    const safeDt = sanitizeSimulationDeltaSeconds(dtSec);
    this.arenaRig.stepGoalNetRipple(safeDt);

    const safeFocusX = Number.isFinite(focusPos.x) ? focusPos.x : 0;
    const safeFocusZ = Number.isFinite(focusPos.z) ? focusPos.z : 0;
    // Exponential damping ensures identical convergence across 30fps export and 60fps+ live playback
    const lerp = 1 - Math.exp(-5.5 * safeDt);
    const target = this.resolveTargetForPreset(this.cameraPreset, {
      x: safeFocusX,
      z: safeFocusZ,
    });
    this.desiredCameraTarget.set(
      Number.isFinite(target.x) ? target.x : 0,
      Number.isFinite(target.y) ? target.y : 1.0,
      Number.isFinite(target.z) ? target.z : 0
    );
    if (
      !Number.isFinite(this.camera.target.x) ||
      !Number.isFinite(this.camera.target.y) ||
      !Number.isFinite(this.camera.target.z)
    ) {
      this.camera.target.copyFrom(this.desiredCameraTarget);
    } else {
      Vector3.LerpToRef(this.camera.target, this.desiredCameraTarget, lerp, this.camera.target);
    }

    // Impact micro-shake + 5% FOV punch decay on GOAL hit
    if (this.shakeRemainingSec > 0) {
      this.shakeRemainingSec = Math.max(0, this.shakeRemainingSec - safeDt);
      const frac = this.shakeRemainingSec / Math.max(0.01, this.shakeTotalSec);
      const amp = 0.22 * frac;
      this.camera.target.x += Math.sin(frac * 42) * amp;
      this.camera.target.y += Math.cos(frac * 55) * amp * 0.65;
    }
    if (this.fovPunchWeight > 0.001) {
      this.fovPunchWeight = Math.max(0, this.fovPunchWeight - safeDt * 2.8);
      const baseFov = computeCameraFovForAspect(this.aspectMode);
      this.camera.fov = baseFov * (1 - 0.05 * this.fovPunchWeight);
    }

    if (this.cameraGoal.active) {
      // Cubic ease-in-out crane/dolly curve
      this.cameraGoal.elapsedSec += safeDt;
      const t = Math.max(0, Math.min(1, this.cameraGoal.elapsedSec / Math.max(0.05, this.cameraGoal.durationSec)));
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      if (Number.isFinite(this.cameraGoal.alpha) && Number.isFinite(this.cameraGoal.startAlpha)) {
        this.camera.alpha = this.cameraGoal.startAlpha + (this.cameraGoal.alpha - this.cameraGoal.startAlpha) * eased;
      }
      if (Number.isFinite(this.cameraGoal.beta) && Number.isFinite(this.cameraGoal.startBeta)) {
        this.camera.beta = this.cameraGoal.startBeta + (this.cameraGoal.beta - this.cameraGoal.startBeta) * eased;
      }
      if (Number.isFinite(this.cameraGoal.radius) && Number.isFinite(this.cameraGoal.startRadius)) {
        this.camera.radius = this.cameraGoal.startRadius + (this.cameraGoal.radius - this.cameraGoal.startRadius) * eased;
      }
      if (t >= 1) {
        this.cameraGoal.active = false;
      }
    }
  }

  public getBackendDescription(): { backend: string; webglSupported: boolean } {
    const webglVersion = this.engine.webGLVersion;
    return {
      backend: webglVersion >= 2 ? 'Babylon.js WebGL2' : 'Babylon.js WebGL1',
      webglSupported: true,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.liveLoopActive = false;
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.beforeRenderObserver) {
      this.scene.onBeforeRenderObservable.remove(this.beforeRenderObserver);
      this.beforeRenderObserver = null;
    }
    if (this.pointerObserver) {
      this.scene.onPointerObservable.remove(this.pointerObserver);
      this.pointerObserver = null;
    }
    this.canvas.removeEventListener('webglcontextlost', this.onWebGLContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.onWebGLContextRestored, false);
    this.camera.detachControl();
    this.engine.stopRenderLoop(this.liveRenderLoopTick);
    this.engine.stopRenderLoop();

    for (const childMesh of this.ballNode.getChildMeshes()) {
      this.shadowGenerator.removeShadowCaster(childMesh);
      const mat = childMesh.material;
      if (mat instanceof PBRMaterial) {
        mat.albedoTexture?.dispose();
        mat.bumpTexture?.dispose();
        mat.dispose(false, true);
      } else {
        mat?.dispose(false, true);
      }
      childMesh.dispose();
    }
    if (!this.ballNode.isDisposed()) {
      this.ballNode.dispose();
    }
    const discMat = this.ballShadowDisc.material;
    if (discMat instanceof StandardMaterial) {
      discMat.opacityTexture?.dispose();
      discMat.dispose(false, true);
    }
    if (!this.ballShadowDisc.isDisposed()) {
      this.ballShadowDisc.dispose();
    }
    this.waypointRing.material?.dispose(false, true);
    if (!this.waypointRing.isDisposed()) {
      this.waypointRing.dispose();
    }
    this.scene.environmentTexture = null;
    this.shadowGenerator.dispose();
    this.arenaRig.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
