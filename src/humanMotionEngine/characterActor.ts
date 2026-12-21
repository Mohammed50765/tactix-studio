import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { AnimationController } from './animationController';
import {
  AthleteAwarenessState,
  AwarenessPeerSnapshot,
  createInitialAthleteAwarenessState,
  stepAthleteAwareness,
} from './athleteReactionMath';
import { BallActorProxy } from './ballPhysicsMath';
import { loadDefaultSkinnedHumanoid } from './characterAssetLoader';
import { createPlayerTacticalBadge, retintActorKitMaterials } from './characterRegistry';
import { RuntimeFootIKSolver } from './footIkSolver';
import { FootballMotionLayer } from './footballMotionLayer';
import { resolveReceivingFoot } from './footballMotionMath';
import { ActorAgentState, stepActorAgentLocomotion } from './locomotionMath';
import { createProceduralFootballerRig, LoadedCharacterRig } from './proceduralFootballRig';
import { shouldReleaseBothFeetForAction } from './motionLabActions';
import { sanitizeSimulationDeltaSeconds } from './simulationTime';
import {
  ActorSummarySnapshot,
  BallStateSnapshot,
  DribbleStyle,
  FootIKDiagnostics,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
  isShotTechniqueOneShotState,
  PlayerRole,
  ScenarioPlayerSpec,
  TeamSide,
} from './types';

export interface CharacterActorCallbacks {
  onAnimationContact?: (actorId: string) => void;
  onRigLoadFallback?: (actorId: string, error: Error) => void;
}

/**
 * Reusable Multi-Player CharacterActor.
 * Each player owns an independent character rig instance, skeleton, AnimationController,
 * locomotion state, and runtime Two-Bone Foot IK solver while sharing the Scene and Ball.
 */
export class CharacterActor {
  private static nextInstanceSeq = 1;

  public readonly id: string;
  public readonly label: string;
  public readonly jerseyNumber: number;
  public readonly team: TeamSide;
  public role: PlayerRole;

  public readonly anchorNode: TransformNode;
  public readonly animationController = new AnimationController();
  public readonly footIkSolver = new RuntimeFootIKSolver();
  private readonly footballMotionLayer = new FootballMotionLayer();

  private rig: LoadedCharacterRig | null = null;
  private badge: { setVisibility?: (showRing: boolean, showOverheadPlate: boolean) => void; dispose: () => void } | null = null;
  private agentState: ActorAgentState;
  private awarenessState: AthleteAwarenessState = createInitialAthleteAwarenessState();
  private unsubContact: (() => void) | null = null;
  private disposed = false;
  private receiveCushionTimerSec = 0;
  private receiveCushionDurationSec = 0.36;
  private goalkeeperReady = false;
  private fallbackStridePhase = 0;
  private readonly tmpOneShotState: ReturnType<AnimationController['getActiveOneShotState']> = {
    state: null,
    foot: 'right',
    normalizedTime: 0,
    remainingSec: 0,
  };

  // Scratch structures to avoid per-frame allocations
  private readonly tmpHeadingQuat = new Quaternion();
  private readonly tmpStepoverCue: { foot: 'left' | 'right'; liftProgress: number } = {
    foot: 'right',
    liftProgress: 0,
  };
  private readonly tmpAwarenessPayload = {
    headYawDeg: 0,
    headPitchDeg: 0,
    neckYawDeg: 0,
    neckPitchDeg: 0,
    torsoLeanOffsetRad: 0,
    torsoBankOffsetRad: 0,
    torsoTwistOffsetRad: 0,
    anticipationCrouchM: 0,
  };
  private readonly tmpActionContext: {
    activeAction: 'kick' | 'pass' | 'receive' | 'header' | null;
    strikeFoot: 'left' | 'right';
    actionNormalizedTime: number;
    ballPos: { x: number; y: number; z: number } | null;
    receiveCushionWeight: number;
    isShielding: boolean;
    releaseBothFeet?: boolean;
    stepoverCue: { foot: 'left' | 'right'; liftProgress: number } | null;
    awareness: {
      headYawDeg: number;
      headPitchDeg: number;
      neckYawDeg: number;
      neckPitchDeg: number;
      torsoLeanOffsetRad: number;
      torsoBankOffsetRad: number;
      torsoTwistOffsetRad: number;
      anticipationCrouchM: number;
    };
  } = {
    activeAction: null,
    strikeFoot: 'right',
    actionNormalizedTime: 0,
    ballPos: null,
    receiveCushionWeight: 0,
    isShielding: false,
    stepoverCue: null,
    awareness: this.tmpAwarenessPayload,
  };

  constructor(
    spec: ScenarioPlayerSpec,
    private readonly scene: Scene,
    private readonly callbacks?: CharacterActorCallbacks
  ) {
    this.id = spec.id;
    this.label = spec.label;
    this.jerseyNumber = spec.jerseyNumber;
    this.team = spec.team;
    this.role = spec.role;

    this.anchorNode = new TransformNode(`actor_anchor_${spec.id}`, scene);
    this.anchorNode.position.set(spec.startX, 0, spec.startZ);
    Quaternion.RotationYawPitchRollToRef(
      (spec.startHeadingDeg * Math.PI) / 180,
      0,
      0,
      this.tmpHeadingQuat
    );
    this.anchorNode.rotationQuaternion = this.tmpHeadingQuat.clone();

    this.agentState = {
      id: spec.id,
      x: spec.startX,
      z: spec.startZ,
      vx: 0,
      vz: 0,
      speedMps: 0,
      headingDeg: spec.startHeadingDeg,
      turnRateDegPerSec: 0,
      locomotionState: 'idle',
      targetX: null,
      targetZ: null,
      pace: 'jog',
      facingOverrideDeg: null,
      isShielding: false,
      isIntercepting: false,
      dribbleStyle: null,
    };

    this.unsubContact = this.animationController.onContactEvent((ev) => {
      if (
        ev.type === 'shot-release' ||
        ev.type === 'pass-release' ||
        ev.type === 'ball-trap' ||
        ev.type === 'foot-strike' ||
        ev.type === 'goalkeeper-save-contact' ||
        ev.type === 'goalkeeper-claim-contact' ||
        ev.type === 'goalkeeper-punch-contact' ||
        ev.type === 'defender-block-contact' ||
        ev.type === 'defender-tackle-contact' ||
        ev.type === 'defender-intercept-contact' ||
        ev.type === 'defender-clear-contact' ||
        ev.type === 'header-contact'
      ) {
        this.callbacks?.onAnimationContact?.(this.id);
      }
    });
  }

  public attachRig(rig: LoadedCharacterRig, showOverheadBadge: boolean): void {
    if (this.disposed) {
      rig.dispose();
      return;
    }
    this.badge?.dispose();
    this.footballMotionLayer.bindSkeleton(null);
    this.rig?.dispose();

    this.rig = rig;
    rig.rootNode.parent = this.anchorNode;
    rig.rootNode.position.x = 0;
    rig.rootNode.position.z = 0;
    if (rig.rootNode.rotationQuaternion) {
      rig.rootNode.rotationQuaternion.set(0, 0, 0, 1);
    } else {
      rig.rootNode.rotationQuaternion = Quaternion.Identity();
    }

    this.animationController.bindAnimationGroups(
      rig.animationGroups,
      rig.metadata.clipProvenance
    );
    this.animationController.setTargetLocomotionState(this.agentState.locomotionState);
    this.animationController.syncAnimationGroupsToState();
    this.footIkSolver.bindSkeleton(rig.skeletons[0] ?? null);
    this.footballMotionLayer.bindSkeleton(rig.skeletons[0] ?? null, rig.rootNode);

    this.badge = createPlayerTacticalBadge({
      scene: this.scene,
      parent: this.anchorNode,
      actorId: this.id,
      jerseyNumber: this.jerseyNumber,
      role: this.role,
      team: this.team,
      showOverheadBadge,
      backNumberParent: rig.rootNode,
    });
  }

  public async loadDefaultSkinnedRig(
    shadowGenerator: ShadowGenerator | null,
    showOverheadBadge: boolean
  ): Promise<LoadedCharacterRig> {
    try {
      const seqTag = (CharacterActor.nextInstanceSeq++).toString(36);
      const rig = await loadDefaultSkinnedHumanoid(this.scene, shadowGenerator, {
        team: this.team,
        role: this.role,
        instanceTag: `${this.id}_${seqTag}`,
        includeCmuMocap: true,
      });
      if (this.disposed) {
        rig.dispose();
        return rig;
      }
      this.attachRig(rig, showOverheadBadge);
      return rig;
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      if (!this.disposed) {
        this.callbacks?.onRigLoadFallback?.(this.id, error);
      }
      const fallback = createProceduralFootballerRig(this.scene, shadowGenerator);
      if (this.disposed) {
        fallback.dispose();
        return fallback;
      }
      this.attachRig(fallback, showOverheadBadge);
      return fallback;
    }
  }

  public loadProceduralFallback(
    shadowGenerator: ShadowGenerator | null,
    showOverheadBadge: boolean
  ): LoadedCharacterRig {
    const fallback = createProceduralFootballerRig(this.scene, shadowGenerator);
    this.attachRig(fallback, showOverheadBadge);
    return fallback;
  }

  public setMoveCommand(params: {
    targetX: number | null;
    targetZ: number | null;
    pace?: ActorAgentState['pace'];
    facingOverrideDeg?: number | null;
    isShielding?: boolean;
    isIntercepting?: boolean;
    dribbleStyle?: DribbleStyle | null;
  }): void {
    this.agentState = {
      ...this.agentState,
      targetX: params.targetX,
      targetZ: params.targetZ,
      pace: params.pace ?? this.agentState.pace,
      facingOverrideDeg:
        params.facingOverrideDeg !== undefined
          ? params.facingOverrideDeg
          : null,
      isShielding: params.isShielding ?? false,
      isIntercepting: params.isIntercepting ?? false,
      dribbleStyle:
        params.dribbleStyle !== undefined ? params.dribbleStyle : this.agentState.dribbleStyle,
    };
  }

  public resetToSpec(spec: ScenarioPlayerSpec): void {
    this.agentState = {
      id: spec.id,
      x: spec.startX,
      z: spec.startZ,
      vx: 0,
      vz: 0,
      speedMps: 0,
      headingDeg: spec.startHeadingDeg,
      turnRateDegPerSec: 0,
      locomotionState: 'idle',
      targetX: null,
      targetZ: null,
      pace: 'jog',
      facingOverrideDeg: null,
      isShielding: false,
      isIntercepting: false,
      dribbleStyle: null,
    };
    this.awarenessState = createInitialAthleteAwarenessState();
    this.receiveCushionTimerSec = 0;
    this.goalkeeperReady = false;
    this.fallbackStridePhase = 0;
    this.footballMotionLayer.restore();
    this.syncAnchorTransform();
    this.footIkSolver.resetState(this.rig?.skeletons[0] ?? null);
    this.animationController.resetForTimeline();
  }

  public updateAwareness(
    peers: AwarenessPeerSnapshot[],
    ball: BallStateSnapshot,
    dtSec: number
  ): AthleteAwarenessState {
    const dt = sanitizeSimulationDeltaSeconds(dtSec);
    if (dt === 0) return this.awarenessState;
    this.awarenessState = stepAthleteAwareness({
      prev: this.awarenessState,
      actor: {
        id: this.id,
        team: this.team,
        role: this.role,
        x: this.agentState.x,
        z: this.agentState.z,
        vx: this.agentState.vx,
        vz: this.agentState.vz,
        speedMps: this.agentState.speedMps,
        headingDeg: this.agentState.headingDeg,
        locomotionState: this.agentState.locomotionState,
        targetX: this.agentState.targetX,
        targetZ: this.agentState.targetZ,
        isShielding: this.agentState.isShielding,
        isIntercepting: this.agentState.isIntercepting,
        hasBall: ball.ownerActorId === this.id,
        activeDribbleStyle: this.agentState.dribbleStyle ?? ball.activeDribbleStyle ?? null,
      },
      peers,
      ball,
      dtSec: dt,
    });
    return this.awarenessState;
  }

  public getAwarenessState(): AthleteAwarenessState {
    return this.awarenessState;
  }

  /** Triggers a bounded deterministic balance loss from a physical shoulder duel or missed contact. */
  public triggerPhysicalStumble(direction: -1 | 1, durationSec: number): boolean {
    if (this.awarenessState.stumbleCooldownSec > 0.01) return false;
    const safeDuration = Number.isFinite(durationSec)
      ? Math.max(0.4, Math.min(1.2, durationSec))
      : 0.45;
    this.awarenessState = {
      ...this.awarenessState,
      stumbleTimerSec: Math.max(this.awarenessState.stumbleTimerSec, safeDuration),
      stumbleCooldownSec: Math.max(this.awarenessState.stumbleCooldownSec, safeDuration + 0.35),
      stumbleDirection: direction === -1 ? -1 : 1,
    };
    return true;
  }

  public getAwarenessPeerSnapshot(out?: AwarenessPeerSnapshot): AwarenessPeerSnapshot {
    const snapshot = out ?? {
      id: this.id,
      team: this.team,
      role: this.role,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      speedMps: 0,
      headingDeg: 0,
    };
    snapshot.id = this.id;
    snapshot.team = this.team;
    snapshot.role = this.role;
    snapshot.x = this.agentState.x;
    snapshot.z = this.agentState.z;
    snapshot.vx = this.agentState.vx;
    snapshot.vz = this.agentState.vz;
    snapshot.speedMps = this.agentState.speedMps;
    snapshot.headingDeg = this.agentState.headingDeg;
    return snapshot;
  }

  /**
   * Triggers a deterministic procedural first-touch receiving foot cushion envelope
   * (no dedicated mocap clip exists for receiving; Foot IK softens ankle contact).
   */
  public triggerProceduralReceiveCue(durationSec = 0.36): void {
    this.receiveCushionDurationSec = Math.max(0.2, durationSec);
    this.receiveCushionTimerSec = this.receiveCushionDurationSec;
  }

  public getReceiveCushionWeight(): number {
    if (this.receiveCushionTimerSec <= 0 || this.receiveCushionDurationSec <= 0.01) {
      const oneShot = this.animationController.getActiveOneShotState(this.tmpOneShotState);
      if (oneShot.state === 'receive') {
        return Math.sin(oneShot.normalizedTime * Math.PI);
      }
      return 0;
    }
    const progress = 1 - this.receiveCushionTimerSec / this.receiveCushionDurationSec;
    return Math.max(0, Math.sin(Math.max(0, Math.min(1, progress)) * Math.PI));
  }

  /**
   * Syncs actor transform from external single-player MovementController snapshot.
   */
  public syncExternalLocomotion(params: {
    x: number;
    z: number;
    vx: number;
    vz: number;
    speedMps: number;
    headingDeg: number;
    turnRateDegPerSec: number;
    locomotionState: ActorAgentState['locomotionState'];
  }): void {
    const safeNum = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
    this.agentState = {
      ...this.agentState,
      x: safeNum(params.x, this.agentState.x),
      z: safeNum(params.z, this.agentState.z),
      vx: safeNum(params.vx, 0),
      vz: safeNum(params.vz, 0),
      speedMps: Math.max(0, safeNum(params.speedMps, 0)),
      headingDeg: safeNum(params.headingDeg, this.agentState.headingDeg),
      turnRateDegPerSec: safeNum(params.turnRateDegPerSec, 0),
      locomotionState: params.locomotionState,
    };
    this.syncAnchorTransform();
  }

  public stepAutonomousLocomotion(
    dtSec: number,
    paused: boolean,
    bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS
  ): void {
    const dt = sanitizeSimulationDeltaSeconds(dtSec);
    if (!paused && dt > 0) {
      if (this.receiveCushionTimerSec > 0) {
        this.receiveCushionTimerSec = Math.max(0, this.receiveCushionTimerSec - dt);
      }
      this.agentState = stepActorAgentLocomotion(
        this.agentState,
        dt,
        bounds,
        this.awarenessState.locomotionUrgencyScale
      );
      if (this.agentState.speedMps > 0.1) {
        this.fallbackStridePhase = (this.fallbackStridePhase + (this.agentState.speedMps * dt) / 2.2) % 1;
      }
      this.animationController.setTargetLocomotionState(
        this.agentState.locomotionState,
        false,
        this.getPreferredLateralLocomotionState()
      );
      this.animationController.update(dt, this.agentState.speedMps);
    }
    this.syncAnchorTransform();
  }

  /**
   * Advances actor locomotion and animation controller purely deterministically
   * (used during timeline reconstruction and fixed-step evaluation).
   */
  public stepDeterministicLocomotion(
    dtSec: number,
    bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS
  ): void {
    const dt = sanitizeSimulationDeltaSeconds(dtSec);
    if (dt === 0) return;
    if (this.receiveCushionTimerSec > 0) {
      this.receiveCushionTimerSec = Math.max(0, this.receiveCushionTimerSec - dt);
    }
    this.agentState = stepActorAgentLocomotion(
      this.agentState,
      dt,
      bounds,
      this.awarenessState.locomotionUrgencyScale
    );
    if (this.agentState.speedMps > 0.1) {
      this.fallbackStridePhase = (this.fallbackStridePhase + (this.agentState.speedMps * dt) / 2.2) % 1;
    }
    this.animationController.setTargetLocomotionState(
      this.agentState.locomotionState,
      true,
      this.getPreferredLateralLocomotionState()
    );
    this.animationController.update(dt, this.agentState.speedMps, {
      deterministicReplay: true,
    });
  }

  /**
   * Commits deterministic simulation state (transform + exact AnimationGroup frames/weights)
   * onto Babylon scene nodes.
   */
  public syncVisualStateFromSimulation(): void {
    this.footIkSolver.invalidatePreIKPose();
    this.syncAnchorTransform();
    this.animationController.syncAnimationGroupsToState();
  }

  public updateAnimationOnly(dtSec: number, paused: boolean): void {
    const dt = sanitizeSimulationDeltaSeconds(dtSec);
    if (!paused && dt > 0) {
      if (this.receiveCushionTimerSec > 0) {
        this.receiveCushionTimerSec = Math.max(0, this.receiveCushionTimerSec - dt);
      }
      this.animationController.update(dt, this.agentState.speedMps);
    }
    this.syncAnchorTransform();
  }

  public syncAnchorTransform(): void {
    const safeX = Number.isFinite(this.agentState.x) ? this.agentState.x : 0;
    const safeZ = Number.isFinite(this.agentState.z) ? this.agentState.z : 0;
    const safeHeadingDeg = Number.isFinite(this.agentState.headingDeg) ? this.agentState.headingDeg : 0;
    this.agentState.x = safeX;
    this.agentState.z = safeZ;
    this.agentState.headingDeg = safeHeadingDeg;
    this.anchorNode.position.x = safeX;
    this.anchorNode.position.y = 0;
    this.anchorNode.position.z = safeZ;
    Quaternion.RotationYawPitchRollToRef(
      (safeHeadingDeg * Math.PI) / 180,
      0,
      0,
      this.tmpHeadingQuat
    );
    if (!this.anchorNode.rotationQuaternion) {
      this.anchorNode.rotationQuaternion = this.tmpHeadingQuat.clone();
    } else {
      this.anchorNode.rotationQuaternion.copyFrom(this.tmpHeadingQuat);
    }
  }

  private getPreferredLateralLocomotionState(): 'strafe_left' | 'strafe_right' | undefined {
    const locomotion = this.agentState.locomotionState;
    if (locomotion === 'strafe_left' || locomotion === 'strafe_right') return locomotion;
    if (locomotion !== 'jockey') return undefined;

    const headingRad = (this.agentState.headingDeg * Math.PI) / 180;
    const rightX = Math.cos(headingRad);
    const rightZ = -Math.sin(headingRad);
    const lateralSpeed = this.agentState.vx * rightX + this.agentState.vz * rightZ;
    if (lateralSpeed > 0.18) return 'strafe_right';
    if (lateralSpeed < -0.18) return 'strafe_left';
    return undefined;
  }

  public applySeparationPosition(x: number, z: number, vx?: number, vz?: number): void {
    const safeX = Number.isFinite(x) ? x : this.agentState.x;
    const safeZ = Number.isFinite(z) ? z : this.agentState.z;
    const sepDx = safeX - this.agentState.x;
    const sepDz = safeZ - this.agentState.z;
    this.agentState.x = safeX;
    this.agentState.z = safeZ;
    if (vx !== undefined && vz !== undefined) {
      const prevSpeed = Math.max(0.5, this.agentState.speedMps);
      const rawVx = Number.isFinite(vx) ? vx : 0;
      const rawVz = Number.isFinite(vz) ? vz : 0;
      const rawSpeed = Math.hypot(rawVx, rawVz);
      // Damp separation velocity impulse so contact never creates a 1-frame speed spike or jolt
      const maxAllowedSpeed = Math.min(8.4, prevSpeed + 1.8);
      const scale = rawSpeed > maxAllowedSpeed && rawSpeed > 1e-4 ? maxAllowedSpeed / rawSpeed : 1.0;
      this.agentState.vx = rawVx * scale;
      this.agentState.vz = rawVz * scale;
      this.agentState.speedMps = rawSpeed * scale;

      const curLoc = this.agentState.locomotionState;
      const isSpecialStance =
        curLoc === 'jockey' ||
        curLoc === 'backward' ||
        curLoc === 'shield' ||
        curLoc === 'strafe_left' ||
        curLoc === 'strafe_right';
      if (!isSpecialStance) {
        const nextLoc =
          this.agentState.speedMps < 0.25
            ? 'idle'
            : this.agentState.speedMps < 2.1
              ? 'walk'
              : this.agentState.speedMps < 5.0
                ? 'jog'
                : 'sprint';
        if (nextLoc !== curLoc) {
          this.agentState.locomotionState = nextLoc;
          this.animationController.setTargetLocomotionState(nextLoc, true);
        }
      }
    }
    this.anchorNode.position.x = safeX;
    this.anchorNode.position.y = 0;
    this.anchorNode.position.z = safeZ;
    if (Math.hypot(sepDx, sepDz) > 0.002) {
      this.footIkSolver.reanchorLocksAfterSeparation(sepDx, sepDz);
    }
  }

  public setBadgeVisibility(options: { showRing: boolean; showOverheadPlate: boolean }): void {
    this.badge?.setVisibility?.(options.showRing, options.showOverheadPlate);
  }

  public restorePreIKPose(): void {
    this.footIkSolver.restorePreIKPose(null, true);
  }

  public setGoalkeeperReady(ready: boolean): void {
    this.goalkeeperReady = this.role === 'GK' && ready;
  }

  public setRole(role: PlayerRole, showOverheadBadge: boolean): void {
    this.role = role;
    if (role !== 'GK') {
      this.goalkeeperReady = false;
    } else {
      this.goalkeeperReady = true;
    }
    if (this.rig) {
      retintActorKitMaterials(this.rig.meshes, this.team, role);
    }
    this.badge?.dispose();
    this.badge = createPlayerTacticalBadge({
      scene: this.scene,
      parent: this.anchorNode,
      actorId: this.id,
      jerseyNumber: this.jerseyNumber,
      role: this.role,
      team: this.team,
      showOverheadBadge,
      backNumberParent: this.rig?.rootNode ?? this.anchorNode,
    });
  }

  /** Uses the action's own clock when a full skinned rig needs the procedural goalkeeper/defender pose overlay. */
  public getBallContactNormalizedTime(): number {
    const oneShot = this.animationController.getActiveOneShotState(this.tmpOneShotState);
    if (oneShot.state && !this.animationController.hasClipForState(oneShot.state)) {
      return oneShot.normalizedTime;
    }
    return this.animationController.getActiveNormalizedTime();
  }

  /** Restores last frame's additive football pose before Babylon evaluates source animation tracks. */
  public restoreFootballMotionPose(): void {
    this.footballMotionLayer.restore();
  }

  /** Applies contextual football body language after the base animation and before runtime Foot IK. */
  public applyFootballMotionPose(ball: BallStateSnapshot): void {
    const oneShot = this.animationController.getActiveOneShotState(this.tmpOneShotState);
    const headingRad = (this.agentState.headingDeg * Math.PI) / 180;
    const forwardX = Math.sin(headingRad);
    const forwardZ = Math.cos(headingRad);
    const rightX = Math.cos(headingRad);
    const rightZ = -Math.sin(headingRad);
    const forwardSpeedMps =
      this.agentState.vx * forwardX + this.agentState.vz * forwardZ;
    const lateralSpeedMps =
      this.agentState.vx * rightX + this.agentState.vz * rightZ;
    const ballSideValue =
      (ball.x - this.agentState.x) * rightX + (ball.z - this.agentState.z) * rightZ;
    const ballSide: -1 | 0 | 1 =
      ballSideValue > 0.08 ? 1 : ballSideValue < -0.08 ? -1 : 0;
    const isBallCarrier = ball.ownerActorId === this.id;

    this.footballMotionLayer.apply({
      phase: oneShot.state ? oneShot.normalizedTime : this.animationController.getActiveNormalizedTime(),
      speedMps: this.agentState.speedMps,
      forwardSpeedMps,
      lateralSpeedMps,
      accelMps2: this.agentState.accelMps2 ?? 0,
      turnRateDegPerSec: this.agentState.turnRateDegPerSec,
      locomotionState: this.agentState.locomotionState,
      role: this.role,
      dribbleStyle: isBallCarrier
        ? this.agentState.dribbleStyle ?? ball.activeDribbleStyle ?? null
        : null,
      isShielding: this.agentState.isShielding,
      isIntercepting: this.agentState.isIntercepting,
      isBallCarrier,
      ballSide,
      activeAction: oneShot.state && (isShotTechniqueOneShotState(oneShot.state) || !this.animationController.hasClipForState(oneShot.state))
        ? oneShot.state
        : null,
      handAction: oneShot.state,
      stumbleWeight: this.awarenessState.stumbleTimerSec > 0
        ? Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - this.awarenessState.stumbleTimerSec / 1.15)))
        : 0,
      stumbleDirection: this.awarenessState.stumbleDirection,
      goalkeeperReady: this.goalkeeperReady,
      actionProgress: oneShot.normalizedTime,
      strikeFoot: oneShot.foot,
    });
  }

  public setFootIkEnabled(enabled: boolean): void {
    this.footIkSolver.setEnabled(enabled, this.rig?.skeletons[0] ?? null);
  }

  public solveFootIKPostAnimation(
    dtSec: number,
    ballPos?: { x: number; y: number; z: number } | null
  ): FootIKDiagnostics {
    const oneShot = this.animationController.getActiveOneShotState();
    const stridePhase = this.animationController.getActiveNormalizedTime();
    if (this.agentState.dribbleStyle === 'stepover' && this.agentState.speedMps > 0.8) {
      this.tmpStepoverCue.foot = stridePhase < 0.5 ? 'right' : 'left';
      this.tmpStepoverCue.liftProgress = stridePhase < 0.5 ? stridePhase * 2 : (stridePhase - 0.5) * 2;
      this.tmpActionContext.stepoverCue = this.tmpStepoverCue;
    } else {
      this.tmpActionContext.stepoverCue = null;
    }

    this.tmpAwarenessPayload.headYawDeg = this.awarenessState.headYawDeg;
    this.tmpAwarenessPayload.headPitchDeg = this.awarenessState.headPitchDeg;
    this.tmpAwarenessPayload.neckYawDeg = this.awarenessState.neckYawDeg;
    this.tmpAwarenessPayload.neckPitchDeg = this.awarenessState.neckPitchDeg;
    this.tmpAwarenessPayload.torsoLeanOffsetRad = this.awarenessState.torsoLeanOffsetRad;
    this.tmpAwarenessPayload.torsoBankOffsetRad = this.awarenessState.torsoBankOffsetRad;
    this.tmpAwarenessPayload.torsoTwistOffsetRad = this.awarenessState.torsoTwistOffsetRad;
    this.tmpAwarenessPayload.anticipationCrouchM = this.awarenessState.anticipationCrouchM;

    this.tmpActionContext.activeAction =
      oneShot.state === 'header'
        ? 'header'
        : isShotTechniqueOneShotState(oneShot.state)
          ? 'kick'
          : oneShot.state === 'kick' || oneShot.state === 'pass' || oneShot.state === 'receive'
            ? oneShot.state
            : null;
    const hasProceduralReceiveCue = this.receiveCushionTimerSec > 0 && Boolean(ballPos);
    this.tmpActionContext.strikeFoot = hasProceduralReceiveCue && ballPos
      ? resolveReceivingFoot(
          this.agentState.headingDeg,
          this.agentState.x,
          this.agentState.z,
          ballPos.x,
          ballPos.z,
          oneShot.foot
        )
      : oneShot.foot;
    this.tmpActionContext.actionNormalizedTime = oneShot.normalizedTime;
    this.tmpActionContext.ballPos = ballPos ?? null;
    this.tmpActionContext.receiveCushionWeight = this.getReceiveCushionWeight();
    this.tmpActionContext.isShielding = this.agentState.isShielding;
    this.tmpActionContext.releaseBothFeet = shouldReleaseBothFeetForAction(oneShot.state);

    return this.footIkSolver.solvePostAnimation({
      dtSec,
      headingDeg: this.agentState.headingDeg,
      speedMps: this.agentState.speedMps,
      accelMps2: this.agentState.accelMps2 ?? 0,
      turnRateDegPerSec: this.agentState.turnRateDegPerSec,
      isBraking: this.agentState.locomotionState === 'brake',
      skeleton: this.rig?.skeletons[0] ?? null,
      actionContext: this.tmpActionContext,
    });
  }

  public getBallProxy(out?: BallActorProxy): BallActorProxy {
    const oneShot = this.animationController.getActiveOneShotState(this.tmpOneShotState);
    const proxy = out ?? {
      id: this.id,
      team: this.team,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      headingDeg: 0,
    };
    proxy.id = this.id;
    proxy.team = this.team;
    proxy.x = this.agentState.x;
    proxy.z = this.agentState.z;
    proxy.vx = this.agentState.vx;
    proxy.vz = this.agentState.vz;
    proxy.headingDeg = this.agentState.headingDeg;
    proxy.turnRateDegPerSec = this.agentState.turnRateDegPerSec;
    proxy.isShielding = this.agentState.isShielding;
    proxy.isIntercepting = this.agentState.isIntercepting;
    proxy.dribbleStyle = this.agentState.dribbleStyle ?? null;
    const animPhase = this.animationController.getActiveNormalizedTime();
    proxy.stridePhase = animPhase > 0 ? animPhase : this.fallbackStridePhase;
    proxy.activeAction = oneShot.state;
    proxy.strikeFoot = oneShot.foot;
    proxy.actionNormalizedTime = oneShot.normalizedTime;
    return proxy;
  }

  public getAgentState(): ActorAgentState {
    return this.agentState;
  }

  public getRig(): LoadedCharacterRig | null {
    return this.rig;
  }

  public getSummary(ballOwnerActorId: string | null): ActorSummarySnapshot {
    return {
      id: this.id,
      label: this.label,
      jerseyNumber: this.jerseyNumber,
      team: this.team,
      role: this.role,
      x: Number(this.agentState.x.toFixed(2)),
      z: Number(this.agentState.z.toFixed(2)),
      speedMps: Number(this.agentState.speedMps.toFixed(2)),
      headingDeg: Number(this.agentState.headingDeg.toFixed(1)),
      locomotionState: this.agentState.locomotionState,
      activeClipName: this.animationController.getState().activeClipName,
      hasBall: ballOwnerActorId === this.id,
      footIkActive: this.footIkSolver.getDiagnostics().solverStatus === 'active',
      reactionTag: this.awarenessState.reactionTag,
      headYawDeg: Number((this.awarenessState.headYawDeg + this.awarenessState.neckYawDeg).toFixed(1)),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubContact?.();
    this.unsubContact = null;
    this.footballMotionLayer.bindSkeleton(null);
    this.footIkSolver.bindSkeleton(null);
    this.animationController.dispose();
    this.badge?.dispose();
    this.badge = null;
    this.rig?.dispose();
    this.rig = null;
    if (!this.anchorNode.isDisposed()) {
      this.anchorNode.dispose();
    }
  }
}
