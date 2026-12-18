import { AnimationController } from './animationController';
import { BallInteractionEngine } from './ballInteractionEngine';
import { BallActorProxy, selectPreferredStrikeFoot } from './ballPhysicsMath';
import { CharacterActor } from './characterActor';
import { loadGlbCharacterFromFile } from './characterAssetLoader';
import { EngineDiagnosticsCollector } from './diagnostics';
import { assertHumanPlayerModeActive } from './modeArchitecture';
import { buildCustomMatchFormatScenario, MATCH_FORMAT_PRESETS } from './matchFormats';
import { MovementController } from './movementController';
import { buildPerformanceSnapshot, fillFootIkActorPriorityOrder, PERFORMANCE_PRESETS } from './performanceProfiles';
import { exportHumanMotion3DVideo, Human3DExportResult } from './productionExporter';
import {
  createScenarioCoopRuntimeState,
  reconstructScenarioAtTime,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from './scenarioTimeline';
import { SceneManager } from './sceneManager';
import { sanitizeSimulationDeltaSeconds } from './simulationTime';
import { getTacticalScenarioById } from './tacticalScenarioCatalog';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from './tacticalScenarioEngine';
import {
  compileSceneGraphToScenario,
  TacticalSceneGraph,
} from './director/sceneGraph';
import {
  AnimationControllerState,
  CameraPresetId,
  EngineDiagnosticsSnapshot,
  FootballDrillId,
  FootIKDiagnostics,
  LocomotionInputState,
  MatchFormatId,
  MAYDAN_3D_PITCH_BOUNDS,
  MaydanProductionMode,
  PerformanceQualityPreset,
  ProductionViewportAspect,
  StadiumPresentationMode,
  TacticalScenarioDefinition,
} from './types';

export interface HumanMotionEngineStateSnapshot {
  diagnostics: EngineDiagnosticsSnapshot;
  animation: AnimationControllerState;
  cameraPreset: CameraPresetId;
  presentationMode: StadiumPresentationMode;
  activeMode: MaydanProductionMode;
  aspectMode: ProductionViewportAspect;
  timeScale: number;
  paused: boolean;
  footIkEnabled: boolean;
  focusActorId: string | 'ball' | 'centroid';
  performancePreset: PerformanceQualityPreset;
  activeSceneGraph: TacticalSceneGraph | null;
  matchFormat: MatchFormatId;
  homeFormation: string;
  awayFormation: string;
  pitchDimensionsLabel: string;
}

export class HumanMotionEngine {
  private readonly activeMode: MaydanProductionMode = 'human-player';
  private readonly fallbackAnimationController = new AnimationController();
  private readonly movementController = new MovementController(this.fallbackAnimationController, {
    onActionRequested: (action, source) => {
      if (this.isExportingVideo && source !== 'drill') return;
      if (this.scenarioEngine.getScenario().id !== 'single-player-lab') {
        return;
      }
      this.triggerAction(action, this.isExportingVideo || this.isReconstructingTimeline);
    },
    onManualClipClearRequested: () => {
      this.getPrimaryActor()?.animationController.clearManualClipOverride();
    },
  });
  private readonly ballEngine = new BallInteractionEngine();
  private readonly scenarioEngine = new TacticalScenarioEngine('single-player-lab');
  private readonly diagnostics = new EngineDiagnosticsCollector();

  private sceneManager: SceneManager | null = null;
  private actors: CharacterActor[] = [];
  private cameraPreset: CameraPresetId = 'player_track';
  private presentationMode: StadiumPresentationMode = 'cinematic';
  private aspectMode: ProductionViewportAspect = '9:16';
  private focusActorId: string | 'ball' | 'centroid' = 'player_1';
  private performancePreset: PerformanceQualityPreset = 'high';
  private footIkEnabled = true;
  private timeScale = 1.0;
  private paused = false;
  private isExportingVideo = false;
  private exportAbortController: AbortController | null = null;
  private isReconstructingTimeline = false;
  private scenarioStepAccumulator = 0;
  private listeners = new Set<(state: HumanMotionEngineStateSnapshot) => void>();
  private lastNotifyAt = 0;
  private loadGeneration = 0;
  private disposed = false;
  private activeSceneGraph: TacticalSceneGraph | null = null;
  private aspectResizeTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly coopState = createScenarioCoopRuntimeState();

  // Scratch collections reused per frame to minimize GC pressure.
  private readonly normTimeMap = new Map<string, number>();
  private readonly ballProxyCache = new Map<string, BallActorProxy>();
  private readonly footIkActorOrder: CharacterActor[] = [];
  private readonly footIkActorSet = new Set<CharacterActor>();
  private readonly footIkBallPosition = { x: 0, y: 0, z: 0 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    assertHumanPlayerModeActive(this.activeMode);

    try {
      this.sceneManager = new SceneManager(canvas, {
        onPitchGroundClick: (x, z) => {
          if (this.isExportingVideo) return;
          if (this.scenarioEngine.getScenario().id !== 'single-player-lab') {
            return;
          }
          this.movementController.setWaypoint(x, z);
          this.sceneManager?.setWaypointMarker({ x, z });
          this.diagnostics.log('info', 'Movement', `Waypoint set (${x.toFixed(1)}m, ${z.toFixed(1)}m)`);
          this.emitState(true);
        },
        onContextLostChange: (lost) => {
          this.diagnostics.setContextLost(lost);
          this.emitState(true);
        },
        onBeforeFrame: (dtSec) => {
          if (!this.isExportingVideo) {
            this.tickFrame(dtSec);
          }
        },
        onBeforeAnimationFrame: () => {
          for (const actor of this.actors) actor.restoreFootballMotionPose();
        },
        onPostAnimationFrame: (dtSec) => this.tickPostAnimationIK(dtSec),
      });

      const backend = this.sceneManager.getBackendDescription();
      this.diagnostics.setBackendInfo(backend.backend, backend.webglSupported);
      this.diagnostics.log('info', 'SceneManager', `Initialized ${backend.backend}`);

      void this.loadScenario('single-player-lab');

      if (typeof window !== 'undefined') {
        this.movementController.attachKeyboard(window);
      }
      this.emitState(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to initialize Babylon.js WebGL engine.';
      this.diagnostics.setBackendInfo('WebGL Unavailable', false);
      this.diagnostics.log('error', 'Engine', msg);
      this.emitState(true);
    }
  }

  private getPrimaryActor(): CharacterActor | null {
    return this.actors[0] ?? null;
  }

  private getActiveAnimationController(): AnimationController {
    return this.getPrimaryActor()?.animationController ?? this.fallbackAnimationController;
  }

  private collectBallProxies(): BallActorProxy[] {
    const buf = this.coopState.scratchProxies;
    buf.length = 0;
    for (const actor of this.actors) {
      let proxy = this.ballProxyCache.get(actor.id);
      if (!proxy) {
        proxy = actor.getBallProxy();
        this.ballProxyCache.set(actor.id, proxy);
      } else {
        actor.getBallProxy(proxy);
      }
      buf.push(proxy);
    }
    return buf;
  }

  private handleActorContactEvent(actorId: string): void {
    const fired = this.ballEngine.notifyAnimationContactEvent(actorId, this.collectBallProxies());
    if (fired && !this.isReconstructingTimeline) {
      const ball = this.ballEngine.getState();
      this.diagnostics.log('info', 'BallContact', `${actorId}: ${ball.lastEventLabel}`);
    }
  }

  private computeCameraFocusPoint(): { x: number; z: number } {
    if (this.focusActorId === 'ball') {
      const b = this.ballEngine.getState();
      return { x: b.x, z: b.z };
    }
    if (this.focusActorId === 'centroid' && this.actors.length > 0) {
      let sx = 0;
      let sz = 0;
      for (const a of this.actors) {
        sx += a.getAgentState().x;
        sz += a.getAgentState().z;
      }
      return { x: sx / this.actors.length, z: sz / this.actors.length };
    }
    const targetActor =
      this.actors.find((a) => a.id === this.focusActorId) ?? this.getPrimaryActor();
    if (targetActor) {
      const st = targetActor.getAgentState();
      return { x: st.x, z: st.z };
    }
    const loc = this.movementController.getSnapshot();
    return { x: loc.x, z: loc.z };
  }

  private tickFrame(rawDtSec: number): void {
    if (this.disposed || !this.sceneManager) return;

    // Restore pre-IK animation poses BEFORE Babylon evaluates the next animated frame
    // so un-animated bones never accumulate IK/spine offsets; keep frozen pose intact while paused.
    if (!this.paused) {
      for (const actor of this.actors) {
        actor.restorePreIKPose();
      }
    }

    const safeRawDtSec = sanitizeSimulationDeltaSeconds(rawDtSec);
    const simDtSec = this.paused ? 0 : safeRawDtSec * this.timeScale;
    const activeScenario = this.scenarioEngine.getScenario();
    const isSinglePlayerLab = activeScenario.id === 'single-player-lab';
    const activeBounds = activeScenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;

    if (isSinglePlayerLab) {
      // Single-player interactive lab (WASD / pitch click / 9-stage validation drill)
      const loc = this.movementController.step(simDtSec, null, null);
      const primary = this.getPrimaryActor();
      if (primary) {
        primary.syncExternalLocomotion({
          x: loc.x,
          z: loc.z,
          vx: loc.vx,
          vz: loc.vz,
          speedMps: loc.speedMps,
          headingDeg: loc.headingDeg,
          turnRateDegPerSec: loc.turnRateDegPerSec,
          locomotionState: loc.locomotionState,
        });
        primary.animationController.setTargetLocomotionState(loc.locomotionState);
        primary.updateAnimationOnly(simDtSec, this.paused);
      }
      this.sceneManager.setWaypointMarker(this.movementController.getWaypoint());
      // Step authoritative shared Ball Interaction Engine synchronized with active clip contact markers
      this.normTimeMap.clear();
      for (const actor of this.actors) {
        this.normTimeMap.set(actor.id, actor.animationController.getActiveNormalizedTime());
      }
      const ballAfterStep = this.ballEngine.step(
        simDtSec,
        this.collectBallProxies(),
        this.normTimeMap,
        this.sceneManager.ballNode,
        this.paused,
        (receiverId) => {
          const receiver = this.actors.find((a) => a.id === receiverId);
          receiver?.triggerProceduralReceiveCue(0.36);
        },
        activeBounds,
        this.sceneManager.ballShadowDisc
      );
      if (primary && !this.paused && simDtSec > 0) {
        primary.updateAwareness([], ballAfterStep, simDtSec);
      }
    } else {
      // Multi-player reusable tactical scenario execution on deterministic 60Hz simulation grid
      this.sceneManager.setWaypointMarker(null);
      if (!this.paused && simDtSec > 0) {
        this.scenarioStepAccumulator = Math.min(
          0.25,
          this.scenarioStepAccumulator + simDtSec
        );
        const timelineCtx = {
          scenarioEngine: this.scenarioEngine,
          actors: this.actors,
          ballEngine: this.ballEngine,
          ballNode: this.sceneManager.ballNode,
          ballShadowDisc: this.sceneManager.ballShadowDisc,
          bounds: activeBounds,
          coopState: this.coopState,
          normTimeMap: this.normTimeMap,
          onCameraCue: (cue: { preset: CameraPresetId; focusActorId?: string }) => {
            this.focusActorId = cue.focusActorId ?? 'centroid';
            this.cameraPreset = cue.preset;
            this.sceneManager?.setCameraPreset(
              this.cameraPreset,
              this.computeCameraFocusPoint(),
              true
            );
          },
        };

        while (this.scenarioStepAccumulator >= FIXED_SCENARIO_STEP_DT_SEC - 1e-9) {
          stepScenarioSubstep(timelineCtx, FIXED_SCENARIO_STEP_DT_SEC, {
            allowLoop: true,
            deterministicReplay: false,
          });
          this.scenarioStepAccumulator = Math.max(
            0,
            this.scenarioStepAccumulator - FIXED_SCENARIO_STEP_DT_SEC
          );
        }
      }
    }

    // Smooth camera tracking
    this.sceneManager.updateCameraTracking(this.computeCameraFocusPoint(), safeRawDtSec);

    const now = performance.now();
    if (now - this.lastNotifyAt >= 120) {
      this.lastNotifyAt = now;
      this.refreshDiagnosticsSnapshot();
      this.emitState(false);
    }
  }

  private refreshDiagnosticsSnapshot(): void {
    if (!this.sceneManager) return;
    const ballState = this.ballEngine.getState();
    const primaryActor = this.getPrimaryActor();
    const locSnap = this.movementController.getSnapshot();
    const primaryAgent = primaryActor?.getAgentState();
    const syncedLocomotion = primaryAgent
      ? {
          ...locSnap,
          x: primaryAgent.x,
          z: primaryAgent.z,
          vx: primaryAgent.vx,
          vz: primaryAgent.vz,
          speedMps: primaryAgent.speedMps,
          headingDeg: primaryAgent.headingDeg,
          turnRateDegPerSec: primaryAgent.turnRateDegPerSec,
          locomotionState: primaryAgent.locomotionState,
          hasBallControl: ballState.ownerActorId === primaryActor?.id,
          ballX: ballState.x,
          ballY: ballState.y,
          ballZ: ballState.z,
          ballVx: ballState.vx,
          ballVy: ballState.vy,
          ballVz: ballState.vz,
        }
      : locSnap;

    const footIkDiag: FootIKDiagnostics = primaryActor
      ? primaryActor.footIkSolver.getDiagnostics()
      : this.diagnostics.getSnapshot().footIK;

    const perfCfg = PERFORMANCE_PRESETS[this.performancePreset];
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const ikActiveCount = this.footIkEnabled
      ? Math.min(this.actors.length, perfCfg.maxIkActors)
      : 0;

    this.diagnostics.updateFrameMetrics({
      fps: this.sceneManager.engine.getFps(),
      frameTimeMs: this.sceneManager.engine.getDeltaTime(),
      activeMeshes: this.sceneManager.scene.getActiveMeshes().length,
      totalVertices: this.sceneManager.scene.getTotalVertices(),
      animationState: this.getActiveAnimationController().getState(),
      locomotion: syncedLocomotion,
      footIK: footIkDiag,
      ball: ballState,
      actors: this.actors.map((a) => a.getSummary(ballState.ownerActorId)),
      scenario: this.scenarioEngine.getPlaybackState(),
      performance: buildPerformanceSnapshot(this.performancePreset, dpr, ikActiveCount),
    });
  }

  /**
   * Applies the active IK actor budget consistently across all actors and refreshes diagnostics immediately.
   */
  private syncFootIkBudgetAndDiagnostics(reSolveIfPaused: boolean): void {
    const perfCfg = PERFORMANCE_PRESETS[this.performancePreset];
    const maxIk = this.footIkEnabled ? perfCfg.maxIkActors : 0;
    const ballState = this.ballEngine.getState();
    const ballOwner = ballState.ownerActorId;
    const ballPos = this.footIkBallPosition;
    ballPos.x = ballState.x;
    ballPos.y = ballState.y;
    ballPos.z = ballState.z;

    fillFootIkActorPriorityOrder(
      this.actors,
      maxIk,
      ballOwner,
      this.focusActorId,
      this.footIkActorOrder
    );
    this.footIkActorSet.clear();
    for (const actor of this.footIkActorOrder) this.footIkActorSet.add(actor);
    for (const actor of this.actors) {
      const shouldEnable = this.footIkActorSet.has(actor);
      if (actor.footIkSolver.isEnabled() !== shouldEnable) actor.setFootIkEnabled(shouldEnable);
      if (shouldEnable && reSolveIfPaused && this.paused) {
        actor.solveFootIKPostAnimation(0, ballPos);
      }
    }

    const primaryActor = this.getPrimaryActor();
    const footIK: FootIKDiagnostics = primaryActor
      ? primaryActor.footIkSolver.getDiagnostics()
      : {
          ...this.diagnostics.getSnapshot().footIK,
          enabled: this.footIkEnabled,
          solverStatus: this.footIkEnabled ? 'no-leg-chains' : 'disabled',
          leftFootContact: false,
          rightFootContact: false,
          leftFootLocked: false,
          rightFootLocked: false,
          pelvisOffsetM: 0,
        };

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.diagnostics.setFootIKState({
      footIK,
      actors: this.actors.map((a) => a.getSummary(ballOwner)),
      performance: buildPerformanceSnapshot(this.performancePreset, dpr, this.footIkActorOrder.length),
    });
  }

  /**
   * Executes strictly AFTER Babylon skeletal animation evaluation (`scene.onBeforeRenderObservable`),
   * applying runtime two-bone Foot IK & biomechanical balance per actor within the active performance budget.
   * Skips per-frame solving while paused (unless rendering a deterministic export frame) so
   * frozen poses never drift or accumulate rotations.
   */
  private tickPostAnimationIK(dtSec: number): void {
    if (this.disposed || this.actors.length === 0) return;
    const ballState = this.ballEngine.getState();
    if (this.paused && !this.isExportingVideo) {
      for (const actor of this.actors) actor.applyFootballMotionPose(ballState);
      return;
    }
    const maxIk = this.footIkEnabled ? PERFORMANCE_PRESETS[this.performancePreset].maxIkActors : 0;
    const ballOwner = ballState.ownerActorId;
    const ballPos = this.footIkBallPosition;
    ballPos.x = ballState.x;
    ballPos.y = ballState.y;
    ballPos.z = ballState.z;
    const ikStepDt = this.isExportingVideo ? dtSec : dtSec * this.timeScale;

    // Select by importance first, not by the order players happened to be spawned.
    fillFootIkActorPriorityOrder(
      this.actors,
      maxIk,
      ballOwner,
      this.focusActorId,
      this.footIkActorOrder
    );
    this.footIkActorSet.clear();
    for (const actor of this.footIkActorOrder) this.footIkActorSet.add(actor);
    for (const actor of this.actors) {
      actor.applyFootballMotionPose(ballState);
      const shouldEnable = this.footIkActorSet.has(actor);
      if (actor.footIkSolver.isEnabled() !== shouldEnable) actor.setFootIkEnabled(shouldEnable);
      if (shouldEnable) {
        actor.solveFootIKPostAnimation(ikStepDt, ballPos);
      }
    }
  }

  private disposeAllActors(): void {
    for (const actor of this.actors) {
      actor.dispose();
      this.ballProxyCache.delete(actor.id);
    }
    this.actors = [];
    this.footIkActorOrder.length = 0;
    this.footIkActorSet.clear();
  }

  private resetActorsToCurrentScenario(): void {
    this.scenarioStepAccumulator = 0;
    resetScenarioActorsAndBall(
      this.scenarioEngine,
      this.actors,
      this.ballEngine,
      this.sceneManager?.ballNode ?? null,
      this.sceneManager?.ballShadowDisc ?? null,
      this.coopState
    );
  }

  public async loadScenario(scenarioId: string): Promise<void> {
    if (!this.sceneManager || this.disposed || this.isExportingVideo) return;
    this.activeSceneGraph = null;
    const scenario = this.scenarioEngine.loadScenario(scenarioId);
    await this.hydrateLoadedScenario(scenario);
  }

  public async loadMatchFormatScenario(
    format: Exclude<MatchFormatId, 'custom'>,
    homeFormation?: string,
    awayFormation?: string
  ): Promise<void> {
    if (!this.sceneManager || this.disposed || this.isExportingVideo) return;
    const preset = MATCH_FORMAT_PRESETS[format];
    const resolvedHome =
      homeFormation && preset.formations[homeFormation]
        ? homeFormation
        : preset.defaultHomeFormation;
    const resolvedAway =
      awayFormation && preset.formations[awayFormation]
        ? awayFormation
        : preset.defaultAwayFormation;

    if (
      resolvedHome === preset.defaultHomeFormation &&
      resolvedAway === preset.defaultAwayFormation
    ) {
      await this.loadScenario(`match-${format}-integrated`);
      return;
    }

    this.activeSceneGraph = null;
    const def = buildCustomMatchFormatScenario({
      format,
      homeFormation: resolvedHome,
      awayFormation: resolvedAway,
    });
    const scenario = this.scenarioEngine.loadScenarioDefinition(def);
    await this.hydrateLoadedScenario(scenario);
  }

  /**
   * Loads an autonomously directed or edited `TacticalSceneGraph` directly onto the existing
   * 60Hz deterministic `TacticalScenarioEngine`, skinned rigs, Foot IK, and export pipeline.
   */
  public async loadSceneGraph(graph: TacticalSceneGraph): Promise<void> {
    if (!this.sceneManager || this.disposed || this.isExportingVideo) return;
    this.activeSceneGraph = graph;
    this.aspectMode = graph.aspect;
    const compiled = compileSceneGraphToScenario(graph);
    const scenario = this.scenarioEngine.loadScenarioDefinition(compiled);
    await this.hydrateLoadedScenario(scenario);
  }

  public getActiveSceneGraph(): TacticalSceneGraph | null {
    return this.activeSceneGraph;
  }

  private async hydrateLoadedScenario(scenario: TacticalScenarioDefinition): Promise<void> {
    if (!this.sceneManager || this.disposed || this.isExportingVideo) return;
    const gen = ++this.loadGeneration;
    const isMulti = scenario.players.length > 1;

    this.diagnostics.log(
      'info',
      'Scenario',
      `Loading "${scenario.titleEn}" (${scenario.players.length} human actor${scenario.players.length > 1 ? 's' : ''})...`
    );
    this.emitState(true);

    this.disposeAllActors();

    const spawned: CharacterActor[] = [];
    for (const spec of scenario.players) {
      const actor = new CharacterActor(spec, this.sceneManager.scene, {
        onAnimationContact: (actorId) => this.handleActorContactEvent(actorId),
        onRigLoadFallback: (actorId, error) => {
          this.diagnostics.log(
            'warn',
            'CharacterLoader',
            `${actorId}: primary skinned athlete could not load; using procedural fallback. ${error.message}`
          );
        },
      });
      actor.footIkSolver.setEnabled(this.footIkEnabled);
      spawned.push(actor);
    }

    // Load skinned humanoid + Quaternius UAL + CMU Optical Mocap rigs in parallel via cached AssetContainer
    await Promise.all(
      spawned.map((actor) =>
        actor.loadDefaultSkinnedRig(this.sceneManager?.shadowGenerator ?? null, isMulti)
      )
    );

    if (this.disposed || gen !== this.loadGeneration || !this.sceneManager) {
      for (const a of spawned) a.dispose();
      return;
    }

    this.actors = spawned;
    for (const actor of this.actors) {
      actor.animationController.setPlaybackSpeed(this.timeScale);
      actor.animationController.setPaused(this.paused);
    }

    const primaryRig = this.actors[0]?.getRig();
    if (primaryRig) {
      const metadata = primaryRig.metadata;
      this.diagnostics.setAssetMetadata(metadata);
      if (metadata.sourceType === 'skinned-humanoid') {
        const retargeted = metadata.retargeting?.retargetedClipCount ?? 0;
        this.diagnostics.log(
          'info',
          'CharacterLoader',
          `Loaded ${this.actors.length} primary skinned athlete(s) · ${metadata.boneCount} bones · ${retargeted} retargeted UAL/CMU clips`
        );
      } else if (metadata.sourceType === 'procedural-rig') {
        this.diagnostics.log(
          'warn',
          'CharacterLoader',
          `Primary athlete asset unavailable; current scene is using procedural rig "${metadata.name}" instead of the skinned production athlete.`
        );
      } else {
        this.diagnostics.log(
          'info',
          'CharacterLoader',
          `Loaded imported character "${metadata.name}" · ${metadata.boneCount} bones · ${metadata.animationClipNames.length} clips`
        );
      }
    }

    const bounds = scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;
    this.sceneManager.setFieldDimensions(bounds, scenario.goalDimensions);

    this.scenarioStepAccumulator = 0;
    this.coopState.commandLockUntilByActor.clear();
    this.coopState.lastPasserId = null;
    this.coopState.lastPassTimeSec = -99;
    this.ballEngine.reset(
      scenario.ballStart.x,
      scenario.ballStart.z,
      scenario.ballStart.ownerActorId ?? null,
      this.sceneManager.ballNode,
      this.sceneManager.ballShadowDisc
    );

    if (!isMulti) {
      this.movementController.reset();
      this.focusActorId = 'player_1';
      this.cameraPreset = 'player_track';
    } else {
      this.focusActorId = scenario.cameraCues[0]?.focusActorId ?? 'centroid';
      this.cameraPreset = scenario.cameraCues[0]?.preset ?? 'broadcast';
    }
    this.sceneManager.setCameraPreset(this.cameraPreset, this.computeCameraFocusPoint(), false);
    this.syncFootIkBudgetAndDiagnostics(false);
    this.refreshDiagnosticsSnapshot();
    this.emitState(true);
  }

  public async loadDefaultSkinnedRig(): Promise<void> {
    await this.loadScenario(this.scenarioEngine.getScenario().id);
  }

  public loadProceduralRig(): void {
    if (!this.sceneManager || this.disposed) return;
    this.loadGeneration += 1;
    const isMulti = this.actors.length > 1;
    if (this.actors.length === 0) {
      const spec = getTacticalScenarioById('single-player-lab').players[0]!;
      const actor = new CharacterActor(spec, this.sceneManager.scene, {
        onAnimationContact: (actorId) => this.handleActorContactEvent(actorId),
      });
      this.actors = [actor];
    }
    for (const actor of this.actors) {
      actor.loadProceduralFallback(this.sceneManager.shadowGenerator, isMulti);
      actor.animationController.setPlaybackSpeed(this.timeScale);
      actor.animationController.setPaused(this.paused);
      actor.syncVisualStateFromSimulation();
    }
    this.syncFootIkBudgetAndDiagnostics(true);
    const primaryRig = this.actors[0]?.getRig();
    if (primaryRig) {
      this.diagnostics.setAssetMetadata(primaryRig.metadata);
      this.diagnostics.log(
        'info',
        'CharacterLoader',
        `Switched to fallback ${primaryRig.metadata.name} (${primaryRig.metadata.boneCount} bones)`
      );
    }
    this.refreshDiagnosticsSnapshot();
    this.emitState(true);
  }

  public async importCharacterFile(file: File): Promise<{ ok: boolean; error?: string }> {
    assertHumanPlayerModeActive(this.activeMode);
    if (!this.sceneManager || this.disposed) {
      return { ok: false, error: 'Babylon 3D scene is not initialized.' };
    }
    const gen = ++this.loadGeneration;
    try {
      this.diagnostics.log('info', 'GLBLoader', `Importing "${file.name}" (${(file.size / 1024).toFixed(1)} KB)...`);
      const nextRig = await loadGlbCharacterFromFile(
        this.sceneManager.scene,
        file,
        this.sceneManager.shadowGenerator
      );
      if (this.disposed || gen !== this.loadGeneration || !this.sceneManager) {
        nextRig.dispose();
        return { ok: false, error: 'Superseded by newer character load.' };
      }
      const primary = this.getPrimaryActor();
      if (primary) {
        primary.attachRig(nextRig, this.actors.length > 1);
        primary.animationController.setPlaybackSpeed(this.timeScale);
        primary.animationController.setPaused(this.paused);
        primary.syncVisualStateFromSimulation();
      }
      this.syncFootIkBudgetAndDiagnostics(true);
      this.diagnostics.setAssetMetadata(nextRig.metadata);
      this.diagnostics.log(
        nextRig.metadata.warnings.length > 0 ? 'warn' : 'info',
        'GLBLoader',
        `Loaded "${nextRig.metadata.name}" (${nextRig.metadata.meshCount} meshes, ${nextRig.metadata.boneCount} bones, skinned=${nextRig.metadata.skinning?.isSkinned ?? false}, ${nextRig.metadata.animationClipNames.length} clips)`
      );
      this.refreshDiagnosticsSnapshot();
      this.emitState(true);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse GLB/glTF file.';
      this.diagnostics.log('error', 'GLBLoader', msg);
      this.emitState(true);
      return { ok: false, error: msg };
    }
  }

  public replayScenario(): void {
    if (this.isExportingVideo) return;
    if (this.scenarioEngine.getScenario().id === 'single-player-lab') {
      this.scenarioEngine.resetTimeline();
      this.resetActorsToCurrentScenario();
      this.movementController.reset();
      this.refreshDiagnosticsSnapshot();
      this.diagnostics.log('info', 'Timeline', `Replayed "${this.scenarioEngine.getScenario().titleEn}"`);
      this.emitState(true);
      return;
    }
    this.seekScenarioTo(0);
    this.diagnostics.log('info', 'Timeline', `Replayed "${this.scenarioEngine.getScenario().titleEn}"`);
    this.emitState(true);
  }

  public seekScenarioTo(timeSec: number): void {
    if (this.isExportingVideo) return;
    const scenario = this.scenarioEngine.getScenario();
    if (scenario.id === 'single-player-lab') return;

    this.scenarioStepAccumulator = 0;
    this.isReconstructingTimeline = true;
    try {
      const result = reconstructScenarioAtTime(
        {
          scenarioEngine: this.scenarioEngine,
          actors: this.actors,
          ballEngine: this.ballEngine,
          ballNode: this.sceneManager?.ballNode ?? null,
          ballShadowDisc: this.sceneManager?.ballShadowDisc ?? null,
          bounds: scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS,
          coopState: this.coopState,
          normTimeMap: this.normTimeMap,
          onCameraCue: (cue) => {
            this.focusActorId = cue.focusActorId ?? 'centroid';
            this.cameraPreset = cue.preset;
          },
        },
        timeSec,
        FIXED_SCENARIO_STEP_DT_SEC
      );

      if (result.activeCameraCue) {
        this.focusActorId = result.activeCameraCue.focusActorId ?? 'centroid';
        this.cameraPreset = result.activeCameraCue.preset;
      } else {
        this.focusActorId = scenario.cameraCues[0]?.focusActorId ?? 'centroid';
        this.cameraPreset = scenario.cameraCues[0]?.preset ?? 'broadcast';
      }

      if (this.sceneManager) {
        this.sceneManager.setCameraPreset(
          this.cameraPreset,
          this.computeCameraFocusPoint(),
          false
        );
      }

      this.syncFootIkBudgetAndDiagnostics(true);
      this.refreshDiagnosticsSnapshot();
    } finally {
      this.isReconstructingTimeline = false;
    }
    this.emitState(true);
  }

  public setFootIkEnabled(enabled: boolean): void {
    this.footIkEnabled = enabled;
    this.syncFootIkBudgetAndDiagnostics(true);
    this.diagnostics.log('info', 'FootIK', enabled ? 'Enabled Runtime 2-Bone Foot IK' : 'Disabled Runtime 2-Bone Foot IK');
    this.emitState(true);
  }

  public setPerformancePreset(preset: PerformanceQualityPreset): void {
    this.performancePreset = preset;
    this.sceneManager?.applyPerformancePreset(preset);
    this.syncFootIkBudgetAndDiagnostics(true);
    this.diagnostics.log('info', 'Performance', `Applied "${preset}" profile (${PERFORMANCE_PRESETS[preset].labelEn})`);
    this.emitState(true);
  }

  public setAspectMode(aspect: ProductionViewportAspect): void {
    this.aspectMode = aspect;
    this.emitState(true);
    if (this.aspectResizeTimer !== null) {
      clearTimeout(this.aspectResizeTimer);
    }
    this.aspectResizeTimer = setTimeout(() => {
      this.aspectResizeTimer = null;
      if (!this.disposed) this.sceneManager?.engine.resize();
    }, 30);
  }

  public setFocusActor(focusId: string | 'ball' | 'centroid'): void {
    this.focusActorId = focusId;
    this.sceneManager?.setCameraPreset(this.cameraPreset, this.computeCameraFocusPoint(), true);
    this.emitState(true);
  }

  public setTimeScale(scale: number): void {
    if (this.isExportingVideo) return;
    const safeScale = Number.isFinite(scale) ? scale : 1.0;
    this.timeScale = Math.max(0.25, Math.min(2.0, safeScale));
    for (const actor of this.actors) {
      actor.animationController.setPlaybackSpeed(this.timeScale);
    }
    this.diagnostics.log('info', 'Timeline', `Playback speed set to ${this.timeScale.toFixed(2)}x`);
    this.emitState(true);
  }

  public playClip(clipName: string): void {
    const primary = this.getPrimaryActor();
    if (this.paused) {
      primary?.footIkSolver.invalidatePreIKPose();
    }
    this.getActiveAnimationController().playClipByName(clipName, true);
    if (this.paused) {
      this.syncFootIkBudgetAndDiagnostics(true);
      this.refreshDiagnosticsSnapshot();
    }
    this.diagnostics.log('info', 'Animation', `Playing clip "${clipName}"`);
    this.emitState(true);
  }

  public setAutoLocomotionMode(): void {
    this.getActiveAnimationController().clearManualClipOverride();
    if (this.paused) {
      const primary = this.getPrimaryActor();
      primary?.footIkSolver.invalidatePreIKPose();
      primary?.animationController.syncAnimationGroupsToState(true);
      this.syncFootIkBudgetAndDiagnostics(true);
      this.refreshDiagnosticsSnapshot();
    }
    this.diagnostics.log('info', 'Animation', 'Switched to locomotion-driven animation blending');
    this.emitState(true);
  }

  public setPlaybackSpeed(speed: number): void {
    this.setTimeScale(speed);
  }

  public setBlendDurationSec(duration: number): void {
    for (const actor of this.actors) {
      actor.animationController.setBlendDurationSec(duration);
    }
    this.emitState(true);
  }

  public setPaused(paused: boolean): void {
    if (this.isExportingVideo) return;
    this.paused = paused;
    this.movementController.setPaused(paused);
    for (const actor of this.actors) {
      actor.animationController.setPaused(paused);
    }
    this.diagnostics.log('info', 'Timeline', paused ? 'Paused 3D simulation' : 'Resumed 3D simulation');
    this.emitState(true);
  }

  public setDrill(drillId: FootballDrillId): void {
    if (this.scenarioEngine.getScenario().id !== 'single-player-lab') {
      void this.loadScenario('single-player-lab').then(() => {
        if (this.disposed || this.isExportingVideo) return;
        if (this.scenarioEngine.getScenario().id !== 'single-player-lab') return;
        this.getPrimaryActor()?.animationController.clearManualClipOverride();
        this.movementController.setDrill(drillId);
        this.emitState(true);
      });
      return;
    }
    this.getPrimaryActor()?.animationController.clearManualClipOverride();
    this.movementController.setDrill(drillId);
    this.diagnostics.log('info', 'Drill', `Activated drill "${drillId}"`);
    this.emitState(true);
  }

  public triggerAction(
    action: 'kick' | 'pass' | 'receive',
    skipGroupPlayback = false
  ): void {
    const primary = this.getPrimaryActor();
    if (!primary) return;

    const st = primary.getAgentState();
    const ballState = this.ballEngine.getState();
    const preferredFoot = selectPreferredStrikeFoot(
      st.headingDeg,
      st.x,
      st.z,
      undefined,
      undefined,
      ballState.x,
      ballState.z
    );
    const triggerInfo = primary.animationController.triggerOneShot(
      action,
      skipGroupPlayback,
      preferredFoot
    );
    if (action === 'receive') {
      primary.triggerProceduralReceiveCue(Math.max(0.36, triggerInfo.durationSec));
    }
    const ballActionType = action === 'kick' ? 'shoot' : action === 'pass' ? 'pass' : 'receive';
    this.ballEngine.queueContactAction({
      actorId: primary.id,
      actionType: ballActionType,
      powerMps: action === 'kick' ? 21.5 : 13.5,
      loftMps: action === 'kick' ? 3.5 : 0.35,
      curveSpin: action === 'kick' ? (triggerInfo.foot === 'left' ? -1.8 : 1.8) : 0,
      strikeFoot: triggerInfo.foot,
      contactNormalizedTime: triggerInfo.contactNormalizedTime,
      fallbackDurationSec: triggerInfo.durationSec,
    });
    this.diagnostics.log(
      'info',
      'Action',
      `Queued "${action}" (${triggerInfo.foot}, ${triggerInfo.clipName ?? 'clip'}) · contact @${triggerInfo.contactNormalizedTime.toFixed(2)}`
    );
    this.emitState(true);
  }

  public setVirtualInput(patch: Partial<LocomotionInputState>): void {
    this.movementController.setVirtualInput(patch);
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.cameraPreset = preset;
    this.sceneManager?.setCameraPreset(preset, this.computeCameraFocusPoint(), true);
    this.diagnostics.log('info', 'Camera', `Switched camera preset to "${preset}"`);
    this.emitState(true);
  }

  public setPresentationMode(mode: StadiumPresentationMode): void {
    this.presentationMode = mode;
    this.sceneManager?.setPresentationMode(mode);
    this.diagnostics.log('info', 'Arena', `Switched MAYDAN ARENA mode to "${mode}"`);
    this.emitState(true);
  }

  public resetPlayerPosition(): void {
    this.replayScenario();
    this.sceneManager?.setCameraPreset(this.cameraPreset, this.computeCameraFocusPoint(), false);
    this.emitState(true);
  }

  public async exportProductionVideo(
    onProgressOrOptions?:
      | ((percent: number, phase: string) => void)
      | {
          onProgress?: (percent: number, phase: string) => void;
          durationSec?: number;
          fps?: 30 | 60;
          audioBuffer?: AudioBuffer | null;
          renderOverlay?: (
            ctx: CanvasRenderingContext2D,
            width: number,
            height: number,
            frameTimeSec: number
          ) => void;
        }
  ): Promise<Human3DExportResult> {
    if (!this.sceneManager || this.disposed) {
      throw new Error('3D scene is not ready for export.');
    }
    if (this.isExportingVideo) {
      throw new Error('A 3D video export is already in progress.');
    }

    const opts =
      typeof onProgressOrOptions === 'function'
        ? { onProgress: onProgressOrOptions }
        : (onProgressOrOptions ?? {});

    const scenario = this.scenarioEngine.getScenario();
    const isSinglePlayerLab = scenario.id === 'single-player-lab';
    const requestedDuration = opts.durationSec ?? scenario.durationSec ?? 6;
    const durationSec = Math.min(40, Math.max(1, requestedDuration));
    const exportFps: 30 | 60 = opts.fps ?? 30;

    // Snapshot complete preview state so BOTH completion and failure restore cleanly
    const savedPreview = {
      paused: this.paused,
      timeScale: this.timeScale,
      scenarioTimeSec: this.scenarioEngine.getCurrentTimeSec(),
      focusActorId: this.focusActorId,
      cameraPreset: this.cameraPreset,
      cameraSnap: this.sceneManager.getCameraSnapshot(),
      activeDrillId: this.movementController.getSnapshot().activeDrillId,
    };

    // Isolate export completely from live rAF playback and wall-clock animation clocks
    const exportAbortController = new AbortController();
    this.exportAbortController = exportAbortController;
    this.isExportingVideo = true;
    this.isReconstructingTimeline = true;
    this.scenarioStepAccumulator = 0;
    this.sceneManager.suspendLiveRenderLoop();

    // Freeze live Babylon animation groups so scene.render() never advances wall-clock time
    for (const actor of this.actors) {
      actor.animationController.setPlaybackSpeed(1.0);
      actor.animationController.setPaused(true);
    }

    this.diagnostics.log(
      'info',
      'Export',
      `Starting deterministic ${this.aspectMode} 3D video export (${durationSec.toFixed(1)}s @ ${exportFps}fps)...`
    );
    this.emitState(true);

    const exportBounds = scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;

    try {
      const exportTimelineCtx = {
        scenarioEngine: this.scenarioEngine,
        actors: this.actors,
        ballEngine: this.ballEngine,
        ballNode: this.sceneManager.ballNode,
        ballShadowDisc: this.sceneManager.ballShadowDisc,
        bounds: exportBounds,
        coopState: this.coopState,
        normTimeMap: this.normTimeMap,
        onCameraCue: (cue: { preset: CameraPresetId; focusActorId?: string }) => {
          this.focusActorId = cue.focusActorId ?? 'centroid';
          this.cameraPreset = cue.preset;
          this.sceneManager?.setCameraPreset(
            this.cameraPreset,
            this.computeCameraFocusPoint(),
            true
          );
        },
      };

      let simStepsExecuted = 0;

      const resetDeterministicExportBaseline = (): void => {
        this.scenarioEngine.resetTimeline();
        resetScenarioActorsAndBall(
          this.scenarioEngine,
          this.actors,
          this.ballEngine,
          this.sceneManager?.ballNode ?? null,
          this.sceneManager?.ballShadowDisc ?? null,
          this.coopState
        );
        this.scenarioStepAccumulator = 0;
        simStepsExecuted = 0;
        this.normTimeMap.clear();

        if (isSinglePlayerLab) {
          this.movementController.reset();
          this.movementController.setPaused(false);
          this.movementController.setDrill(savedPreview.activeDrillId);
          this.focusActorId = 'player_1';
          this.cameraPreset = savedPreview.cameraPreset;
        } else {
          this.focusActorId = scenario.cameraCues[0]?.focusActorId ?? 'centroid';
          this.cameraPreset = scenario.cameraCues[0]?.preset ?? 'broadcast';
        }

        this.sceneManager?.setCameraPreset(
          this.cameraPreset,
          this.computeCameraFocusPoint(),
          false
        );
      };

      // Establish the deterministic t = 0 state once, and reuse the same reset path on fallback.
      resetDeterministicExportBaseline();

      const stepDeterministicSinglePlayer = (stepDt: number) => {
        const loc = this.movementController.step(stepDt, null, null);
        const primary = this.getPrimaryActor();
        if (primary) {
          primary.syncExternalLocomotion({
            x: loc.x,
            z: loc.z,
            vx: loc.vx,
            vz: loc.vz,
            speedMps: loc.speedMps,
            headingDeg: loc.headingDeg,
            turnRateDegPerSec: loc.turnRateDegPerSec,
            locomotionState: loc.locomotionState,
          });
          primary.animationController.setTargetLocomotionState(loc.locomotionState, true);
          primary.animationController.update(stepDt, loc.speedMps, {
            deterministicReplay: true,
          });
        }
        this.normTimeMap.clear();
        for (const actor of this.actors) {
          this.normTimeMap.set(actor.id, actor.animationController.getActiveNormalizedTime());
        }
        const ballAfterStep = this.ballEngine.step(
          stepDt,
          this.collectBallProxies(),
          this.normTimeMap,
          this.sceneManager?.ballNode ?? null,
          false,
          (receiverId) => {
            const receiver = this.actors.find((a) => a.id === receiverId);
            receiver?.triggerProceduralReceiveCue(0.36);
          },
          exportBounds,
          this.sceneManager?.ballShadowDisc ?? null
        );
        if (primary && stepDt > 0) {
          primary.updateAwareness([], ballAfterStep, stepDt);
        }
      };

      const result = await exportHumanMotion3DVideo({
        canvas: this.canvas,
        aspect: this.aspectMode,
        durationSec,
        fps: exportFps,
        filenameBase: `maydan-3d-${scenario.id}-${this.aspectMode.replace(':', 'x')}`,
        audioBuffer: opts.audioBuffer ?? null,
        signal: exportAbortController.signal,
        renderOverlay: opts.renderOverlay,
        onProgress: opts.onProgress,
        onFallback: () => resetDeterministicExportBaseline(),
        renderFrameAtTime: (frameIndex, frameTimeSec, frameDtSec) => {
          if (!this.sceneManager || this.disposed) return;

          // Restore pre-IK poses before applying deterministic frame poses so IK never accumulates
          for (const actor of this.actors) {
            actor.restorePreIKPose();
          }

          if (frameIndex === 0) {
            if (!isSinglePlayerLab) {
              stepScenarioSubstep(exportTimelineCtx, 0, {
                allowLoop: false,
                deterministicReplay: true,
              });
              // Snap deterministically to initial camera cue at frame 0
              this.sceneManager.setCameraPreset(
                this.cameraPreset,
                this.computeCameraFocusPoint(),
                false
              );
            }
          } else {
            const targetSteps = Math.round(frameTimeSec / FIXED_SCENARIO_STEP_DT_SEC);
            while (simStepsExecuted < targetSteps) {
              if (isSinglePlayerLab) {
                stepDeterministicSinglePlayer(FIXED_SCENARIO_STEP_DT_SEC);
              } else {
                stepScenarioSubstep(exportTimelineCtx, FIXED_SCENARIO_STEP_DT_SEC, {
                  allowLoop: false,
                  deterministicReplay: true,
                });
              }
              simStepsExecuted += 1;
            }
            if (!isSinglePlayerLab) {
              this.scenarioEngine.setExactTimeSec(frameTimeSec);
            }
            this.sceneManager.updateCameraTracking(this.computeCameraFocusPoint(), frameDtSec);
          }

          // Commit exact actor transforms and paused exact-frame AnimationGroup poses
          for (const actor of this.actors) {
            actor.syncAnchorTransform();
            actor.animationController.syncAnimationGroupsToState(true);
          }
          const ball = this.ballEngine.getState();
          this.sceneManager.ballNode.position.set(ball.x, ball.y, ball.z);

          // Render exact deterministic frame (triggers scene.animate at paused targetFrame + Foot IK)
          this.sceneManager.renderExportFrame(frameDtSec);
        },
      });

      this.diagnostics.log(
        'info',
        'Export',
        `Exported ${result.filename} (${result.width}x${result.height}, ${result.frameCount}f @ ${result.fps}fps, ${result.engine})`
      );
      return result;
    } finally {
      // Restore complete preview state deterministically on both completion and failure
      if (this.exportAbortController === exportAbortController) {
        this.exportAbortController = null;
      }
      this.isExportingVideo = false;
      this.scenarioStepAccumulator = 0;
      this.timeScale = savedPreview.timeScale;
      this.paused = savedPreview.paused;
      this.movementController.setPaused(savedPreview.paused);

      for (const actor of this.actors) {
        actor.animationController.setPlaybackSpeed(savedPreview.timeScale);
        actor.animationController.setPaused(savedPreview.paused);
      }

      if (!this.disposed && this.sceneManager) {
        if (isSinglePlayerLab) {
          this.movementController.reset();
          this.movementController.setDrill(savedPreview.activeDrillId);
          this.movementController.setPaused(savedPreview.paused);
          resetScenarioActorsAndBall(
            this.scenarioEngine,
            this.actors,
            this.ballEngine,
            this.sceneManager.ballNode,
            this.sceneManager.ballShadowDisc,
            this.coopState
          );
          for (const actor of this.actors) {
            actor.syncVisualStateFromSimulation();
          }
        } else {
          reconstructScenarioAtTime(
            {
              scenarioEngine: this.scenarioEngine,
              actors: this.actors,
              ballEngine: this.ballEngine,
              ballNode: this.sceneManager.ballNode,
              ballShadowDisc: this.sceneManager.ballShadowDisc,
              bounds: exportBounds,
              coopState: this.coopState,
              normTimeMap: this.normTimeMap,
            },
            savedPreview.scenarioTimeSec,
            FIXED_SCENARIO_STEP_DT_SEC
          );
        }

        this.focusActorId = savedPreview.focusActorId;
        this.cameraPreset = savedPreview.cameraPreset;
        this.sceneManager.restoreCameraSnapshot(savedPreview.cameraSnap);
        this.syncFootIkBudgetAndDiagnostics(true);
        this.refreshDiagnosticsSnapshot();
        this.isReconstructingTimeline = false;
        this.sceneManager.resumeLiveRenderLoop();
      } else {
        this.isReconstructingTimeline = false;
      }

      this.emitState(true);
    }
  }

  public getState(): HumanMotionEngineStateSnapshot {
    const scenario = this.scenarioEngine.getScenario();
    const format: MatchFormatId =
      scenario.matchFormat ??
      (scenario.players.length >= 14
        ? '7v7'
        : scenario.players.length >= 12
          ? '6v6'
          : scenario.players.length >= 10
            ? '5v5'
            : '7v7');
    const preset = MATCH_FORMAT_PRESETS[format === 'custom' ? '7v7' : format];
    const b = scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;
    const widthLabel = Math.round((b.halfWidthM + 0.9) * 2);
    const lengthLabel = Math.round((b.halfLengthM + 1.4) * 2);

    return {
      diagnostics: this.diagnostics.getSnapshot(),
      animation: this.getActiveAnimationController().getState(),
      cameraPreset: this.cameraPreset,
      presentationMode: this.presentationMode,
      activeMode: this.activeMode,
      aspectMode: this.aspectMode,
      timeScale: this.timeScale,
      paused: this.paused,
      footIkEnabled: this.footIkEnabled,
      focusActorId: this.focusActorId,
      performancePreset: this.performancePreset,
      activeSceneGraph: this.activeSceneGraph,
      matchFormat: scenario.matchFormat ?? 'custom',
      homeFormation: scenario.homeFormation ?? preset.defaultHomeFormation,
      awayFormation: scenario.awayFormation ?? preset.defaultAwayFormation,
      pitchDimensionsLabel: `${widthLabel}×${lengthLabel}m`,
    };
  }

  public subscribe(listener: (state: HumanMotionEngineStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitState(immediate: boolean): void {
    if (immediate) {
      this.lastNotifyAt = performance.now();
    }
    const snap = this.getState();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.exportAbortController?.abort();
    this.exportAbortController = null;
    this.disposed = true;
    this.loadGeneration += 1;
    if (this.aspectResizeTimer !== null) {
      clearTimeout(this.aspectResizeTimer);
      this.aspectResizeTimer = null;
    }
    if (typeof window !== 'undefined') {
      this.movementController.detachKeyboard(window);
    }
    this.fallbackAnimationController.dispose();
    this.disposeAllActors();
    this.sceneManager?.dispose();
    this.sceneManager = null;
    this.listeners.clear();
  }
}
