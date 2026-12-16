import { createInitialBallState } from './ballPhysicsMath';
import { createInitialLocomotionSnapshot } from './locomotionMath';
import { buildPerformanceSnapshot } from './performanceProfiles';
import { TacticalScenarioEngine } from './tacticalScenarioEngine';
import {
  ActorSummarySnapshot,
  AnimationControllerState,
  BallStateSnapshot,
  CharacterAssetMetadata,
  DiagnosticLevel,
  DiagnosticLogEntry,
  EngineDiagnosticsSnapshot,
  FootIKDiagnostics,
  LocomotionSnapshot,
  PerformanceProfileSnapshot,
  ScenarioPlaybackState,
} from './types';

export class EngineDiagnosticsCollector {
  private events: DiagnosticLogEntry[] = [];
  private nextEventId = 1;
  private readonly maxEvents = 28;

  private snapshot: EngineDiagnosticsSnapshot = {
    engineBackend: 'initializing',
    webglSupported: true,
    contextLost: false,
    fps: 0,
    frameTimeMs: 0,
    activeMeshes: 0,
    totalVertices: 0,
    skeletonCount: 0,
    boneCount: 0,
    activeClipName: null,
    targetState: 'idle',
    effectiveCadenceRatio: 1,
    groundingStatus: 'Runtime 2-Bone Leg IK + Stance-Foot Locking + Cadence Sync',
    footIK: {
      enabled: true,
      solverStatus: 'no-leg-chains',
      leftFootContact: false,
      rightFootContact: false,
      leftFootLocked: false,
      rightFootLocked: false,
      leftFootHeightM: 0,
      rightFootHeightM: 0,
      pelvisOffsetM: 0,
      groundHeightM: 0,
      solverIterations: 0,
      solverErrorCount: 0,
      lastError: null,
    },
    ball: createInitialBallState(),
    actors: [],
    scenario: new TacticalScenarioEngine('single-player-lab').getPlaybackState(),
    performance: buildPerformanceSnapshot('high', 1, 1),
    blendWeights: {},
    locomotion: createInitialLocomotionSnapshot(),
    asset: null,
    events: [],
  };

  public log(level: DiagnosticLevel, source: string, message: string): void {
    const entry: DiagnosticLogEntry = {
      id: this.nextEventId++,
      timestamp: Date.now(),
      level,
      source,
      message,
    };
    this.events = [entry, ...this.events].slice(0, this.maxEvents);
    this.snapshot = {
      ...this.snapshot,
      events: this.events,
    };
  }

  public setBackendInfo(backend: string, webglSupported: boolean): void {
    this.snapshot = {
      ...this.snapshot,
      engineBackend: backend,
      webglSupported,
    };
  }

  public setContextLost(contextLost: boolean): void {
    this.snapshot = {
      ...this.snapshot,
      contextLost,
    };
    this.log(
      contextLost ? 'error' : 'info',
      'WebGL',
      contextLost ? 'WebGL context lost — awaiting restore.' : 'WebGL context restored cleanly.'
    );
  }

  public setAssetMetadata(asset: CharacterAssetMetadata | null): void {
    this.snapshot = {
      ...this.snapshot,
      asset,
      skeletonCount: asset?.skeletonCount ?? 0,
      boneCount: asset?.boneCount ?? 0,
    };
  }

  private formatGroundingStatus(footIK: FootIKDiagnostics): string {
    if (footIK.solverStatus === 'active') {
      return `2-Bone Foot IK ACTIVE · L:${footIK.leftFootLocked ? 'LOCK' : footIK.leftFootContact ? 'CONTACT' : 'SWING'} · R:${footIK.rightFootLocked ? 'LOCK' : footIK.rightFootContact ? 'CONTACT' : 'SWING'}`;
    }
    if (footIK.solverStatus === 'disabled') {
      return '2-Bone Foot IK DISABLED (Animation Only)';
    }
    return '2-Bone Foot IK Waiting for Leg Chains';
  }

  public setFootIKState(params: {
    footIK: FootIKDiagnostics;
    actors: ActorSummarySnapshot[];
    performance: PerformanceProfileSnapshot;
  }): void {
    this.snapshot = {
      ...this.snapshot,
      groundingStatus: this.formatGroundingStatus(params.footIK),
      footIK: params.footIK,
      actors: params.actors,
      performance: params.performance,
    };
  }

  public updateFrameMetrics(params: {
    fps: number;
    frameTimeMs: number;
    activeMeshes: number;
    totalVertices: number;
    animationState: AnimationControllerState;
    locomotion: LocomotionSnapshot;
    footIK: FootIKDiagnostics;
    ball: BallStateSnapshot;
    actors: ActorSummarySnapshot[];
    scenario: ScenarioPlaybackState;
    performance: PerformanceProfileSnapshot;
  }): void {
    const blendWeights: Record<string, number> = {};
    for (const clip of params.animationState.clips) {
      if (clip.weight > 0.01) {
        blendWeights[clip.name] = Number(clip.weight.toFixed(2));
      }
    }

    const groundingStatus = this.formatGroundingStatus(params.footIK);

    this.snapshot = {
      ...this.snapshot,
      fps: Math.round(params.fps),
      frameTimeMs: Number(params.frameTimeMs.toFixed(2)),
      activeMeshes: params.activeMeshes,
      totalVertices: params.totalVertices,
      activeClipName: params.animationState.activeClipName,
      targetState: params.animationState.targetState,
      effectiveCadenceRatio: params.animationState.effectiveCadenceRatio,
      groundingStatus,
      footIK: params.footIK,
      ball: params.ball,
      actors: params.actors,
      scenario: params.scenario,
      performance: params.performance,
      blendWeights,
      locomotion: params.locomotion,
    };
  }

  public getSnapshot(): EngineDiagnosticsSnapshot {
    return this.snapshot;
  }
}
