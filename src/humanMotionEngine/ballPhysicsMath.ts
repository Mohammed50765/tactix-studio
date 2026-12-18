import { resolveDribblePhysicsTuning, selectContextualDribbleStyle } from './dribbleMath';
import { BALL_RADIUS_M } from './locomotionMath';
import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';
import {
  BallStateSnapshot,
  DribbleStyle,
  FootballActionType,
  FootballOneShotState,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
} from './types';

export interface BallActorProxy {
  id: string;
  team: 'home' | 'away';
  x: number;
  z: number;
  vx: number;
  vz: number;
  headingDeg: number;
  turnRateDegPerSec?: number;
  isShielding?: boolean;
  isIntercepting?: boolean;
  dribbleStyle?: DribbleStyle | null;
  stridePhase?: number;
  activeAction?: FootballOneShotState | null;
  actionNormalizedTime?: number;
  strikeFoot?: 'left' | 'right';
  pendingStrikeTargetX?: number;
  pendingStrikeTargetZ?: number;
}

export interface PendingFootballContactAction {
  id: string;
  actorId: string;
  actionType: FootballActionType;
  animationState?: FootballOneShotState;
  targetX?: number;
  targetZ?: number;
  powerMps: number;
  loftMps: number;
  curveSpin: number;
  strikeFoot?: 'left' | 'right';
  contactNormalizedTime: number;
  fallbackDurationSec: number;
  elapsedSec: number;
  executed: boolean;
}

/**
 * Selects natural Left vs Right striking foot based on target/ball lateral side relative
 * to the player's facing vector (`rightVec = (cos(heading), -sin(heading))`).
 */
export function selectPreferredStrikeFoot(
  actorHeadingDeg: number,
  actorX: number,
  actorZ: number,
  targetX?: number,
  targetZ?: number,
  ballX?: number,
  ballZ?: number
): 'left' | 'right' {
  const rad = (actorHeadingDeg * Math.PI) / 180;
  const rightX = Math.cos(rad);
  const rightZ = -Math.sin(rad);

  if (targetX !== undefined && targetZ !== undefined) {
    const dx = targetX - actorX;
    const dz = targetZ - actorZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.2) {
      const lateralFrac = (dx * rightX + dz * rightZ) / dist;
      // Right-to-left angled passes/shots favor left foot when ball or target sits clearly left
      if (lateralFrac < -0.26) return 'left';
      if (lateralFrac > 0.26) return 'right';
    }
  }

  if (ballX !== undefined && ballZ !== undefined) {
    const bdx = ballX - actorX;
    const bdz = ballZ - actorZ;
    const lat = bdx * rightX + bdz * rightZ;
    if (lat < -0.11) return 'left';
  }
  return 'right';
}

export function createInitialBallState(
  x = 0,
  z = -3.28,
  ownerActorId: string | null = 'player_1'
): BallStateSnapshot {
  return {
    x,
    y: BALL_RADIUS_M,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    spinX: 0,
    spinY: 0,
    spinZ: 0,
    possessionState: ownerActorId ? 'controlled' : 'free',
    ownerActorId,
    keeperPossession: false,
    lastTouchActorId: ownerActorId,
    lastEventLabel: ownerActorId ? 'Ball at feet (controlled)' : 'Free ball',
    lastContactNormalizedTime: null,
    firstTouchCushionSec: 0,
    dribbleTouchCooldownSec: 0,
    heavyTouchRecoverySec: 0,
    activeDribbleStyle: null,
  };
}

/**
 * Closest point on 2D segment AB to point P, preventing fast passes from tunneling
 * past a receiver's foot plane between 60Hz simulation steps.
 */
export function closestPointOnSegment2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  px: number,
  pz: number
): { x: number; z: number; dist: number; t: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  const t = abLenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq)) : 0;
  const x = ax + abx * t;
  const z = az + abz * t;
  return { x, z, dist: Math.hypot(px - x, pz - z), t };
}

/**
 * Evaluates whether a queued animation-synchronized contact action should trigger
 * on this frame based on normalized animation time (never firing prematurely at t=0
 * unless contactNormalizedTime === 0).
 */
export function shouldExecuteContactAction(
  action: PendingFootballContactAction,
  activeClipNormalizedTime: number | null,
  dtSec: number,
  options?: { clipMatchesAction?: boolean }
): boolean {
  if (action.executed) return false;
  const dt = sanitizeSimulationDeltaSeconds(dtSec);
  if (dt === 0) return false;
  const nextElapsed = action.elapsedSec + dt;
  const clipMatchesAction = options?.clipMatchesAction ?? true;
  if (clipMatchesAction && activeClipNormalizedTime !== null) {
    if (activeClipNormalizedTime >= action.contactNormalizedTime) {
      return true;
    }
  }
  const fallbackContactSec = Math.max(0.08, action.contactNormalizedTime * action.fallbackDurationSec);
  return nextElapsed >= fallbackContactSec;
}

/**
 * Applies the physical ball impulse or velocity absorption at the exact foot-contact moment.
 */
export function applyFootballContactImpulse(
  ball: BallStateSnapshot,
  actor: BallActorProxy,
  action: PendingFootballContactAction
): BallStateSnapshot {
  const headingRad = (actor.headingDeg * Math.PI) / 180;
  let dirX = Math.sin(headingRad);
  let dirZ = Math.cos(headingRad);
  const hasExplicitTarget = action.targetX !== undefined && action.targetZ !== undefined;

  if (hasExplicitTarget) {
    const dx = action.targetX! - ball.x;
    const dz = action.targetZ! - ball.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      dirX = dx / dist;
      dirZ = dz / dist;
    }
  }

  const rightX = dirZ;
  const rightZ = -dirX;
  const footSign = (action.strikeFoot ?? actor.strikeFoot) === 'left' ? -1 : 1;
  const ballDx = ball.x - actor.x;
  const ballDz = ball.z - actor.z;
  const ballDist = Math.hypot(ballDx, ballDz);

  // Release/trap from the ball's actual foot-contact pocket (left or right boot) instead of teleporting across the actor
  let contactFootX = actor.x + dirX * 0.6 + rightX * (0.12 * footSign);
  let contactFootZ = actor.z + dirZ * 0.6 + rightZ * (0.12 * footSign);
  if (ballDist <= 1.25 && ballDist > 0.05) {
    const clampedR = Math.max(0.46, Math.min(0.84, ballDist));
    const ux = ballDx / ballDist;
    const uz = ballDz / ballDist;
    // Keep contact cleanly on the foot-contact side without popping the ball backward
    contactFootX = actor.x + ux * clampedR * 0.65 + (dirX * 0.58 + rightX * (0.12 * footSign)) * 0.35;
    contactFootZ = actor.z + uz * clampedR * 0.65 + (dirZ * 0.58 + rightZ * (0.12 * footSign)) * 0.35;
  }

  if (
    action.animationState === 'goalkeeper_claim' &&
    (action.actionType === 'receive' || action.actionType === 'trap')
  ) {
    // A secure goalkeeper catch is held between the hands at chest height, not trapped at the boots.
    const chestX = actor.x + dirX * 0.22;
    const chestZ = actor.z + dirZ * 0.22;
    return {
      ...ball,
      x: chestX,
      y: 1.42,
      z: chestZ,
      vx: actor.vx,
      vy: 0,
      vz: actor.vz,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      possessionState: 'controlled',
      ownerActorId: actor.id,
      keeperPossession: true,
      lastTouchActorId: actor.id,
      lastEventLabel: `Goalkeeper secure claim (${actor.id}) @${action.contactNormalizedTime.toFixed(2)}`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: 0,
      dribbleTouchCooldownSec: 0,
    };
  }

  if (action.actionType === 'header' || action.animationState === 'header') {
    const headX = actor.x + dirX * 0.34;
    const headZ = actor.z + dirZ * 0.34;
    const targetDx = hasExplicitTarget ? action.targetX! - headX : dirX;
    const targetDz = hasExplicitTarget ? action.targetZ! - headZ : dirZ;
    const targetLength = Math.hypot(targetDx, targetDz) || 1;
    const aimX = targetDx / targetLength;
    const aimZ = targetDz / targetLength;
    const speed = Math.max(5, Math.min(24, action.powerMps || 11.5));
    return {
      ...ball,
      x: headX,
      y: 1.92,
      z: headZ,
      vx: aimX * speed + actor.vx * 0.12,
      vy: Math.max(1.2, Math.min(8.5, action.loftMps || 4.2)),
      vz: aimZ * speed + actor.vz * 0.12,
      spinX: 0,
      spinY: action.curveSpin,
      spinZ: 0,
      possessionState: 'in-flight',
      ownerActorId: null,
      keeperPossession: false,
      lastTouchActorId: actor.id,
      lastEventLabel: `HEADER (${actor.id} @${action.contactNormalizedTime.toFixed(2)})`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: 0,
      dribbleTouchCooldownSec: 0,
    };
  }

  if (action.actionType === 'receive' || action.actionType === 'trap' || action.actionType === 'intercept') {
    // Cushion & redirect incoming ball velocity smoothly along the actor's opening stride
    const actorSpeed = Math.hypot(actor.vx, actor.vz);
    const openX = actorSpeed > 0.5 ? actor.vx / actorSpeed : dirX;
    const openZ = actorSpeed > 0.5 ? actor.vz / actorSpeed : dirZ;
    const touchRollSpeed = actorSpeed > 0.5 ? Math.min(2.2, actorSpeed * 0.55 + 0.65) : 0.55;

    return {
      ...ball,
      x: contactFootX,
      y: BALL_RADIUS_M,
      z: contactFootZ,
      vx: openX * touchRollSpeed + ball.vx * 0.12,
      vy: 0,
      vz: openZ * touchRollSpeed + ball.vz * 0.12,
      spinX: 0,
      spinY: ball.spinY * 0.18,
      spinZ: 0,
      possessionState: 'controlled',
      ownerActorId: actor.id,
      keeperPossession: false,
      lastTouchActorId: actor.id,
      lastEventLabel:
        action.actionType === 'intercept'
          ? `Interception (${actor.id}) @${action.contactNormalizedTime.toFixed(2)}`
          : `First-touch cushion (${actor.id}) @${action.contactNormalizedTime.toFixed(2)}`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: 0.26,
      dribbleTouchCooldownSec: 0.22,
    };
  }

  if (action.actionType === 'deflect') {
    // Scripted keeper parries/defender blocks may nominate a safe outlet, otherwise
    // preserve the natural goalkeeper-facing deflection direction.
    if (hasExplicitTarget) {
      const parryDx = action.targetX! - ball.x;
      const parryDz = action.targetZ! - ball.z;
      const parryDistance = Math.hypot(parryDx, parryDz);
      if (parryDistance > 0.05) {
        dirX = parryDx / parryDistance;
        dirZ = parryDz / parryDistance;
      }
    }
    const deflectPower = Math.max(3.2, Math.min(14, action.powerMps || 4.5));
    const deflectLift = action.loftMps > 0.5
      ? Math.max(0.45, Math.min(4.2, action.loftMps))
      : 1.0;
    const deflectedVx = -ball.vx * 0.45 + dirX * deflectPower;
    const deflectedVz = -ball.vz * 0.45 + dirZ * deflectPower;
    return {
      ...ball,
      vx: deflectedVx,
      vy: deflectLift,
      vz: deflectedVz,
      spinY: action.curveSpin,
      possessionState: 'in-flight',
      ownerActorId: null,
      keeperPossession: false,
      lastTouchActorId: actor.id,
      lastEventLabel: `Deflection (${actor.id})`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: 0,
      dribbleTouchCooldownSec: 0,
    };
  }

  // Pass, Shoot, or Clear: strike from actual foot-contact pocket with calibrated approach momentum
  const baseSpeed = Math.max(4.5, action.powerMps);
  const loft = Math.max(0, action.loftMps);

  // Re-aim from final contact foot position when an explicit target exists so passes stay pinpoint
  if (hasExplicitTarget) {
    const aimDx = action.targetX! - contactFootX;
    const aimDz = action.targetZ! - contactFootZ;
    const aimDist = Math.hypot(aimDx, aimDz);
    if (aimDist > 0.1) {
      dirX = aimDx / aimDist;
      dirZ = aimDz / aimDist;
    }
  }

  let releaseVx: number;
  let releaseVz: number;
  if (hasExplicitTarget) {
    // Inherit forward approach momentum along the strike line without slicing aimed passes wide
    const approachAlong = Math.max(-0.8, Math.min(3.0, actor.vx * dirX + actor.vz * dirZ));
    const effectiveSpeed = baseSpeed + approachAlong * 0.12;
    releaseVx = dirX * effectiveSpeed;
    releaseVz = dirZ * effectiveSpeed;
  } else {
    releaseVx = dirX * baseSpeed + actor.vx * 0.22;
    releaseVz = dirZ * baseSpeed + actor.vz * 0.22;
  }

  return {
    ...ball,
    x: contactFootX,
    y: BALL_RADIUS_M + (loft > 1.2 ? 0.05 : 0.01),
    z: contactFootZ,
    vx: releaseVx,
    vy: loft,
    vz: releaseVz,
    spinX: 0,
    spinY: action.curveSpin,
    spinZ: 0,
    possessionState: 'in-flight',
    ownerActorId: null,
    lastTouchActorId: actor.id,
    lastEventLabel: `${action.actionType.toUpperCase()} (${Math.hypot(releaseVx, releaseVz).toFixed(1)} m/s @${action.contactNormalizedTime.toFixed(2)})`,
    lastContactNormalizedTime: action.contactNormalizedTime,
    firstTouchCushionSec: 0,
    dribbleTouchCooldownSec: 0,
  };
}

/**
 * Steps 3D ball physics:
 * - Discrete stride-synchronized running dribbling with authentic turf roll between touches
 * - Striking-foot windup pocket settling prior to pass/shot release (zero teleportation)
 * - Swept anti-tunneling reception + cushioned directional first touch
 * - Gravity, turf rolling resistance, Magnus curve, shielding, bounce restitution, and pitch bounds
 */
export function stepBallPhysics(
  prev: BallStateSnapshot,
  actors: BallActorProxy[],
  dtSec: number,
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS
): BallStateSnapshot {
  // Invalid or zero elapsed time must never advance the authoritative ball state.
  const dt = sanitizeSimulationDeltaSeconds(dtSec, DEFAULT_MAX_SIMULATION_DELTA_SEC, 0);
  if (dt === 0) return prev;

  // Owned/controlled ball physics
  if (prev.ownerActorId) {
    const owner = actors.find((a) => a.id === prev.ownerActorId);
    if (owner) {
      const headingRad = (owner.headingDeg * Math.PI) / 180;
      const fwdX = Math.sin(headingRad);
      const fwdZ = Math.cos(headingRad);
      const rightX = Math.cos(headingRad);
      const rightZ = -Math.sin(headingRad);
      const ownerSpeed = Math.hypot(owner.vx, owner.vz);
      const speedFrac = Math.min(1, ownerSpeed / 8.4);

      const cushionRemaining = Math.max(0, (prev.firstTouchCushionSec ?? 0) - dt);
      const touchCooldown = Math.max(0, (prev.dribbleTouchCooldownSec ?? 0) - dt);

      // 1) Pre-contact windup pocket for queued pass / shoot so boot meets ball naturally with zero pop
      const isStrikeWindup =
        owner.activeAction === 'pass' || owner.activeAction === 'kick';

      // Keep a claimed ball attached to the goalkeeper's hands/chest while he repositions.
      // An explicit kick/pass/clear takes priority and releases it through normal strike windup.
      if (prev.keeperPossession && !isStrikeWindup) {
        return {
          ...prev,
          x: owner.x + fwdX * 0.22,
          y: 1.42,
          z: owner.z + fwdZ * 0.22,
          vx: owner.vx,
          vy: 0,
          vz: owner.vz,
          possessionState: 'controlled',
          firstTouchCushionSec: 0,
          dribbleTouchCooldownSec: 0,
        };
      }

      if (isStrikeWindup) {
        let strikeDirX = fwdX;
        let strikeDirZ = fwdZ;
        if (owner.pendingStrikeTargetX !== undefined && owner.pendingStrikeTargetZ !== undefined) {
          const tdx = owner.pendingStrikeTargetX - owner.x;
          const tdz = owner.pendingStrikeTargetZ - owner.z;
          const tDist = Math.hypot(tdx, tdz);
          if (tDist > 0.1) {
            strikeDirX = tdx / tDist;
            strikeDirZ = tdz / tDist;
          }
        }
        const strikeRightX = strikeDirZ;
        const strikeRightZ = -strikeDirX;
        const footSign = owner.strikeFoot === 'left' ? -1 : 1;
        const leadScale = Math.min(0.06, 0.045);
        const pocketX =
          owner.x + strikeDirX * 0.58 + strikeRightX * (0.13 * footSign) + owner.vx * leadScale;
        const pocketZ =
          owner.z + strikeDirZ * 0.58 + strikeRightZ * (0.13 * footSign) + owner.vz * leadScale;
        const windupLerp = 1 - Math.exp(-13.5 * dt);
        const nextX = prev.x + (pocketX - prev.x) * windupLerp;
        const nextZ = prev.z + (pocketZ - prev.z) * windupLerp;

        return {
          ...prev,
          x: nextX,
          y: BALL_RADIUS_M,
          z: nextZ,
          vx: (nextX - prev.x) / dt,
          vy: 0,
          vz: (nextZ - prev.z) / dt,
          possessionState: 'controlled',
          firstTouchCushionSec: 0,
          dribbleTouchCooldownSec: 0,
        };
      }

      // 2) Active first-touch cushion window: let the trapped ball genuinely roll & decelerate
      //    out of the boot into the player's opening stride instead of snapping magnetically!
      if ((prev.firstTouchCushionSec ?? 0) > 0 && !owner.isShielding) {
        let nextX = prev.x + prev.vx * dt;
        let nextZ = prev.z + prev.vz * dt;
        const cushionDrag = Math.exp(-2.35 * dt);
        let nextVx = prev.vx * cushionDrag;
        let nextVz = prev.vz * cushionDrag;

        // Keep cushioned ball safely outside torso clip radius and inside controllable first-touch zone
        const relX = nextX - owner.x;
        const relZ = nextZ - owner.z;
        const relDist = Math.hypot(relX, relZ);
        if (relDist < 0.44) {
          const ux = relDist > 0.01 ? relX / relDist : fwdX;
          const uz = relDist > 0.01 ? relZ / relDist : fwdZ;
          nextX = owner.x + ux * 0.44;
          nextZ = owner.z + uz * 0.44;
        } else if (relDist > 1.05) {
          const ux = relX / relDist;
          const uz = relZ / relDist;
          nextX = owner.x + ux * 1.05;
          nextZ = owner.z + uz * 1.05;
          nextVx = owner.vx * 0.85;
          nextVz = owner.vz * 0.85;
        }

        return {
          ...prev,
          x: nextX,
          y: BALL_RADIUS_M,
          z: nextZ,
          vx: nextVx,
          vy: 0,
          vz: nextVz,
          possessionState: 'controlled',
          firstTouchCushionSec: cushionRemaining,
          dribbleTouchCooldownSec: touchCooldown,
        };
      }

      // 3) Shielding or slow close-control footwork (ownerSpeed <= 0.85 m/s)
      if (owner.isShielding || ownerSpeed <= 0.85) {
        let targetX = owner.x + fwdX * 0.56 + rightX * (owner.isShielding ? 0 : 0.06);
        let targetZ = owner.z + fwdZ * 0.56 + rightZ * (owner.isShielding ? 0 : 0.06);

        if (owner.isShielding) {
          let nearestOpp: BallActorProxy | null = null;
          let minDist = 3.5;
          for (const a of actors) {
            if (a.team === owner.team) continue;
            const d = Math.hypot(a.x - owner.x, a.z - owner.z);
            if (d < minDist) {
              minDist = d;
              nearestOpp = a;
            }
          }
          if (nearestOpp) {
            const awayX = owner.x - nearestOpp.x;
            const awayZ = owner.z - nearestOpp.z;
            const awayLen = Math.hypot(awayX, awayZ);
            if (awayLen > 0.05) {
              targetX = owner.x + (awayX / awayLen) * 0.58;
              targetZ = owner.z + (awayZ / awayLen) * 0.58;
            }
          }
        }

        const closeLerp = 1 - Math.exp(-11.5 * dt);
        const nextX = prev.x + (targetX - prev.x) * closeLerp;
        const nextZ = prev.z + (targetZ - prev.z) * closeLerp;

        return {
          ...prev,
          x: nextX,
          y: BALL_RADIUS_M,
          z: nextZ,
          vx: (nextX - prev.x) / dt,
          vy: 0,
          vz: (nextZ - prev.z) / dt,
          possessionState: 'controlled',
          firstTouchCushionSec: 0,
          dribbleTouchCooldownSec: touchCooldown,
        };
      }

      // 4) Running / Jogging / Sprinting Dribbling:
      //    Free turf roll between discrete stride-synchronized boot touches (NEVER glued to feet!)
      let nextX = prev.x + prev.vx * dt;
      let nextZ = prev.z + prev.vz * dt;
      const turfDrag = Math.exp(-1.55 * dt);
      let nextVx = prev.vx * turfDrag;
      let nextVz = prev.vz * turfDrag;
      let nextCooldown = touchCooldown;
      let nextHeavyRecovery = Math.max(0, (prev.heavyTouchRecoverySec ?? 0) - dt);

      const relX = nextX - owner.x;
      const relZ = nextZ - owner.z;
      const forwardDist = relX * fwdX + relZ * fwdZ;
      const lateralDist = relX * rightX + relZ * rightZ;
      const distToOwner = Math.hypot(relX, relZ);

      // Evaluate nearest opponent distance & lateral side for smart reactive dribble cuts
      let nearestOppDistM = 99;
      let nearestOppLatSign = 1;
      for (const a of actors) {
        if (a.team === owner.team) continue;
        const d = Math.hypot(a.x - owner.x, a.z - owner.z);
        if (d < nearestOppDistM) {
          nearestOppDistM = d;
          const oppLat = (a.x - owner.x) * rightX + (a.z - owner.z) * rightZ;
          nearestOppLatSign = oppLat >= 0 ? 1 : -1;
        }
      }

      const activeStyle = selectContextualDribbleStyle({
        explicitStyle: owner.dribbleStyle,
        speedMps: ownerSpeed,
        turnRateDegPerSec: owner.turnRateDegPerSec ?? 0,
        isShielding: owner.isShielding,
        nearestOpponentDistM: nearestOppDistM,
      });

      const stridePhase = ((owner.stridePhase ?? 0) % 1 + 1) % 1;
      const rightFootTouchWindow = stridePhase >= 0.1 && stridePhase <= 0.28;
      const leftFootTouchWindow = stridePhase >= 0.6 && stridePhase <= 0.78;
      const inTouchWindow = rightFootTouchWindow || leftFootTouchWindow;

      const tuning = resolveDribblePhysicsTuning({
        style: activeStyle,
        ownerSpeedMps: ownerSpeed,
        turnRateDegPerSec: owner.turnRateDegPerSec ?? 0,
        stridePhase,
        forwardDistM: forwardDist,
        lateralDistM: lateralDist,
        nearestOpponentDistM: nearestOppDistM,
        nearestOpponentLatSign: nearestOppLatSign,
        activeRightSide: owner.x >= 0,
        rightFootTouchWindow,
        leftFootTouchWindow,
      });

      // Heavy-touch knock recovery: let the ball roll genuinely ahead until carrier catches back up
      if (nextHeavyRecovery > 0) {
        if (distToOwner < 0.78 && forwardDist > 0.35) {
          nextHeavyRecovery = 0;
        } else {
          // Allow runner to chase free-rolling ball up to heavy max leash
          if (distToOwner > tuning.maxLeashM) {
            const ux = relX / distToOwner;
            const uz = relZ / distToOwner;
            nextX = owner.x + ux * tuning.maxLeashM;
            nextZ = owner.z + uz * tuning.maxLeashM;
          }
          return {
            ...prev,
            x: Math.max(-bounds.halfWidthM, Math.min(bounds.halfWidthM, nextX)),
            y: BALL_RADIUS_M,
            z: Math.max(-bounds.halfLengthM, Math.min(bounds.halfLengthM, nextZ)),
            vx: nextVx,
            vy: 0,
            vz: nextVz,
            spinY: prev.spinY * Math.exp(-1.8 * dt),
            possessionState: 'controlled',
            firstTouchCushionSec: 0,
            dribbleTouchCooldownSec: nextCooldown,
            heavyTouchRecoverySec: nextHeavyRecovery,
            activeDribbleStyle: activeStyle,
            lastEventLabel: tuning.label,
          };
        }
      }

      // Lead cuts smoothly into turning direction (inside/outside boot touch)
      const turnRate = owner.turnRateDegPerSec ?? 0;
      const turnLeadDeg = Math.max(-28, Math.min(28, turnRate * 0.16));
      const leadRad = ((owner.headingDeg + turnLeadDeg) * Math.PI) / 180;
      const leadX = Math.sin(leadRad);
      const leadZ = Math.cos(leadRad);
      const isSharpCutOrPullback = Math.abs(turnRate) > 65;

      const minDribbleAhead = 0.44;
      const touchTriggerAhead = isSharpCutOrPullback ? 0.56 : tuning.touchTriggerAheadM;
      const needsStridePush =
        (nextCooldown <= 0 && inTouchWindow && forwardDist <= touchTriggerAhead) ||
        forwardDist < minDribbleAhead ||
        distToOwner < 0.42 ||
        distToOwner > Math.max(1.08, tuning.maxLeashM * 0.92) ||
        Math.abs(lateralDist - tuning.sideBiasM) > 0.42;

      let nextSpinY = prev.spinY * Math.exp(-2.0 * dt);

      if (needsStridePush) {
        const desiredAhead = isSharpCutOrPullback ? 0.52 : tuning.desiredAheadM;
        const aimX = owner.x + leadX * desiredAhead + rightX * tuning.sideBiasM;
        const aimZ = owner.z + leadZ * desiredAhead + rightZ * tuning.sideBiasM;
        const toAimX = aimX - nextX;
        const toAimZ = aimZ - nextZ;
        const toAimLen = Math.hypot(toAimX, toAimZ);

        // Blend runner lead direction with corrective pull toward the forward boot lane
        let pushDirX = leadX;
        let pushDirZ = leadZ;
        if (toAimLen > 0.08) {
          const corrWeight = Math.min(isSharpCutOrPullback ? 0.72 : 0.58, toAimLen * 0.7);
          pushDirX = leadX * (1 - corrWeight) + (toAimX / toAimLen) * corrWeight;
          pushDirZ = leadZ * (1 - corrWeight) + (toAimZ / toAimLen) * corrWeight;
          const pLen = Math.hypot(pushDirX, pushDirZ);
          if (pLen > 1e-4) {
            pushDirX /= pLen;
            pushDirZ /= pLen;
          }
        }

        const pushSpeed = isSharpCutOrPullback
          ? ownerSpeed * 1.06 + 0.34
          : ownerSpeed * tuning.pushMultiplier + tuning.pushAdditiveMps;
        nextVx = pushDirX * pushSpeed;
        nextVz = pushDirZ * pushSpeed;
        nextSpinY = tuning.curveSpin;
        nextCooldown = isSharpCutOrPullback ? 0.17 : tuning.cooldownSec;
        if (tuning.isHeavyKnock) {
          nextHeavyRecovery = tuning.heavyTouchRecoverySec;
        }
      }

      // Physical anti-clipping (ball never passes inside runner's shins) & max control leash during sharp cuts
      const postRelX = nextX - owner.x;
      const postRelZ = nextZ - owner.z;
      const postDist = Math.hypot(postRelX, postRelZ);
      if (postDist < 0.41) {
        nextX = owner.x + leadX * 0.45 + rightX * tuning.sideBiasM * 0.5;
        nextZ = owner.z + leadZ * 0.45 + rightZ * tuning.sideBiasM * 0.5;
      } else if (postDist > tuning.maxLeashM) {
        const ux = postRelX / postDist;
        const uz = postRelZ / postDist;
        nextX = owner.x + ux * tuning.maxLeashM;
        nextZ = owner.z + uz * tuning.maxLeashM;
      }

      return {
        ...prev,
        x: Math.max(-bounds.halfWidthM, Math.min(bounds.halfWidthM, nextX)),
        y: BALL_RADIUS_M,
        z: Math.max(-bounds.halfLengthM, Math.min(bounds.halfLengthM, nextZ)),
        vx: nextVx,
        vy: 0,
        vz: nextVz,
        spinY: nextSpinY,
        possessionState: 'controlled',
        firstTouchCushionSec: 0,
        dribbleTouchCooldownSec: nextCooldown,
        heavyTouchRecoverySec: nextHeavyRecovery,
        activeDribbleStyle: activeStyle,
        lastEventLabel: tuning.label,
      };
    }
  }

  // Free / In-Flight ballistic + turf rolling physics
  const prevX = prev.x;
  const prevZ = prev.z;
  let { x, y, z, vx, vy, vz, spinY } = prev;

  // Magnus lateral curve force when spinning through air
  if (Math.abs(spinY) > 0.05) {
    const horizSpeed = Math.hypot(vx, vz);
    if (horizSpeed > 1.0) {
      const perpX = -vz / horizSpeed;
      const perpZ = vx / horizSpeed;
      const magnusAccel = spinY * horizSpeed * 0.045;
      vx += perpX * magnusAccel * dt;
      vz += perpZ * magnusAccel * dt;
      spinY *= Math.exp(-0.65 * dt);
    }
  }

  // Integrate position & gravity
  x += vx * dt;
  z += vz * dt;
  y += vy * dt;
  vy -= 9.81 * dt;

  // Ground contact, bounce restitution & turf drag
  if (y <= BALL_RADIUS_M) {
    y = BALL_RADIUS_M;
    vy = Math.abs(vy) > 0.85 ? -vy * 0.5 : 0;
    const turfDrag = Math.exp(-1.55 * dt);
    vx *= turfDrag;
    vz *= turfDrag;
    spinY *= Math.exp(-2.2 * dt);
  } else {
    // Aerodynamic air drag
    const airDrag = Math.exp(-0.22 * dt);
    vx *= airDrag;
    vz *= airDrag;
  }

  // Pitch boundary & Goal Net restitution
  const goalHalfWidthM = Math.min(3.1, Math.max(1.9, bounds.halfWidthM * 0.155));
  const inGoalMouth = Math.abs(x) <= goalHalfWidthM && y <= 2.22;
  if (x > bounds.halfWidthM) {
    x = bounds.halfWidthM;
    vx = -Math.abs(vx) * 0.62;
  } else if (x < -bounds.halfWidthM) {
    x = -bounds.halfWidthM;
    vx = Math.abs(vx) * 0.62;
  }
  const netDampZ = Math.exp(-10.5 * dt);
  const netDampX = Math.exp(-23.0 * dt);
  const netDampY = Math.exp(-47.0 * dt);
  if (z > bounds.halfLengthM) {
    if (inGoalMouth) {
      if (z >= bounds.halfLengthM + 0.85) {
        z = bounds.halfLengthM + 0.85;
        vz = -Math.abs(vz) * 0.14;
      } else {
        vz *= netDampZ;
      }
      vx *= netDampX;
      vy *= netDampY;
    } else {
      z = bounds.halfLengthM;
      vz = -Math.abs(vz) * 0.62;
    }
  } else if (z < -bounds.halfLengthM) {
    if (inGoalMouth) {
      if (z <= -bounds.halfLengthM - 0.85) {
        z = -bounds.halfLengthM - 0.85;
        vz = Math.abs(vz) * 0.14;
      } else {
        vz *= netDampZ;
      }
      vx *= netDampX;
      vy *= netDampY;
    } else {
      z = -bounds.halfLengthM;
      vz = Math.abs(vz) * 0.62;
    }
  }

  const speed = Math.hypot(vx, vz);
  let ownerActorId: string | null = null;
  let possessionState: BallStateSnapshot['possessionState'] =
    speed > 0.35 || y > BALL_RADIUS_M + 0.05 ? 'in-flight' : 'free';
  let lastTouchActorId = prev.lastTouchActorId;
  let lastEventLabel = prev.lastEventLabel;
  let firstTouchCushionSec = 0;
  let dribbleTouchCooldownSec = 0;

  // Swept anti-tunneling reception / interception check (ground passes & aerial lofted traps up to y < 1.55m)
  if (y < 1.55) {
    let bestReceiver: {
      actor: BallActorProxy;
      contactX: number;
      contactZ: number;
      dist: number;
    } | null = null;

    for (const actor of actors) {
      const isRecentPasser = actor.id === prev.lastTouchActorId && speed > 4.0;
      if (isRecentPasser) continue;

      const swept = closestPointOnSegment2D(prevX, prevZ, x, z, actor.x, actor.z);
      const maxControllableSpeed =
        actor.isIntercepting || actor.activeAction === 'receive'
          ? 22.0
          : y < 0.45
            ? 17.0
            : 15.0;
      if (swept.dist < 0.92 && speed <= maxControllableSpeed) {
        if (!bestReceiver || swept.dist < bestReceiver.dist) {
          bestReceiver = {
            actor,
            contactX: swept.x,
            contactZ: swept.z,
            dist: swept.dist,
          };
        }
      }
    }

    if (bestReceiver) {
      const { actor, contactX, contactZ } = bestReceiver;
      // Place contact strictly on the receiving foot/thigh plane (preventing ball from passing through torso)
      const cDx = contactX - actor.x;
      const cDz = contactZ - actor.z;
      const cDist = Math.hypot(cDx, cDz);
      const headingRad = (actor.headingDeg * Math.PI) / 180;
      const fwdX = Math.sin(headingRad);
      const fwdZ = Math.cos(headingRad);
      const clampedContactR = Math.max(0.46, Math.min(0.82, cDist > 0.05 ? cDist : 0.58));
      const ux = cDist > 0.05 ? cDx / cDist : fwdX;
      const uz = cDist > 0.05 ? cDz / cDist : fwdZ;
      const wasAerial = y > 0.48;

      x = actor.x + ux * clampedContactR;
      z = actor.z + uz * clampedContactR;
      y = BALL_RADIUS_M;

      // Cushioned directional first touch: absorb incoming velocity smoothly into the receiver's opening stride
      const actorSpeed = Math.hypot(actor.vx, actor.vz);
      const openX = actorSpeed > 0.5 ? actor.vx / actorSpeed : fwdX;
      const openZ = actorSpeed > 0.5 ? actor.vz / actorSpeed : fwdZ;
      const cushionTouchSpeed = actor.isIntercepting
        ? 0.55
        : actorSpeed > 0.5
          ? Math.min(2.4, actorSpeed * 0.62 + 0.65)
          : 0.72;

      vx = openX * cushionTouchSpeed + vx * (wasAerial ? 0.08 : 0.14);
      vy = 0;
      vz = openZ * cushionTouchSpeed + vz * (wasAerial ? 0.08 : 0.14);
      spinY *= 0.2;

      ownerActorId = actor.id;
      possessionState = 'controlled';
      lastTouchActorId = actor.id;
      firstTouchCushionSec = wasAerial ? 0.34 : 0.28;
      dribbleTouchCooldownSec = 0.22;
      lastEventLabel = actor.isIntercepting
        ? `Intercepted by ${actor.id}`
        : wasAerial
          ? `Aerial first-touch cushion (${actor.id})`
          : `First-touch control (${actor.id})`;
    }
  }

  return {
    ...prev,
    x,
    y,
    z,
    vx,
    vy,
    vz,
    spinY,
    possessionState,
    ownerActorId,
    lastTouchActorId,
    lastEventLabel,
    firstTouchCushionSec,
    dribbleTouchCooldownSec,
  };
}
