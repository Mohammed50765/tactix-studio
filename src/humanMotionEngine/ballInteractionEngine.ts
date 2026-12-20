import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Space } from '@babylonjs/core/Maths/math.axis';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import {
  applyFootballContactImpulse,
  BallActorProxy,
  createInitialBallState,
  PendingFootballContactAction,
  shouldExecuteContactAction,
  stepBallPhysics,
} from './ballPhysicsMath';
import { BALL_RADIUS_M } from './locomotionMath';
import { sanitizeSimulationDeltaSeconds } from './simulationTime';
import {
  BallStateSnapshot,
  FootballActionType,
  FootballOneShotState,
  GoalDimensionsSpec,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
} from './types';

/**
 * Pure per-tick angular rolling & Magnus spin calculation shared by live playback and export.
 * Guarantees zero NaN outputs even on zero-speed or degenerate inputs.
 */
export function computeBallSpinStep(
  state: BallStateSnapshot,
  dtSec: number
): {
  hasRoll: boolean;
  rollAxis: { x: number; y: number; z: number };
  rollRad: number;
  yawRad: number;
} {
  const dt = sanitizeSimulationDeltaSeconds(dtSec);
  const vx = Number.isFinite(state.vx) ? state.vx : 0;
  const vz = Number.isFinite(state.vz) ? state.vz : 0;
  const y = Number.isFinite(state.y) ? state.y : BALL_RADIUS_M;
  const spinY = Number.isFinite(state.spinY) ? state.spinY : 0;
  const speed = Math.hypot(vx, vz);

  if (dt <= 0) {
    return { hasRoll: false, rollAxis: { x: 1, y: 0, z: 0 }, rollRad: 0, yawRad: 0 };
  }

  const hasRoll = speed > 0.08;
  const angularScale = y > BALL_RADIUS_M + 0.08 ? 0.42 : 1.0;
  const rollRad = hasRoll ? (speed / BALL_RADIUS_M) * angularScale * dt : 0;
  const yawRad = Math.abs(spinY) > 0.05 ? spinY * dt : 0;

  return {
    hasRoll,
    rollAxis: hasRoll ? { x: vz / speed, y: 0, z: -vx / speed } : { x: 1, y: 0, z: 0 },
    rollRad: Number.isFinite(rollRad) ? rollRad : 0,
    yawRad: Number.isFinite(yawRad) ? yawRad : 0,
  };
}

const SCRIPTED_STRIKE_SAFETY_REACH_M = 1.35;

/**
 * Dedicated Football Ball Interaction Engine.
 * Decouples ball physics, possession state, and animation-synchronized contact moments
 * from individual player locomotion controllers so both single-player and multi-player
 * scenarios share one authoritative ball.
 */
export class BallInteractionEngine {
  private state: BallStateSnapshot = createInitialBallState();
  private pendingActions: PendingFootballContactAction[] = [];
  private nextActionSeq = 1;
  private goalDimensions?: GoalDimensionsSpec;
  private onDiagnosticWarning?: (message: string) => void;

  // Reusable scratch axis & buffers to avoid per-frame allocations
  private readonly spinAxis = new Vector3(1, 0, 0);
  private readonly upAxis = new Vector3(0, 1, 0);
  private readonly enrichedActorsBuffer: BallActorProxy[] = [];
  private readonly actorById = new Map<string, BallActorProxy>();
  private readonly pendingActionByActorId = new Map<string, PendingFootballContactAction>();

  public setDiagnosticLogger(logger?: (message: string) => void): void {
    this.onDiagnosticWarning = logger;
  }

  private doesActorClipMatchAction(
    actor: BallActorProxy | undefined,
    action: PendingFootballContactAction
  ): boolean {
    if (!actor) return false;
    // Preserve compatibility with lightweight synthetic BallActorProxy objects that omit activeAction.
    if (actor.activeAction === undefined) return true;
    if (action.animationState) return actor.activeAction === action.animationState;

    if (action.actionType === 'shoot' || action.actionType === 'clear') {
      return actor.activeAction === 'kick' || actor.activeAction === 'defender_clear';
    }
    if (action.actionType === 'pass') {
      return actor.activeAction === 'pass' || actor.activeAction === 'kick';
    }
    if (action.actionType === 'receive' || action.actionType === 'trap') {
      return actor.activeAction === 'receive' || actor.activeAction === 'goalkeeper_claim';
    }
    if (action.actionType === 'intercept') {
      return actor.activeAction === 'receive' ||
        actor.activeAction === 'defender_intercept' ||
        actor.activeAction === 'defender_tackle_left' ||
        actor.activeAction === 'defender_tackle_right';
    }
    if (action.actionType === 'deflect') {
      return actor.activeAction === 'goalkeeper_dive_left' ||
        actor.activeAction === 'goalkeeper_dive_right' ||
        actor.activeAction === 'goalkeeper_punch' ||
        actor.activeAction === 'defender_block';
    }
    return false;
  }

  private isScriptedContactWithinReach(
    actor: BallActorProxy | undefined,
    action: PendingFootballContactAction
  ): boolean {
    if (this.state.disallowCarry || this.state.fsmState === 'OUT_OF_BOUNDS' || this.state.fsmState === 'GOAL') {
      return false;
    }
    if (!actor) return false;
    // Preserve lightweight synthetic unit tests that omit activeAction on proxy objects
    if (actor.activeAction === undefined && !action.animationState) return true;

    const horizontalDistance = Math.hypot(this.state.x - actor.x, this.state.z - actor.z);

    if (action.animationState) {
      const maxDistance =
        action.actionType === 'header'
          ? 2.15
          : action.actionType === 'intercept'
            ? 1.15
            : action.actionType === 'receive'
              ? 2.1
              : 2.35;
      const maxHeight = action.actionType === 'header' ? 3.8 : 3.4;
      return horizontalDistance <= maxDistance && this.state.y <= maxHeight;
    }

    // Standard pass/shoot/clear/receive/intercept actions MUST have real ownership or close physical proximity
    // so the ball never vanishes from another player/corner and teleports to this actor's foot.
    if (action.actionType === 'pass' || action.actionType === 'shoot' || action.actionType === 'clear') {
      if (this.state.ownerActorId === actor.id) return true;
      return (
        horizontalDistance <= SCRIPTED_STRIKE_SAFETY_REACH_M &&
        this.state.y <= 2.4 &&
        this.state.ownerActorId === null
      );
    }
    if (action.actionType === 'receive' || action.actionType === 'trap') {
      if (this.state.ownerActorId === actor.id) return true;
      return horizontalDistance <= 1.85 && this.state.y <= 2.6;
    }
    if (action.actionType === 'intercept') {
      if (this.state.ownerActorId === actor.id) return true;
      return horizontalDistance <= 1.15 && this.state.y <= 2.2;
    }
    return true;
  }

  private syncShadowDisc(ballShadowDisc?: Mesh | null): void {
    if (!ballShadowDisc) return;
    ballShadowDisc.position.set(this.state.x, 0.014, this.state.z);
    const heightAboveGround = Math.max(0, this.state.y - BALL_RADIUS_M);
    const scale = Math.min(2.6, 1.0 + heightAboveGround * 0.22);
    ballShadowDisc.scaling.set(scale, scale, 1);
    const mat = ballShadowDisc.material as StandardMaterial | null;
    if (mat) {
      mat.alpha = Math.max(0.14, 0.56 * Math.exp(-heightAboveGround * 0.24));
    }
  }

  public reset(
    x = 0,
    z = -3.28,
    ownerActorId: string | null = 'player_1',
    ballNode?: TransformNode | null,
    ballShadowDisc?: Mesh | null
  ): void {
    this.state = createInitialBallState(x, z, ownerActorId);
    this.pendingActions = [];
    this.pendingActionByActorId.clear();
    this.actorById.clear();
    this.nextActionSeq = 1;
    if (ballNode) {
      ballNode.position.set(this.state.x, this.state.y, this.state.z);
      ballNode.rotation.set(0, 0, 0);
      if (ballNode.rotationQuaternion) {
        ballNode.rotationQuaternion.copyFrom(Quaternion.Identity());
      } else {
        ballNode.rotationQuaternion = Quaternion.Identity();
      }
    }
    this.syncShadowDisc(ballShadowDisc);
  }

  /**
   * Launches a real free/in-flight ball with position and velocity (used by interactive
   * Motion Lab drills such as Receive, Header, Tackle, Block, and Goalkeeper saves).
   */
  public launchBall(params: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    label: string;
    ballNode?: TransformNode | null;
    ballShadowDisc?: Mesh | null;
  }): void {
    this.state = {
      ...this.state,
      x: params.x,
      y: Math.max(BALL_RADIUS_M, params.y),
      z: params.z,
      vx: params.vx,
      vy: params.vy,
      vz: params.vz,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      possessionState: 'in-flight',
      fsmState: 'LOOSE',
      ownerActorId: null,
      keeperPossession: false,
      lastEventLabel: params.label,
      firstTouchCushionSec: 0,
      dribbleTouchCooldownSec: 0,
      heavyTouchRecoverySec: 0,
      intendedReceiverId: null,
      passArrivalTimeSec: undefined,
      passElapsedSec: 0,
      trapTimerSec: 0,
      trapDurationSec: 0,
      inGoalNet: false,
      goalScoredTeam: null,
      disallowCarry: false,
    };
    if (params.ballNode) {
      params.ballNode.position.set(this.state.x, this.state.y, this.state.z);
      if (params.ballNode.rotationQuaternion) {
        params.ballNode.rotationQuaternion.copyFrom(Quaternion.Identity());
      } else {
        params.ballNode.rotationQuaternion = Quaternion.Identity();
      }
    }
    this.syncShadowDisc(params.ballShadowDisc);
  }

  public setGoalDimensions(goalDims?: GoalDimensionsSpec): void {
    this.goalDimensions = goalDims;
  }

  public getPendingActionCount(): number {
    return this.pendingActions.length;
  }

  public getPendingActionForActor(actorId: string): PendingFootballContactAction | null {
    const action = this.pendingActionByActorId.get(actorId);
    return action && !action.executed ? action : null;
  }

  public queueContactAction(params: {
    actorId: string;
    actionType: FootballActionType;
    animationState?: FootballOneShotState;
    targetX?: number;
    targetZ?: number;
    targetActorId?: string | null;
    flightDurationSec?: number;
    powerMps?: number;
    loftMps?: number;
    curveSpin?: number;
    strikeFoot?: 'left' | 'right';
    contactNormalizedTime: number;
    fallbackDurationSec: number;
  }): PendingFootballContactAction {
    // One pending contact action per actor; replace it in-place without allocating a filtered array.
    const previous = this.pendingActionByActorId.get(params.actorId);
    if (previous) {
      const previousIndex = this.pendingActions.indexOf(previous);
      if (previousIndex >= 0) this.pendingActions.splice(previousIndex, 1);
    }
    const action: PendingFootballContactAction = {
      id: `act_${this.nextActionSeq++}`,
      actorId: params.actorId,
      actionType: params.actionType,
      animationState: params.animationState,
      targetX: params.targetX,
      targetZ: params.targetZ,
      targetActorId: params.targetActorId ?? null,
      flightDurationSec: params.flightDurationSec,
      powerMps: params.powerMps ?? (params.actionType === 'shoot' ? 21.0 : 13.5),
      loftMps: params.loftMps ?? (params.actionType === 'shoot' ? 3.8 : 0.7),
      curveSpin: params.curveSpin ?? 0,
      strikeFoot: params.strikeFoot,
      contactNormalizedTime: params.contactNormalizedTime,
      fallbackDurationSec: params.fallbackDurationSec,
      elapsedSec: 0,
      executed: false,
    };
    if (this.state.disallowCarry || this.state.fsmState === 'OUT_OF_BOUNDS' || this.state.fsmState === 'GOAL') {
      return {
        id: `noop_${this.nextActionSeq++}`,
        actorId: params.actorId,
        actionType: params.actionType,
        animationState: params.animationState,
        powerMps: 0,
        loftMps: 0,
        curveSpin: 0,
        contactNormalizedTime: params.contactNormalizedTime,
        fallbackDurationSec: params.fallbackDurationSec,
        elapsedSec: 0,
        executed: true,
      };
    }
    this.pendingActions.push(action);
    this.pendingActionByActorId.set(action.actorId, action);
    return action;
  }

  /**
   * Called directly by an actor's AnimationController when a registered contact-time marker fires.
   */
  public notifyAnimationContactEvent(
    actorId: string,
    actors: BallActorProxy[]
  ): boolean {
    if (this.state.disallowCarry || this.state.fsmState === 'OUT_OF_BOUNDS' || this.state.fsmState === 'GOAL') {
      return false;
    }
    const action = this.pendingActionByActorId.get(actorId);
    if (!action || action.executed) return false;
    const actor = actors.find((a) => a.id === actorId);
    if (!actor || !this.doesActorClipMatchAction(actor, action)) return false;
    if (!this.isScriptedContactWithinReach(actor, action)) return false;

    action.executed = true;
    this.state = applyFootballContactImpulse(this.state, actor, action);
    return true;
  }

  public step(
    dtSec: number,
    actors: BallActorProxy[],
    activeNormTimeByActor: Map<string, number>,
    ballNode: TransformNode | null,
    paused: boolean,
    onAutoReceive?: (actorId: string) => void,
    bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS,
    ballShadowDisc?: Mesh | null,
    goalDims?: GoalDimensionsSpec
  ): BallStateSnapshot {
    const dt = sanitizeSimulationDeltaSeconds(dtSec);
    if (!paused && dt > 0) {
      // Build reusable O(1) actor lookup once per simulation step (first match preserves Array.find semantics).
      this.actorById.clear();
      for (const actor of actors) {
        if (!this.actorById.has(actor.id)) this.actorById.set(actor.id, actor);
      }

      const isBallDead =
        Boolean(this.state.disallowCarry) ||
        this.state.fsmState === 'OUT_OF_BOUNDS' ||
        this.state.fsmState === 'GOAL';

      // Evaluate pending contact actions against each actor's matching active clip normalized time
      for (const action of this.pendingActions) {
        if (action.executed) continue;
        if (isBallDead) {
          this.onDiagnosticWarning?.(
            `Cancelled pending ${action.actionType} for ${action.actorId}: ball is dead (${this.state.fsmState}).`
          );
          action.executed = true;
          continue;
        }
        const actor = this.actorById.get(action.actorId);
        const isLiveStrikeAction =
          action.actionType === 'pass' ||
          action.actionType === 'shoot' ||
          action.actionType === 'clear';

        if (
          !isLiveStrikeAction &&
          action.animationState &&
          actor?.activeAction !== undefined &&
          actor.activeAction !== action.animationState
        ) {
          // A timed defensive action that has already left its one-shot window must never
          // teleport a ball that arrives late or apply an unrelated animation's contact.
          action.executed = true;
          continue;
        }

        const normTime = activeNormTimeByActor.get(action.actorId) ?? null;
        const clipMatchesAction = this.doesActorClipMatchAction(actor, action);
        const withinReach = this.isScriptedContactWithinReach(actor, action);

        if (!withinReach) {
          action.elapsedSec += dt;
          if (action.elapsedSec > action.fallbackDurationSec + 0.85) {
            if (isLiveStrikeAction) {
              this.onDiagnosticWarning?.(
                `Dropped pending ${action.actionType} for ${action.actorId}: out of reach (>${SCRIPTED_STRIKE_SAFETY_REACH_M.toFixed(2)}m) past fallback window.`
              );
            }
            action.executed = true;
          }
          continue;
        }

        if (shouldExecuteContactAction(action, normTime, dt, { clipMatchesAction })) {
          if (actor) {
            action.executed = true;
            this.state = applyFootballContactImpulse(this.state, actor, action);
          }
        } else {
          action.elapsedSec += dt;
        }
      }
      this.pendingActions = this.pendingActions.filter((a) => !a.executed);
      this.pendingActionByActorId.clear();
      for (const action of this.pendingActions) {
        this.pendingActionByActorId.set(action.actorId, action);
      }

      // Enrich actor proxies with any remaining pending windup target so the ball settles
      // smoothly into the striking foot pocket prior to release
      let physicsActors = actors;
      if (this.pendingActions.length > 0) {
        this.enrichedActorsBuffer.length = 0;
        for (const proxy of actors) {
          const pending = this.pendingActionByActorId.get(proxy.id);
          if (!pending) {
            this.enrichedActorsBuffer.push(proxy);
          } else {
            this.enrichedActorsBuffer.push({
              ...proxy,
              activeAction: pending.animationState ?? (
                pending.actionType === 'shoot' || pending.actionType === 'clear'
                  ? ('kick' as const)
                  : pending.actionType === 'pass'
                    ? ('pass' as const)
                    : ('receive' as const)
              ),
              strikeFoot: pending.strikeFoot ?? proxy.strikeFoot,
              pendingStrikeTargetX: pending.targetX,
              pendingStrikeTargetZ: pending.targetZ,
            });
          }
        }
        physicsActors = this.enrichedActorsBuffer;
      }

      const prevOwnerId = this.state.ownerActorId;
      // Step authoritative 3D ball physics with active pitch bounds and real goal dimensions
      this.state = stepBallPhysics(this.state, physicsActors, dt, bounds, goalDims ?? this.goalDimensions);
      if (this.state.disallowCarry || this.state.fsmState === 'OUT_OF_BOUNDS' || this.state.fsmState === 'GOAL') {
        if (this.pendingActions.length > 0) {
          for (const pending of this.pendingActions) {
            if (
              pending.actionType === 'pass' ||
              pending.actionType === 'shoot' ||
              pending.actionType === 'clear'
            ) {
              this.onDiagnosticWarning?.(
                `Cleared pending ${pending.actionType} for ${pending.actorId}: ball entered dead state (${this.state.fsmState}).`
              );
            }
          }
        }
        this.pendingActions.length = 0;
        this.pendingActionByActorId.clear();
      } else if (!prevOwnerId && this.state.ownerActorId && onAutoReceive) {
        onAutoReceive(this.state.ownerActorId);
      }
    }

    this.syncBallVisualTransform(ballNode, dt, !paused && dt > 0, ballShadowDisc);
    return this.state;
  }

  /**
   * Commits exact world position, physical rolling + Magnus spin rotation, and ground shadow disc.
   * Shared identically between live simulation steps and deterministic video export frame commits.
   */
  public syncBallVisualTransform(
    ballNode: TransformNode | null,
    dtSec: number,
    applySpin: boolean,
    ballShadowDisc?: Mesh | null
  ): void {
    if (ballNode) {
      const safeX = Number.isFinite(this.state.x) ? this.state.x : 0;
      const safeY = Number.isFinite(this.state.y) ? this.state.y : BALL_RADIUS_M;
      const safeZ = Number.isFinite(this.state.z) ? this.state.z : 0;
      ballNode.position.set(safeX, safeY, safeZ);
      if (applySpin) {
        const spin = computeBallSpinStep(this.state, dtSec);
        if (spin.hasRoll && spin.rollRad > 0) {
          this.spinAxis.set(spin.rollAxis.x, spin.rollAxis.y, spin.rollAxis.z);
          ballNode.rotate(this.spinAxis, spin.rollRad, Space.WORLD);
        }
        if (Math.abs(spin.yawRad) > 0) {
          ballNode.rotate(this.upAxis, spin.yawRad, Space.WORLD);
        }
      }
    }
    this.syncShadowDisc(ballShadowDisc);
  }

  public getCarrierId(): string | null {
    if (this.state.disallowCarry || this.state.fsmState === 'OUT_OF_BOUNDS' || this.state.fsmState === 'GOAL') {
      return null;
    }
    return this.state.ownerActorId;
  }

  public getState(): BallStateSnapshot {
    return this.state;
  }
}
