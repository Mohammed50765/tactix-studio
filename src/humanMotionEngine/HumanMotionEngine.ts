import { AnimationController } from './animationController';
import { BallInteractionEngine } from './ballInteractionEngine';
import { ActionCameraBeat, resolveActionCameraBeat, resolveBallFlightCameraFocus } from './cameraActionDirector';
import { BallActorProxy, selectPreferredStrikeFoot } from './ballPhysicsMath';
import { CharacterActor } from './characterActor';
import { loadGlbCharacterFromFile } from './characterAssetLoader';
import { EngineDiagnosticsCollector } from './diagnostics';
import { assertHumanPlayerModeActive } from './modeArchitecture';
import { buildCustomMatchFormatScenario, MATCH_FORMAT_PRESETS } from './matchFormats';
import { computeIncomingBallLaunch, IncomingBallKind, MOTION_LAB_ACTION_BY_ID } from './motionLabActions';
import { MovementController } from './movementController';
import {
  buildPerformanceSnapshot,
  fillFootIkActorPriorityOrder,
  PERFORMANCE_PRESETS,
  resolveEffectiveMaxIkActors,
} from './performanceProfiles';
import { exportHumanMotion3DVideo, Human3DExportResult } from './productionExporter';
import {
  createScenarioCoopRuntimeState,
  reconstructScenarioAtTime,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from './scenarioTimeline';
import { resolveCameraLookAhead, SceneManager } from './sceneManager';
import {
  consumeFixedTimestepAccumulator,
  FIXED_SIM_DT_SEC,
  sanitizeSimulationDeltaSeconds,
} from './simulationTime';
import { resetTeamCoopMemoryState } from './teamCooperationMath';
import { getTacticalScenarioById } from './tacticalScenarioCatalog';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from './tacticalScenarioEngine';
import {
  compileSceneGraphToScenario,
  DirectorLanguage,
  evaluateSceneGraphTacticalOverlaysAtTime,
  TacticalSceneGraph,
} from './director/sceneGraph';
import { build7v7_231BuildUpEpisode } from './director/referenceEpisodes';
import { build7v7_231MasterShowcaseEpisode } from './director/masterShowcaseEpisode';
import { buildViralReelEpisodeById, ViralReelEpisodeId } from './director/viralReelsEpisodes';
import { DebugOverlayFlags, MotionDebugOverlays } from './debugOverlays';
import { TacticalPitchOverlays } from './tacticalPitchOverlays';
import {
  AnimationControllerState,
  BallFsmState,
  CameraPresetId,
  EngineDiagnosticsSnapshot,
  FootballDrillId,
  FootballOneShotState,
  FootIKDiagnostics,
  LocomotionInputState,
  MatchFormatId,
  MAYDAN_3D_PITCH_BOUNDS,
  MaydanProductionMode,
  PerformanceQualityPreset,
  PlayerRole,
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
  primaryActorRole: PlayerRole;
  debugOverlays: DebugOverlayFlags;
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
  private lastActionCameraBallState: BallFsmState | null = null;
  private activeActionCameraBeat: ActionCameraBeat | null = null;
  private actionCameraBeatRemainingSec = 0;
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
  private debugOverlays: MotionDebugOverlays | null = null;
  private tacticalPitchOverlays: TacticalPitchOverlays | null = null;
  private lastGoalRippleLatched = false;
  private readonly spotlightActorIdSet = new Set<string>();
  private simTimeAccumulatorSec = 0;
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
      this.debugOverlays = new MotionDebugOverlays(this.sceneManager.scene);
      this.tacticalPitchOverlays = new TacticalPitchOverlays(this.sceneManager.scene);
      this.diagnostics.setBackendInfo(backend.backend, backend.webglSupported);
      this.ballEngine.setDiagnosticLogger((msg) => {
        this.diagnostics.log('warn', 'BallContact', msg);
      });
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
      this.debugOverlays?.notifyContact(ball.x, ball.y, ball.z);
      this.diagnostics.log('info', 'BallContact', `${actorId}: ${ball.lastEventLabel}`);
    }
  }

  private computeCameraFocusPoint(): { x: number; z: number } {
    const activeCameraPreset = this.activeActionCameraBeat?.preset ?? this.cameraPreset;
    const activeFocusActorId = this.activeActionCameraBeat?.focusActorId ?? this.focusActorId;
    const lookAheadSec = (() => {
      switch (activeCameraPreset) {
        case 'broadcast': return 0.28;
        case 'touchline': return 0.26;
        case 'follow': return 0.22;
        case 'player_track': return 0.22;
        case 'low_action': return 0.18;
        case 'action_closeup': return 0.16;
        default: return 0;
      }
    })();
    const withCameraLead = (x: number, z: number, vx: number, vz: number) =>
      resolveCameraLookAhead({ x, z }, { x: vx, z: vz }, lookAheadSec, 2.6);
    const ball = this.ballEngine.getState();
    const safeBallX = Number.isFinite(ball.x) ? ball.x : 0;
    const safeBallZ = Number.isFinite(ball.z) ? ball.z : 0;
    const safePoint = (x: number, z: number) => ({
      x: Number.isFinite(x) ? x : safeBallX,
      z: Number.isFinite(z) ? z : safeBallZ,
    });

    if (activeFocusActorId === 'ball') {
      const flightFocus = resolveBallFlightCameraFocus(ball);
      if (flightFocus.airborne) {
        // During flight, follow the ball's own trajectory rather than blending toward
        // its intended receiver; this keeps crosses and long shots inside the frame.
        return { x: flightFocus.x, z: flightFocus.z };
      }
      const anchorActorId = ball.ownerActorId ?? ball.intendedReceiverId ?? ball.lastTouchActorId;
      const anchorActor = anchorActorId
        ? this.actors.find((a) => a.id === anchorActorId) ?? null
        : null;
      if (anchorActor) {
        const st = anchorActor.getAgentState();
        const point = safePoint(safeBallX * 0.7 + st.x * 0.3, safeBallZ * 0.7 + st.z * 0.3);
        return withCameraLead(
          point.x,
          point.z,
          ball.vx * 0.7 + st.vx * 0.3,
          ball.vz * 0.7 + st.vz * 0.3
        );
      }
      return withCameraLead(safeBallX, safeBallZ, ball.vx, ball.vz);
    }
    if (activeFocusActorId === 'centroid' && this.actors.length > 0) {
      const anchorActorId = ball.ownerActorId ?? ball.intendedReceiverId;
      const anchorActor = anchorActorId
        ? this.actors.find((a) => a.id === anchorActorId) ?? null
        : null;
      if (anchorActor) {
        const st = anchorActor.getAgentState();
        const point = safePoint(safeBallX * 0.7 + st.x * 0.3, safeBallZ * 0.7 + st.z * 0.3);
        return withCameraLead(
          point.x,
          point.z,
          ball.vx * 0.7 + st.vx * 0.3,
          ball.vz * 0.7 + st.vz * 0.3
        );
      }
      let sx = 0;
      let sz = 0;
      let svx = 0;
      let svz = 0;
      let count = 0;
      for (const a of this.actors) {
        const st = a.getAgentState();
        if (Number.isFinite(st.x) && Number.isFinite(st.z)) {
          sx += st.x;
          sz += st.z;
          svx += st.vx;
          svz += st.vz;
          count += 1;
        }
      }
      if (count > 0) {
        const point = safePoint(safeBallX * 0.7 + (sx / count) * 0.3, safeBallZ * 0.7 + (sz / count) * 0.3);
        return withCameraLead(
          point.x,
          point.z,
          ball.vx * 0.7 + (svx / count) * 0.3,
          ball.vz * 0.7 + (svz / count) * 0.3
        );
      }
      return withCameraLead(safeBallX, safeBallZ, ball.vx, ball.vz);
    }
    const targetActor =
      this.actors.find((a) => a.id === activeFocusActorId) ?? this.getPrimaryActor();
    if (targetActor) {
      const st = targetActor.getAgentState();
      if (
        activeCameraPreset === 'broadcast' ||
        activeCameraPreset === 'follow' ||
        activeCameraPreset === 'touchline'
      ) {
        const point = safePoint(safeBallX * 0.7 + st.x * 0.3, safeBallZ * 0.7 + st.z * 0.3);
        return withCameraLead(
          point.x,
          point.z,
          ball.vx * 0.7 + st.vx * 0.3,
          ball.vz * 0.7 + st.vz * 0.3
        );
      }
      const point = safePoint(st.x, st.z);
      return withCameraLead(point.x, point.z, st.vx, st.vz);
    }
    const loc = this.movementController.getSnapshot();
    const point = safePoint(loc.x, loc.z);
    return withCameraLead(point.x, point.z, loc.vx, loc.vz);
  }


  /**
   * Applies short cinematic camera beats from authoritative ball-state transitions.
   * This is intentionally limited to the single-player lab; authored tactical episodes
   * already contain explicit director camera cues that must remain authoritative.
   */
  private updateActionCameraDirector(
    dtSec: number,
    ballState: ReturnType<BallInteractionEngine['getState']>
  ): void {
    const currentState = ballState.fsmState ?? 'LOOSE';
    const isSinglePlayerLab =
      this.scenarioEngine.getScenario().id === 'single-player-lab' &&
      this.activeSceneGraph === null;

    if (!isSinglePlayerLab || !this.sceneManager) {
      this.lastActionCameraBallState = currentState;
      this.activeActionCameraBeat = null;
      this.actionCameraBeatRemainingSec = 0;
      return;
    }

    if (this.presentationMode !== 'cinematic') {
      const wasInActionBeat = this.activeActionCameraBeat !== null;
      this.activeActionCameraBeat = null;
      this.actionCameraBeatRemainingSec = 0;
      this.lastActionCameraBallState = currentState;
      if (wasInActionBeat) {
        this.sceneManager.setCameraPreset(
          this.cameraPreset,
          this.computeCameraFocusPoint(),
          true
        );
      }
      return;
    }

    const previousState = this.lastActionCameraBallState;
    const nextBeat = resolveActionCameraBeat(previousState, ballState);
    this.lastActionCameraBallState = currentState;

    if (this.activeActionCameraBeat) {
      this.actionCameraBeatRemainingSec = Math.max(
        0,
        this.actionCameraBeatRemainingSec - sanitizeSimulationDeltaSeconds(dtSec)
      );
    }

    if (
      nextBeat &&
      (!this.activeActionCameraBeat || nextBeat.priority >= this.activeActionCameraBeat.priority)
    ) {
      this.activeActionCameraBeat = nextBeat;
      this.actionCameraBeatRemainingSec = nextBeat.durationSec;
      this.sceneManager.setCameraPreset(
        nextBeat.preset,
        this.computeCameraFocusPoint(),
        true
      );
      this.diagnostics.log(
        'info',
        'Camera',
        `Action beat: ${nextBeat.kind} → ${nextBeat.preset}`
      );
      return;
    }

    if (this.activeActionCameraBeat && this.actionCameraBeatRemainingSec <= 0) {
      this.activeActionCameraBeat = null;
      this.actionCameraBeatRemainingSec = 0;
      this.sceneManager.setCameraPreset(
        this.cameraPreset,
        this.computeCameraFocusPoint(),
        true
      );
    }
  }

  private resetActionCameraDirector(): void {
    this.activeActionCameraBeat = null;
    this.actionCameraBeatRemainingSec = 0;
    this.lastActionCameraBallState = this.ballEngine.getState().fsmState ?? 'LOOSE';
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
    const activeGoalDims = activeScenario.goalDimensions;
    this.ballEngine.setGoalDimensions(activeGoalDims);

    if (isSinglePlayerLab) {
      // Single-player interactive lab stepped on the exact same fixed 60Hz grid as export/multi-player
      const primary = this.getPrimaryActor();
      if (!this.paused && simDtSec > 0) {
        const fixedPlan = consumeFixedTimestepAccumulator(
          this.scenarioStepAccumulator,
          simDtSec,
          FIXED_SIM_DT_SEC,
          0.25
        );
        this.scenarioStepAccumulator = fixedPlan.nextAccumulatorSec;
        for (let stepIdx = 0; stepIdx < fixedPlan.steps; stepIdx++) {
          const loc = this.movementController.step(FIXED_SIM_DT_SEC, null, null);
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
            primary.updateAnimationOnly(FIXED_SIM_DT_SEC, false);
          }
          this.normTimeMap.clear();
          for (const actor of this.actors) {
            this.normTimeMap.set(actor.id, actor.getBallContactNormalizedTime());
          }
          const ballAfterStep = this.ballEngine.step(
            FIXED_SIM_DT_SEC,
            this.collectBallProxies(),
            this.normTimeMap,
            this.sceneManager.ballNode,
            false,
            (receiverId) => {
              const receiver = this.actors.find((a) => a.id === receiverId);
              receiver?.triggerProceduralReceiveCue(0.36);
            },
            activeBounds,
            this.sceneManager.ballShadowDisc,
            activeGoalDims
          );
          if (primary) {
            primary.updateAwareness([], ballAfterStep, FIXED_SIM_DT_SEC);
          }
          this.updateActionCameraDirector(FIXED_SIM_DT_SEC, ballAfterStep);
        }
      }
      this.sceneManager.setWaypointMarker(this.movementController.getWaypoint());
    } else {
      // Multi-player reusable tactical scenario execution on deterministic 60Hz simulation grid
      this.sceneManager.setWaypointMarker(null);
      if (!this.paused && simDtSec > 0) {
        const fixedPlan = consumeFixedTimestepAccumulator(
          this.scenarioStepAccumulator,
          simDtSec,
          FIXED_SCENARIO_STEP_DT_SEC,
          0.25
        );
        this.scenarioStepAccumulator = fixedPlan.nextAccumulatorSec;
        const timelineCtx = {
          scenarioEngine: this.scenarioEngine,
          actors: this.actors,
          ballEngine: this.ballEngine,
          ballNode: this.sceneManager.ballNode,
          ballShadowDisc: this.sceneManager.ballShadowDisc,
          bounds: activeBounds,
          goalDimensions: activeGoalDims,
          coopState: this.coopState,
          normTimeMap: this.normTimeMap,
          onCameraCue: (cue: { preset: CameraPresetId; focusActorId?: string; transition?: 'cut' | 'smooth' }) => {
            this.focusActorId = cue.focusActorId ?? 'centroid';
            this.cameraPreset = cue.preset;
            this.sceneManager?.setCameraPreset(
              this.cameraPreset,
              this.computeCameraFocusPoint(),
              cue.transition !== 'cut'
            );
          },
        };

        for (let stepIdx = 0; stepIdx < fixedPlan.steps; stepIdx++) {
          stepScenarioSubstep(timelineCtx, FIXED_SCENARIO_STEP_DT_SEC, {
            allowLoop: true,
            deterministicReplay: false,
          });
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
  private syncBroadcastEffectsAndBadges(scenarioTimeSec: number, ballState: { fsmState?: string; x: number; y: number; z: number }): void {
    const graph = this.activeSceneGraph;
    let isFreezeBeat = false;
    let isRewindBeat = false;

    if (graph) {
      const activeBeat =
        graph.beats.find((b) => scenarioTimeSec >= b.startSec && scenarioTimeSec < b.endSec) ??
        (graph.beats.length > 0 && scenarioTimeSec >= graph.durationSec ? graph.beats[graph.beats.length - 1] : null);
      if (activeBeat) {
        const bid = activeBeat.id.toLowerCase();
        isFreezeBeat = bid.includes('freeze');
        isRewindBeat = bid.includes('rewind') || bid.includes('reset');
      }

      // Declutter Reels/Episodes view: show ground ring & overhead badge ONLY on spotlighted actors
      this.spotlightActorIdSet.clear();
      const activeOverlays = evaluateSceneGraphTacticalOverlaysAtTime(graph, scenarioTimeSec);
      for (let i = 0; i < activeOverlays.length; i++) {
        const ov = activeOverlays[i]!;
        if (ov.kind === 'ring') {
          this.spotlightActorIdSet.add(ov.actorId);
        }
      }
      for (const actor of this.actors) {
        const isSpotlighted = this.spotlightActorIdSet.has(actor.id);
        actor.setBadgeVisibility({
          showRing: isSpotlighted,
          showOverheadPlate: isSpotlighted,
        });
      }
    } else {
      for (const actor of this.actors) {
        actor.setBadgeVisibility({
          showRing: true,
          showOverheadPlate: this.actors.length <= 2,
        });
      }
    }

    this.sceneManager?.setRewindEffectWeight(isRewindBeat ? 0.72 : 0.0);

    // Wire GOAL event to elastic goal-net ripple + camera impact micro-shake & 5% FOV punch
    if (ballState.fsmState === 'GOAL') {
      if (!this.lastGoalRippleLatched) {
        this.lastGoalRippleLatched = true;
        this.sceneManager?.triggerGoalNetRipple(ballState.x, ballState.y, ballState.z, 1.15);
        this.sceneManager?.triggerImpactShake(0.18);
      }
    } else {
      this.lastGoalRippleLatched = false;
    }

    this.tacticalPitchOverlays?.update({
      graph,
      scenarioTimeSec,
      actors: this.actors,
      freezeSpotlightActive: isFreezeBeat,
    });
  }

  private tickPostAnimationIK(dtSec: number): void {
    if (this.disposed || this.actors.length === 0) return;
    const ballState = this.ballEngine.getState();
    if (this.paused && !this.isExportingVideo) {
      for (const actor of this.actors) actor.applyFootballMotionPose(ballState);
      this.syncBroadcastEffectsAndBadges(this.scenarioEngine.getCurrentTimeSec(), ballState);
      return;
    }
    const maxIk = this.footIkEnabled
      ? resolveEffectiveMaxIkActors(this.performancePreset, this.isExportingVideo)
      : 0;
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
    if (!this.paused || this.isExportingVideo) {
      this.simTimeAccumulatorSec += ikStepDt;
    }
    if (this.debugOverlays) {
      const focusActor =
        this.actors.find((a) => a.id === this.focusActorId) ?? this.getPrimaryActor();
      this.debugOverlays.update({
        focusActor,
        ball: ballState,
        dtSec: this.paused ? 0 : dtSec,
        simTimeSec: this.simTimeAccumulatorSec,
      });
    }
    this.syncBroadcastEffectsAndBadges(this.scenarioEngine.getCurrentTimeSec(), ballState);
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
    this.resetActionCameraDirector();
    this.activeSceneGraph = null;
    this.tacticalPitchOverlays?.hideAll();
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

    this.resetActionCameraDirector();
    this.activeSceneGraph = null;
    this.tacticalPitchOverlays?.hideAll();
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
    this.resetActionCameraDirector();
    this.activeSceneGraph = graph;
    this.aspectMode = graph.aspect;
    this.sceneManager.setAspectMode(graph.aspect);
    const compiled = compileSceneGraphToScenario(graph);
    const scenario = this.scenarioEngine.loadScenarioDefinition(compiled);
    await this.hydrateLoadedScenario(scenario);
  }

  public async loadReferenceEpisode7v7(language: DirectorLanguage = 'ar'): Promise<void> {
    const graph = build7v7_231BuildUpEpisode({
      language,
      aspect: this.aspectMode,
    });
    await this.loadSceneGraph(graph);
  }

  public async loadMasterShowcase7v7(language: DirectorLanguage = 'ar'): Promise<void> {
    const graph = build7v7_231MasterShowcaseEpisode({
      language,
      aspect: this.aspectMode,
    });
    await this.loadSceneGraph(graph);
  }

  public async loadViralEpisode(
    episodeId: ViralReelEpisodeId,
    language: DirectorLanguage = 'ar'
  ): Promise<void> {
    const graph = buildViralReelEpisodeById(episodeId, {
      language,
      aspect: '9:16',
    });
    await this.loadSceneGraph(graph);
  }

  public cancelExport(): void {
    this.exportAbortController?.abort();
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
    this.ballEngine.setGoalDimensions(scenario.goalDimensions);

    this.scenarioStepAccumulator = 0;
    this.coopState.commandLockUntilByActor.clear();
    resetTeamCoopMemoryState(this.coopState.coopMemory);
    this.coopState.lastPasserId = null;
    this.coopState.lastPassTimeSec = -99;
    this.ballEngine.reset(
      scenario.ballStart.x,
      scenario.ballStart.z,
      scenario.ballStart.ownerActorId ?? null,
      this.sceneManager.ballNode,
      this.sceneManager.ballShadowDisc
    );
    this.resetActionCameraDirector();
    this.debugOverlays?.resetBallTrail();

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
      this.resetActionCameraDirector();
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
          goalDimensions: scenario.goalDimensions,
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
      this.tacticalPitchOverlays?.update({
        graph: this.activeSceneGraph,
        scenarioTimeSec: this.scenarioEngine.getCurrentTimeSec(),
        actors: this.actors,
      });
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
    this.sceneManager?.setAspectMode(aspect, this.computeCameraFocusPoint());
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

  public launchIncomingBall(kind: IncomingBallKind = 'ground', flightTimeSec?: number): void {
    const primary = this.getPrimaryActor();
    if (!primary) return;
    const st = primary.getAgentState();
    const scenario = this.scenarioEngine.getScenario();
    const launch = computeIncomingBallLaunch({
      actorX: st.x,
      actorZ: st.z,
      actorHeadingDeg: st.headingDeg,
      kind,
      flightTimeSec,
      bounds: scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS,
    });
    this.ballEngine.launchBall({
      ...launch,
      ballNode: this.sceneManager?.ballNode ?? null,
      ballShadowDisc: this.sceneManager?.ballShadowDisc ?? null,
    });
    this.diagnostics.log('info', 'BallFeed', `${launch.label} launched toward ${primary.id}`);
    this.emitState(true);
  }

  public triggerAction(
    action: FootballOneShotState,
    skipGroupPlayback = false,
    options?: { autoFeedBall?: boolean }
  ): void {
    const primary = this.getPrimaryActor();
    if (!primary) return;

    const spec = MOTION_LAB_ACTION_BY_ID[action];
    const st = primary.getAgentState();
    const isLegacyKickPassReceive = action === 'kick' || action === 'pass' || action === 'receive';

    if (options?.autoFeedBall && spec?.incomingBall) {
      const scenario = this.scenarioEngine.getScenario();
      const launch = computeIncomingBallLaunch({
        actorX: st.x,
        actorZ: st.z,
        actorHeadingDeg: st.headingDeg,
        kind: spec.incomingBall,
        bounds: scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS,
      });
      this.ballEngine.launchBall({
        ...launch,
        ballNode: this.sceneManager?.ballNode ?? null,
        ballShadowDisc: this.sceneManager?.ballShadowDisc ?? null,
      });
    }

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
    this.ballEngine.queueContactAction({
      actorId: primary.id,
      actionType: spec?.ballActionType ?? (action === 'kick' ? 'shoot' : action === 'pass' ? 'pass' : 'receive'),
      animationState: isLegacyKickPassReceive ? undefined : action,
      powerMps: spec?.powerMps ?? (action === 'kick' ? 21.5 : 13.5),
      loftMps: spec?.loftMps ?? (action === 'kick' ? 3.5 : 0.35),
      curveSpin:
        action === 'kick'
          ? triggerInfo.foot === 'left'
            ? -1.8
            : 1.8
          : (spec?.curveSpin ?? 0),
      strikeFoot: triggerInfo.foot,
      contactNormalizedTime: triggerInfo.contactNormalizedTime,
      fallbackDurationSec: triggerInfo.durationSec,
    });
    this.diagnostics.log(
      'info',
      'Action',
      `Queued "${action}" [${spec?.provenance ?? 'mocap'}] (${triggerInfo.foot}, ${triggerInfo.clipName ?? 'procedural-layer'}) · contact @${triggerInfo.contactNormalizedTime.toFixed(2)}`
    );
    this.emitState(true);
  }

  public triggerLoftedPass(): void {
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
    const triggerInfo = primary.animationController.triggerOneShot('pass', false, preferredFoot);
    this.ballEngine.queueContactAction({
      actorId: primary.id,
      actionType: 'pass',
      powerMps: 16.5,
      loftMps: 5.8,
      curveSpin: triggerInfo.foot === 'left' ? -1.1 : 1.1,
      strikeFoot: triggerInfo.foot,
      contactNormalizedTime: triggerInfo.contactNormalizedTime,
      fallbackDurationSec: triggerInfo.durationSec,
    });
    this.diagnostics.log('info', 'Action', `Queued lofted pass (${triggerInfo.foot}, loft 5.8m/s)`);
    this.emitState(true);
  }

  public triggerVolley(): void {
    this.launchIncomingBall('high', 0.44);
    this.triggerAction('kick', false, { autoFeedBall: false });
  }

  public stopPrimaryActor(): void {
    this.movementController.setVirtualInput({
      forward: false,
      backward: false,
      left: false,
      right: false,
      sprint: false,
      walk: false,
      jockey: false,
      targetWaypoint: null,
    });
    this.sceneManager?.setWaypointMarker(null);
    this.diagnostics.log('info', 'Movement', 'Stop / brake command applied');
    this.emitState(true);
  }

  public setPrimaryActorRole(role: PlayerRole): void {
    const primary = this.getPrimaryActor();
    if (!primary) return;
    const isMulti = this.actors.length > 1;
    primary.setRole(role, isMulti);
    this.diagnostics.log('info', 'Role', `Switched primary athlete role to "${role}"`);
    this.refreshDiagnosticsSnapshot();
    this.emitState(true);
  }

  public setDebugOverlays(patch: Partial<DebugOverlayFlags>): void {
    if (!this.debugOverlays) return;
    this.debugOverlays.setFlags(patch);
    this.emitState(true);
  }

  public setVirtualInput(patch: Partial<LocomotionInputState>): void {
    this.movementController.setVirtualInput(patch);
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.activeActionCameraBeat = null;
    this.actionCameraBeatRemainingSec = 0;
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
          aspect?: ProductionViewportAspect;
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
    const durationSec = Math.min(70, Math.max(1, requestedDuration));
    const exportFps: 30 | 60 = opts.fps ?? 30;
    const exportAspect: ProductionViewportAspect = opts.aspect ?? this.aspectMode;

    // Cancel any pending debounced resize timer before synchronizing export canvas aspect
    if (this.aspectResizeTimer !== null) {
      clearTimeout(this.aspectResizeTimer);
      this.aspectResizeTimer = null;
    }

    // Snapshot complete preview state so BOTH completion and failure restore cleanly
    const savedPreview = {
      paused: this.paused,
      timeScale: this.timeScale,
      aspectMode: this.aspectMode,
      scenarioTimeSec: this.scenarioEngine.getCurrentTimeSec(),
      focusActorId: this.focusActorId,
      cameraPreset: this.cameraPreset,
      hadActiveActionCameraBeat: this.activeActionCameraBeat !== null,
      cameraSnap: this.sceneManager.getCameraSnapshot(),
      activeDrillId: this.movementController.getSnapshot().activeDrillId,
    };

    // Isolate export completely from live rAF playback and wall-clock animation clocks
    const exportAbortController = new AbortController();
    this.exportAbortController = exportAbortController;
    this.isExportingVideo = true;
    this.isReconstructingTimeline = true;
    this.scenarioStepAccumulator = 0;
    this.aspectMode = exportAspect;
    this.sceneManager.setAspectMode(exportAspect, this.computeCameraFocusPoint());
    this.sceneManager.engine.resize();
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
      // Preview may be mobile-optimized; offline export temporarily restores desktop scene quality.
      this.sceneManager.applyPerformancePreset('high');

      const exportTimelineCtx = {
        scenarioEngine: this.scenarioEngine,
        actors: this.actors,
        ballEngine: this.ballEngine,
        ballNode: this.sceneManager.ballNode,
        ballShadowDisc: this.sceneManager.ballShadowDisc,
        bounds: exportBounds,
        goalDimensions: scenario.goalDimensions,
        coopState: this.coopState,
        normTimeMap: this.normTimeMap,
        onCameraCue: (cue: { preset: CameraPresetId; focusActorId?: string; transition?: 'cut' | 'smooth' }) => {
          this.focusActorId = cue.focusActorId ?? 'centroid';
          this.cameraPreset = cue.preset;
          this.sceneManager?.setCameraPreset(
            this.cameraPreset,
            this.computeCameraFocusPoint(),
            cue.transition !== 'cut'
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
        this.resetActionCameraDirector();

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
          this.normTimeMap.set(actor.id, actor.getBallContactNormalizedTime());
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
          this.sceneManager?.ballShadowDisc ?? null,
          scenario.goalDimensions
        );
        if (primary && stepDt > 0) {
          primary.updateAwareness([], ballAfterStep, stepDt);
        }
        this.updateActionCameraDirector(stepDt, ballAfterStep);
      };

      const result = await exportHumanMotion3DVideo({
        canvas: this.canvas,
        aspect: exportAspect,
        durationSec,
        fps: exportFps,
        filenameBase: `maydan-3d-${scenario.id}-${exportAspect.replace(':', 'x')}`,
        audioBuffer: opts.audioBuffer ?? null,
        signal: exportAbortController.signal,
        renderOverlay: opts.renderOverlay,
        onProgress: opts.onProgress,
        beforeExportSync: (exportW, exportH) => {
          if (!this.sceneManager || this.disposed) return;
          this.sceneManager.setAspectMode(exportAspect, this.computeCameraFocusPoint());
          this.sceneManager.setSizeForExport(exportW, exportH);
          this.sceneManager.renderExportFrame(0);
        },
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
          // Commit exact ball world position, rolling + Magnus spin rotation, and shadow disc
          this.ballEngine.syncBallVisualTransform(
            this.sceneManager.ballNode,
            frameDtSec,
            frameIndex > 0 && frameDtSec > 0,
            this.sceneManager.ballShadowDisc
          );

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
              goalDimensions: scenario.goalDimensions,
              coopState: this.coopState,
              normTimeMap: this.normTimeMap,
            },
            savedPreview.scenarioTimeSec,
            FIXED_SCENARIO_STEP_DT_SEC
          );
        }

        this.aspectMode = savedPreview.aspectMode;
        this.focusActorId = savedPreview.focusActorId;
        this.cameraPreset = savedPreview.cameraPreset;
        this.resetActionCameraDirector();
        this.sceneManager.setAspectMode(savedPreview.aspectMode);
        this.sceneManager.restoreSizeAfterExport();
        this.sceneManager.applyPerformancePreset(this.performancePreset);
        this.sceneManager.restoreCameraSnapshot(savedPreview.cameraSnap);
        if (savedPreview.hadActiveActionCameraBeat) {
          this.sceneManager.setCameraPreset(
            savedPreview.cameraPreset,
            this.computeCameraFocusPoint(),
            false
          );
        }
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
      primaryActorRole: this.getPrimaryActor()?.role ?? 'CM',
      debugOverlays: this.debugOverlays?.getFlags() ?? { skeleton: false, ik: false, ballTrail: false },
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
    this.debugOverlays?.dispose();
    this.debugOverlays = null;
    this.tacticalPitchOverlays?.dispose();
    this.tacticalPitchOverlays = null;
    this.disposeAllActors();
    this.sceneManager?.dispose();
    this.sceneManager = null;
    this.listeners.clear();
  }
}
