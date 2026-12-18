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
import { BallStateSnapshot, FootballActionType, FootballOneShotState, MAYDAN_3D_PITCH_BOUNDS, PitchZoneBounds } from './types';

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

  // Reusable scratch axis & buffers to avoid per-frame allocations
  private readonly spinAxis = new Vector3(1, 0, 0);
  private readonly upAxis = new Vector3(0, 1, 0);
  private readonly enrichedActorsBuffer: BallActorProxy[] = [];
  private readonly actorById = new Map<string, BallActorProxy>();
  private readonly pendingActionByActorId = new Map<string, PendingFootballContactAction>();

  private doesActorClipMatchAction(
    actor: BallActorProxy | undefined,
    action: PendingFootballContactAction
  ): boolean {
    if (!actor) return false;
    // Preserve compatibility with lightweight synthetic BallActorProxy objects that omit activeAction.
    if (actor.activeAction === undefined) return true;
    if (action.animationState) return actor.activeAction === action.animationState;

    if (action.actionType === 'shoot' || action.actionType === 'clear') {
      return actor.activeAction === 'kick';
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
    if (!action.animationState || !actor) return true;
    const horizontalDistance = Math.hypot(this.state.x - actor.x, this.state.z - actor.z);
    const maxDistance = action.actionType === 'receive' ? 2.1 : 2.25;
    return horizontalDistance <= maxDistance && this.state.y <= 3.4;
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
      powerMps: params.powerMps ?? (params.actionType === 'shoot' ? 21.0 : 13.5),
      loftMps: params.loftMps ?? (params.actionType === 'shoot' ? 3.8 : 0.7),
      curveSpin: params.curveSpin ?? 0,
      strikeFoot: params.strikeFoot,
      contactNormalizedTime: params.contactNormalizedTime,
      fallbackDurationSec: params.fallbackDurationSec,
      elapsedSec: 0,
      executed: false,
    };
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
    ballShadowDisc?: Mesh | null
  ): BallStateSnapshot {
    const dt = sanitizeSimulationDeltaSeconds(dtSec);
    if (!paused && dt > 0) {
      // Build reusable O(1) actor lookup once per simulation step (first match preserves Array.find semantics).
      this.actorById.clear();
      for (const actor of actors) {
        if (!this.actorById.has(actor.id)) this.actorById.set(actor.id, actor);
      }

      // Evaluate pending contact actions against each actor's matching active clip normalized time
      for (const action of this.pendingActions) {
        if (action.executed) continue;
        const actor = this.actorById.get(action.actorId);
        if (
          action.animationState &&
          actor?.activeAction !== undefined &&
          actor.activeAction !== action.animationState
        ) {
          // A timed defensive action that has already left its one-shot window must never
          // teleport a ball that arrives late or apply an unrelated animation's contact.
          action.executed = true;
          continue;
        }
        if (!this.isScriptedContactWithinReach(actor, action)) {
          action.elapsedSec += dt;
          if (action.elapsedSec > action.fallbackDurationSec + 0.85) action.executed = true;
          continue;
        }
        const normTime = activeNormTimeByActor.get(action.actorId) ?? null;
        const clipMatchesAction = this.doesActorClipMatchAction(actor, action);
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
      // Step authoritative 3D ball physics with active pitch bounds
      this.state = stepBallPhysics(this.state, physicsActors, dt, bounds);
      if (!prevOwnerId && this.state.ownerActorId && onAutoReceive) {
        onAutoReceive(this.state.ownerActorId);
      }
    }

    // Apply visual transform & full 3D rolling + Magnus spin to Babylon ball TransformNode in world space
    if (ballNode) {
      ballNode.position.set(this.state.x, this.state.y, this.state.z);
      const speed = Math.hypot(this.state.vx, this.state.vz);
      if (!paused && dt > 0) {
        if (speed > 0.08) {
          this.spinAxis.set(this.state.vz / speed, 0, -this.state.vx / speed);
          const angularScale = this.state.y > BALL_RADIUS_M + 0.08 ? 0.42 : 1.0;
          const angularRad = (speed / BALL_RADIUS_M) * angularScale * dt;
          ballNode.rotate(this.spinAxis, angularRad, Space.WORLD);
        }
        if (Math.abs(this.state.spinY) > 0.05) {
          ballNode.rotate(this.upAxis, this.state.spinY * dt, Space.WORLD);
        }
      }
    }

    this.syncShadowDisc(ballShadowDisc);
    return this.state;
  }

  public getState(): BallStateSnapshot {
    return this.state;
  }
}
