import { resolveDribblePhysicsTuning, selectContextualDribbleStyle } from './dribbleMath';
import { BALL_RADIUS_M } from './locomotionMath';
import { solveDragCompensatedSpeed } from './passingMath';
import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';
import { getGoalMouthBounds } from './stadiumSpec';
import {
  BallFsmState,
  BallStateSnapshot,
  DribbleStyle,
  FootballActionType,
  FootballOneShotState,
  GoalDimensionsSpec,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
  TeamSide,
} from './types';

export const CARRIED_MIN_AHEAD_M = 0.42;
export const CARRIED_MAX_DISTANCE_M = 0.64;
export const TRAP_DEFAULT_DURATION_SEC = 0.22;
export const TRAP_AERIAL_DURATION_SEC = 0.24;
export const GK_SAVE_MAX_SPEED_MPS = 17.8;
export const GK_SAVE_R2_MAX_SPEED_MPS = 15.0;
export const GK_DIVE_REACH_M = 1.65;
export const KICK_WINDUP_LEAD_SEC = 0.22;

export interface GoalkeeperShotOutcomeResult {
  outcome: 'save' | 'goal-power' | 'goal-finesse';
  saveableSpeedLimitMps: number;
  isCurvedR2: boolean;
  withinReach: boolean;
}

/**
 * Pure physics classifier predicting whether an active diving goalkeeper saves a shot
 * or concedes to a high-power drive or R2/finesse curved strike.
 */
export function evaluateGoalkeeperShotOutcome(params: {
  shotSpeedMps: number;
  curveSpin: number;
  distanceFromKeeperM: number;
  ballHeightM: number;
}): GoalkeeperShotOutcomeResult {
  const isCurvedR2 = Math.abs(params.curveSpin) >= 2.8;
  const saveableSpeedLimitMps = isCurvedR2 ? GK_SAVE_R2_MAX_SPEED_MPS : GK_SAVE_MAX_SPEED_MPS;
  const withinReach = params.distanceFromKeeperM <= GK_DIVE_REACH_M && params.ballHeightM <= 2.4;

  if (withinReach && params.shotSpeedMps <= saveableSpeedLimitMps) {
    return { outcome: 'save', saveableSpeedLimitMps, isCurvedR2, withinReach };
  }
  return {
    outcome: isCurvedR2 ? 'goal-finesse' : 'goal-power',
    saveableSpeedLimitMps,
    isCurvedR2,
    withinReach,
  };
}


export type GoalkeeperSaveAction = 'catch' | 'punch' | 'dive' | 'parry' | 'tip';

export interface GoalkeeperSaveDecision {
  action: GoalkeeperSaveAction;
  side: 'left' | 'right' | 'center';
  heightBand: 'low' | 'mid' | 'high';
  projectedX: number;
  projectedY: number;
  timeToGoalSec: number;
  shotSpeedMps: number;
  distanceToBallM: number;
}

/**
 * Selects a conservative goalkeeper response from the incoming shot trajectory.
 * This is a deterministic tactical classifier, not a learned keeper or a full 1v1 AI.
 */
export function resolveGoalkeeperSaveDecision(params: {
  keeperX: number;
  keeperZ: number;
  headingDeg: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballVz: number;
  goalLineZ: number;
  goalHeightM?: number;
}): GoalkeeperSaveDecision {
  const values = [
    params.keeperX, params.keeperZ, params.headingDeg,
    params.ballX, params.ballY, params.ballZ,
    params.ballVx, params.ballVy, params.ballVz, params.goalLineZ,
  ];
  if (!values.every(Number.isFinite)) {
    return {
      action: 'dive',
      side: 'right',
      heightBand: 'mid',
      projectedX: Number.isFinite(params.ballX) ? params.ballX : 0,
      projectedY: BALL_RADIUS_M,
      timeToGoalSec: 0,
      shotSpeedMps: 0,
      distanceToBallM: Infinity,
    };
  }

  const shotSpeedMps = Math.hypot(params.ballVx, params.ballVz);
  const rawTimeToGoal =
    Math.abs(params.ballVz) > 0.1
      ? (params.goalLineZ - params.ballZ) / params.ballVz
      : 0;
  const timeToGoalSec =
    rawTimeToGoal > 0 && rawTimeToGoal <= 2.4
      ? rawTimeToGoal
      : 0;
  const projectedX = params.ballX + params.ballVx * timeToGoalSec;
  const projectedY = Math.max(
    BALL_RADIUS_M,
    params.ballY + params.ballVy * timeToGoalSec -
      0.5 * 9.81 * timeToGoalSec * timeToGoalSec
  );

  const headingRad = (params.headingDeg * Math.PI) / 180;
  const rightX = Math.cos(headingRad);
  const rightZ = -Math.sin(headingRad);
  const lateral = (projectedX - params.keeperX) * rightX +
    (params.goalLineZ - params.keeperZ) * rightZ;
  const side: GoalkeeperSaveDecision['side'] =
    lateral < -0.35 ? 'left' : lateral > 0.35 ? 'right' : 'center';
  const goalHeightM = Number.isFinite(params.goalHeightM)
    ? Math.max(1.0, params.goalHeightM ?? 2.2)
    : 2.2;
  const heightBand: GoalkeeperSaveDecision['heightBand'] =
    projectedY <= 0.62 ? 'low' :
    projectedY >= goalHeightM * 0.74 ? 'high' : 'mid';
  const distanceToBallM = Math.hypot(
    params.ballX - params.keeperX,
    params.ballZ - params.keeperZ
  );

  let action: GoalkeeperSaveAction = 'dive';
  if (
    side === 'center' &&
    distanceToBallM <= 1.35 &&
    shotSpeedMps <= 11.5 &&
    projectedY <= 1.75
  ) {
    action = 'catch';
  } else if (side === 'center' && shotSpeedMps >= 15.5) {
    action = 'punch';
  } else if (heightBand === 'high' && side !== 'center' && Math.abs(lateral) >= 0.75) {
    action = 'tip';
  } else if (side !== 'center' && heightBand !== 'high' && shotSpeedMps >= 13.5) {
    action = 'parry';
  }

  return {
    action,
    side,
    heightBand,
    projectedX: Number(projectedX.toFixed(3)),
    projectedY: Number(projectedY.toFixed(3)),
    timeToGoalSec: Number(timeToGoalSec.toFixed(3)),
    shotSpeedMps: Number(shotSpeedMps.toFixed(2)),
    distanceToBallM: Number(distanceToBallM.toFixed(3)),
  };
}

/**
 * Maps the goalkeeper's deterministic shot-plane decision to a distinct procedural one-shot.
 * Mid-height dives keep legacy states; low/high dives, parries and top-corner tips have
 * their own states so the pose and rebound logic can distinguish them.
 */
export function resolveGoalkeeperSaveOneShotState(
  decision: GoalkeeperSaveDecision
): FootballOneShotState {
  if (decision.action === 'catch') return 'goalkeeper_claim';
  if (decision.action === 'punch') return 'goalkeeper_punch';
  if (decision.action === 'tip') {
    return decision.side === 'left' ? 'goalkeeper_tip_over_left' : 'goalkeeper_tip_over_right';
  }
  if (decision.action === 'parry') {
    return decision.side === 'left' ? 'goalkeeper_parry_left' : 'goalkeeper_parry_right';
  }

  const side = decision.side === 'left' ? 'left' : 'right';
  if (decision.heightBand === 'low') {
    return side === 'left' ? 'goalkeeper_dive_left_low' : 'goalkeeper_dive_right_low';
  }
  if (decision.heightBand === 'high') {
    return side === 'left' ? 'goalkeeper_dive_left_high' : 'goalkeeper_dive_right_high';
  }
  return side === 'left' ? 'goalkeeper_dive_left' : 'goalkeeper_dive_right';
}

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
  targetActorId?: string | null;
  flightDurationSec?: number;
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

/**
 * Predicts the goalkeeper's dive side from the ball's projected goal-plane crossing.
 * Falls back to the current ball position when no valid incoming trajectory is available.
 */
export function resolveGoalkeeperDiveSide(params: {
  keeperX: number;
  keeperZ: number;
  headingDeg: number;
  ballX: number;
  ballZ: number;
  ballVx: number;
  ballVz: number;
  goalLineZ: number;
  maxPredictionSec?: number;
}): 'left' | 'right' {
  const values = [
    params.keeperX, params.keeperZ, params.headingDeg,
    params.ballX, params.ballZ, params.ballVx, params.ballVz, params.goalLineZ,
  ];
  if (!values.every(Number.isFinite)) return 'right';

  let targetX = params.ballX;
  let targetZ = params.ballZ;
  const maxPredictionSec = Number.isFinite(params.maxPredictionSec)
    ? Math.max(0.05, Math.min(3, params.maxPredictionSec ?? 2.4))
    : 2.4;

  if (Math.abs(params.ballVz) > 0.1) {
    const timeToGoalLine = (params.goalLineZ - params.ballZ) / params.ballVz;
    if (timeToGoalLine > 0 && timeToGoalLine <= maxPredictionSec) {
      targetX = params.ballX + params.ballVx * timeToGoalLine;
      targetZ = params.goalLineZ;
    }
  }

  const headingRad = (params.headingDeg * Math.PI) / 180;
  const rightX = Math.cos(headingRad);
  const rightZ = -Math.sin(headingRad);
  const lateral = (targetX - params.keeperX) * rightX +
    (targetZ - params.keeperZ) * rightZ;
  return lateral < 0 ? 'left' : 'right';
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
    fsmState: ownerActorId ? 'CARRIED' : 'LOOSE',
    ownerActorId,
    keeperPossession: false,
    lastTouchActorId: ownerActorId,
    lastEventLabel: ownerActorId ? 'Ball at feet (controlled)' : 'Free ball',
    lastContactNormalizedTime: null,
    firstTouchCushionSec: 0,
    dribbleTouchCooldownSec: 0,
    heavyTouchRecoverySec: 0,
    activeDribbleStyle: null,
    intendedReceiverId: null,
    passStartX: undefined,
    passStartZ: undefined,
    passTargetX: undefined,
    passTargetZ: undefined,
    passArrivalTimeSec: undefined,
    passElapsedSec: 0,
    trapTimerSec: 0,
    trapDurationSec: 0,
    goalScoredTeam: null,
    inGoalNet: false,
    disallowCarry: false,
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
  if (action.contactNormalizedTime <= 0) {
    return true;
  }
  const fallbackContactSec = Math.max(0.08, action.contactNormalizedTime * action.fallbackDurationSec);
  return nextElapsed >= fallbackContactSec;
}

function clampBallToOwnerRadius(
  x: number,
  z: number,
  ownerX: number,
  ownerZ: number,
  fwdX: number,
  fwdZ: number,
  minR = CARRIED_MIN_AHEAD_M,
  maxR = CARRIED_MAX_DISTANCE_M
): { x: number; z: number } {
  const rx = x - ownerX;
  const rz = z - ownerZ;
  const dist = Math.hypot(rx, rz);
  if (dist < 1e-4) {
    return { x: ownerX + fwdX * 0.48, z: ownerZ + fwdZ * 0.48 };
  }
  if (dist < minR) {
    const ux = rx / dist;
    const uz = rz / dist;
    return { x: ownerX + ux * minR, z: ownerZ + uz * minR };
  }
  if (dist > maxR) {
    const ux = rx / dist;
    const uz = rz / dist;
    return { x: ownerX + ux * maxR, z: ownerZ + uz * maxR };
  }
  return { x, z };
}

/**
 * Applies the physical ball impulse or velocity absorption at the exact foot-contact moment.
 */
export function applyFootballContactImpulse(
  ball: BallStateSnapshot,
  actor: BallActorProxy,
  action: PendingFootballContactAction
): BallStateSnapshot {
  if (ball.disallowCarry || ball.fsmState === 'OUT_OF_BOUNDS' || ball.fsmState === 'GOAL') {
    return ball;
  }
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

  // Release/trap from the tight foot-contact pocket (<= 0.62m from actor center)
  let contactFootX = actor.x + dirX * 0.54 + rightX * (0.10 * footSign);
  let contactFootZ = actor.z + dirZ * 0.54 + rightZ * (0.10 * footSign);
  if (ballDist <= 1.25 && ballDist > 0.05) {
    const clampedR = Math.max(0.45, Math.min(0.60, ballDist));
    const ux = ballDx / ballDist;
    const uz = ballDz / ballDist;
    contactFootX = actor.x + ux * clampedR * 0.6 + (dirX * 0.52 + rightX * (0.09 * footSign)) * 0.4;
    contactFootZ = actor.z + uz * clampedR * 0.6 + (dirZ * 0.52 + rightZ * (0.09 * footSign)) * 0.4;
    const clampedFoot = clampBallToOwnerRadius(contactFootX, contactFootZ, actor.x, actor.z, dirX, dirZ, 0.44, 0.62);
    contactFootX = clampedFoot.x;
    contactFootZ = clampedFoot.z;
  }

  if (
    action.animationState === 'goalkeeper_claim' &&
    (action.actionType === 'receive' || action.actionType === 'trap')
  ) {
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
      fsmState: 'CARRIED',
      ownerActorId: actor.id,
      keeperPossession: true,
      lastTouchActorId: actor.id,
      lastEventLabel: `Goalkeeper secure claim (${actor.id}) @${action.contactNormalizedTime.toFixed(2)}`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: 0,
      dribbleTouchCooldownSec: 0,
      intendedReceiverId: null,
      passArrivalTimeSec: undefined,
      passElapsedSec: 0,
      trapTimerSec: 0,
      trapDurationSec: 0,
      inGoalNet: false,
      goalScoredTeam: null,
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
      fsmState: 'LOOSE',
      ownerActorId: null,
      keeperPossession: false,
      lastTouchActorId: actor.id,
      lastEventLabel: `HEADER (${actor.id} @${action.contactNormalizedTime.toFixed(2)})`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: 0,
      dribbleTouchCooldownSec: 0,
      intendedReceiverId: action.targetActorId ?? null,
      passElapsedSec: 0,
      trapTimerSec: 0,
      trapDurationSec: 0,
      inGoalNet: false,
      goalScoredTeam: null,
    };
  }

  if (action.actionType === 'receive' || action.actionType === 'trap' || action.actionType === 'intercept') {
    const actorSpeed = Math.hypot(actor.vx, actor.vz);
    const openX = actorSpeed > 0.5 ? actor.vx / actorSpeed : dirX;
    const openZ = actorSpeed > 0.5 ? actor.vz / actorSpeed : dirZ;
    const touchRollSpeed = actorSpeed > 0.5 ? Math.min(1.6, actorSpeed * 0.45 + 0.3) : 0.35;

    const toFootX = contactFootX - ball.x;
    const toFootZ = contactFootZ - ball.z;
    const toFootDist = Math.hypot(toFootX, toFootZ);
    const maxShift = 0.45;
    const nextX = toFootDist > maxShift ? ball.x + (toFootX / toFootDist) * maxShift : contactFootX;
    const nextZ = toFootDist > maxShift ? ball.z + (toFootZ / toFootDist) * maxShift : contactFootZ;

    return {
      ...ball,
      x: nextX,
      y: BALL_RADIUS_M,
      z: nextZ,
      vx: openX * touchRollSpeed + ball.vx * 0.08,
      vy: 0,
      vz: openZ * touchRollSpeed + ball.vz * 0.08,
      spinX: 0,
      spinY: ball.spinY * 0.15,
      spinZ: 0,
      possessionState: 'controlled',
      fsmState: 'TRAPPING',
      ownerActorId: actor.id,
      keeperPossession: false,
      lastTouchActorId: actor.id,
      lastEventLabel:
        action.actionType === 'intercept'
          ? `Interception (${actor.id}) @${action.contactNormalizedTime.toFixed(2)}`
          : `First-touch cushion (${actor.id}) @${action.contactNormalizedTime.toFixed(2)}`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: TRAP_DEFAULT_DURATION_SEC,
      dribbleTouchCooldownSec: 0.22,
      intendedReceiverId: null,
      passArrivalTimeSec: undefined,
      passElapsedSec: 0,
      trapTimerSec: TRAP_DEFAULT_DURATION_SEC,
      trapDurationSec: TRAP_DEFAULT_DURATION_SEC,
      inGoalNet: false,
      goalScoredTeam: null,
    };
  }

  if (action.actionType === 'deflect') {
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
      fsmState: 'LOOSE',
      ownerActorId: null,
      keeperPossession: false,
      lastTouchActorId: actor.id,
      lastEventLabel: `Deflection (${actor.id})`,
      lastContactNormalizedTime: action.contactNormalizedTime,
      firstTouchCushionSec: 0,
      dribbleTouchCooldownSec: 0,
      intendedReceiverId: null,
      passArrivalTimeSec: undefined,
      passElapsedSec: 0,
      trapTimerSec: 0,
      trapDurationSec: 0,
      inGoalNet: false,
      goalScoredTeam: null,
    };
  }

  // Pass, Shoot, or Clear: strike from actual foot-contact pocket with exact aimed launch speed
  const baseSpeed = Math.max(4.5, action.powerMps);
  const loft = Math.max(0, action.loftMps);

  let aimDist = 0;
  if (hasExplicitTarget) {
    const aimDx = action.targetX! - contactFootX;
    const aimDz = action.targetZ! - contactFootZ;
    aimDist = Math.hypot(aimDx, aimDz);
    if (aimDist > 0.1) {
      dirX = aimDx / aimDist;
      dirZ = aimDz / aimDist;
    }
  }

  const nextFsmState: BallFsmState =
    action.actionType === 'shoot'
      ? 'SHOT_FLIGHT'
      : action.actionType === 'pass'
        ? 'PASS_FLIGHT'
        : 'LOOSE';

  const isPass = nextFsmState === 'PASS_FLIGHT';
  const arrivalEst =
    action.flightDurationSec && Number.isFinite(action.flightDurationSec)
      ? Math.max(0.18, action.flightDurationSec)
      : aimDist > 0.5
        ? Math.max(0.22, Math.min(2.2, aimDist / Math.max(6, baseSpeed * 0.72)))
        : undefined;

  let releaseVx: number;
  let releaseVz: number;
  if (hasExplicitTarget) {
    if (isPass && arrivalEst && aimDist > 0.5 && action.targetActorId) {
      // Exact exponential drag inversion from the actual contact-foot release point
      const dragCoeff = loft > 1.2 ? 0.22 : 1.55;
      const exactSpeed = Math.max(4.5, Math.min(28.0, solveDragCompensatedSpeed(aimDist, arrivalEst, dragCoeff)));
      releaseVx = dirX * exactSpeed;
      releaseVz = dirZ * exactSpeed;
    } else {
      // Preserve exact ballistic solver speed so passes hit receivers and shots hit goal corners accurately
      releaseVx = dirX * baseSpeed;
      releaseVz = dirZ * baseSpeed;
    }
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
    fsmState: nextFsmState,
    ownerActorId: null,
    keeperPossession: false,
    lastTouchActorId: actor.id,
    lastEventLabel: `${action.actionType.toUpperCase()} (${Math.hypot(releaseVx, releaseVz).toFixed(1)} m/s @${action.contactNormalizedTime.toFixed(2)})`,
    lastContactNormalizedTime: action.contactNormalizedTime,
    firstTouchCushionSec: 0,
    dribbleTouchCooldownSec: 0,
    intendedReceiverId: isPass ? (action.targetActorId ?? null) : null,
    passStartX: isPass ? contactFootX : undefined,
    passStartZ: isPass ? contactFootZ : undefined,
    passTargetX: hasExplicitTarget ? action.targetX : undefined,
    passTargetZ: hasExplicitTarget ? action.targetZ : undefined,
    passArrivalTimeSec: isPass ? arrivalEst : undefined,
    passElapsedSec: 0,
    trapTimerSec: 0,
    trapDurationSec: 0,
    inGoalNet: false,
    goalScoredTeam: null,
  };
}

/**
 * Steps 3D ball physics under the strict 5-state FSM:
 * - CARRIED: Hard-locked deterministically 0.42–0.64m ahead of carrier facing (stride micro-touches, zero drift)
 * - PASS_FLIGHT: Drag-matched ballistic trajectory arriving cleanly at intended receiver
 * - TRAPPING: 0.18–0.25s cushion trap locking ball at receiver's feet before CARRIED
 * - SHOT_FLIGHT: Exact goal-mouth crossing & net-capture physics from active GoalDimensionsSpec
 * - LOOSE: Rebounds/clearances/deflections eligible for nearest player pickup
 */
export function stepBallPhysics(
  prev: BallStateSnapshot,
  actors: BallActorProxy[],
  dtSec: number,
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS,
  goalDims?: GoalDimensionsSpec
): BallStateSnapshot {
  const dt = sanitizeSimulationDeltaSeconds(dtSec, DEFAULT_MAX_SIMULATION_DELTA_SEC, 0);
  if (dt === 0) return prev;

  // Derive authoritative FSM state cleanly (backwards compatible with legacy snapshots)
  const activeFsm: BallFsmState =
    prev.fsmState ??
    (prev.ownerActorId
      ? (prev.firstTouchCushionSec ?? 0) > 0
        ? 'TRAPPING'
        : 'CARRIED'
      : 'LOOSE');

  // Hard dead-ball lock: once OUT_OF_BOUNDS, decelerate naturally outside the lines with zero pickup or bounce-back.
  if (activeFsm === 'OUT_OF_BOUNDS' || (prev.disallowCarry && !prev.inGoalNet && activeFsm !== 'GOAL')) {
    const outTurfDrag = Math.exp(-3.2 * dt);
    const outAirDrag = Math.exp(-0.35 * dt);
    let vy = prev.vy - 9.81 * dt;
    let y = prev.y + vy * dt;
    let vx = prev.vx;
    let vz = prev.vz;
    if (y <= BALL_RADIUS_M) {
      y = BALL_RADIUS_M;
      vy = Math.abs(vy) > 0.75 ? -vy * 0.35 : 0;
      vx *= outTurfDrag;
      vz *= outTurfDrag;
    } else {
      vx *= outAirDrag;
      vz *= outAirDrag;
    }
    const x = prev.x + vx * dt;
    const z = prev.z + vz * dt;
    const speed = Math.hypot(vx, vz);
    return {
      ...prev,
      x,
      y,
      z,
      vx: speed < 0.04 ? 0 : vx,
      vy,
      vz: speed < 0.04 ? 0 : vz,
      spinY: prev.spinY * Math.exp(-2.8 * dt),
      fsmState: 'OUT_OF_BOUNDS',
      possessionState: 'free',
      ownerActorId: null,
      disallowCarry: true,
      keeperPossession: false,
      intendedReceiverId: null,
      passArrivalTimeSec: undefined,
      passElapsedSec: 0,
      trapTimerSec: 0,
      trapDurationSec: 0,
      inGoalNet: false,
      lastEventLabel: prev.lastEventLabel || 'OUT OF BOUNDS',
    };
  }

  // If ball has already settled inside a goal net, keep it locked in GOAL inside the net bounds
  if (prev.inGoalNet || activeFsm === 'GOAL') {
    const scoredFor: TeamSide = prev.goalScoredTeam ?? (prev.z >= 0 ? 'home' : 'away');
    const defendedBy: TeamSide = scoredFor === 'home' ? 'away' : 'home';
    const goalMouth = getGoalMouthBounds(defendedBy, bounds, goalDims);
    const netDamp = Math.exp(-9.0 * dt);
    const vx = prev.vx * netDamp;
    const vz = prev.vz * netDamp;
    let vy = prev.vy - 9.81 * dt;
    let y = prev.y + vy * dt;
    if (y <= BALL_RADIUS_M) {
      y = BALL_RADIUS_M;
      vy = Math.abs(vy) > 0.6 ? -vy * 0.28 : 0;
    }
    const maxNetZ = Math.abs(goalMouth.backNetZ) - BALL_RADIUS_M;
    const minGoalLineZ = Math.abs(goalMouth.goalLineZ) + BALL_RADIUS_M;
    let z = prev.z + vz * dt;
    if (goalMouth.outwardSignZ > 0) {
      z = Math.max(minGoalLineZ, Math.min(maxNetZ, z));
    } else {
      z = Math.min(-minGoalLineZ, Math.max(-maxNetZ, z));
    }
    const x = Math.max(
      -(goalMouth.halfWidthM - BALL_RADIUS_M),
      Math.min(goalMouth.halfWidthM - BALL_RADIUS_M, prev.x + vx * dt)
    );
    return {
      ...prev,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      spinY: prev.spinY * netDamp,
      fsmState: 'GOAL',
      possessionState: 'free',
      ownerActorId: null,
      disallowCarry: true,
      keeperPossession: false,
      intendedReceiverId: null,
      passArrivalTimeSec: undefined,
      inGoalNet: true,
      goalScoredTeam: scoredFor,
    };
  }

  // --- STATES: CARRIED & TRAPPING (owned by ownerActorId) ---
  if (!prev.disallowCarry && prev.ownerActorId && (activeFsm === 'CARRIED' || activeFsm === 'TRAPPING')) {
    const owner = actors.find((a) => a.id === prev.ownerActorId);
    if (owner) {
      const headingRad = (owner.headingDeg * Math.PI) / 180;
      const fwdX = Math.sin(headingRad);
      const fwdZ = Math.cos(headingRad);
      const rightX = Math.cos(headingRad);
      const rightZ = -Math.sin(headingRad);
      const ownerSpeed = Math.hypot(owner.vx, owner.vz);

      const isStrikeWindup =
        owner.activeAction === 'pass' || owner.activeAction === 'kick';

      // Goalkeeper chest hold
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
          fsmState: 'CARRIED',
          firstTouchCushionSec: 0,
          dribbleTouchCooldownSec: 0,
          trapTimerSec: 0,
          trapDurationSec: 0,
        };
      }

      // Pre-contact strike windup pocket (tight <= 0.62m so strike meets ball cleanly with zero pop)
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
        const pocketX = owner.x + strikeDirX * 0.46 + strikeRightX * (0.11 * footSign);
        const pocketZ = owner.z + strikeDirZ * 0.46 + strikeRightZ * (0.11 * footSign);
        const windupLerp = 1 - Math.exp(-24.0 * dt);
        const lerpedX = prev.x + (pocketX - prev.x) * windupLerp;
        const lerpedZ = prev.z + (pocketZ - prev.z) * windupLerp;
        const clamped = clampBallToOwnerRadius(lerpedX, lerpedZ, owner.x, owner.z, strikeDirX, strikeDirZ, 0.36, 0.56);

        return {
          ...prev,
          x: clamped.x,
          y: BALL_RADIUS_M,
          z: clamped.z,
          vx: (clamped.x - prev.x) / dt,
          vy: 0,
          vz: (clamped.z - prev.z) / dt,
          possessionState: 'controlled',
          fsmState: 'CARRIED',
          firstTouchCushionSec: 0,
          dribbleTouchCooldownSec: 0,
          trapTimerSec: 0,
        };
      }

      // TRAPPING cushion state (0.18s–0.25s): settle cleanly at receiver's feet (<= 0.64m ALWAYS)
      const prevTrap = prev.trapTimerSec ?? prev.firstTouchCushionSec ?? 0;
      if ((activeFsm === 'TRAPPING' || prevTrap > 0) && !owner.isShielding) {
        const nextTrap = Math.max(0, prevTrap - dt);
        const cushionTargetX = owner.x + fwdX * 0.42;
        const cushionTargetZ = owner.z + fwdZ * 0.42;
        const settleLerp = 1 - Math.exp(-22.0 * dt);
        const rawX = prev.x + (cushionTargetX - prev.x) * settleLerp;
        const rawZ = prev.z + (cushionTargetZ - prev.z) * settleLerp;
        const clamped = clampBallToOwnerRadius(rawX, rawZ, owner.x, owner.z, fwdX, fwdZ, 0.40, CARRIED_MAX_DISTANCE_M);
        const clampedX = Math.max(-bounds.halfWidthM, Math.min(bounds.halfWidthM, clamped.x));
        const clampedZ = Math.max(-bounds.halfLengthM, Math.min(bounds.halfLengthM, clamped.z));
        const nextState: BallFsmState = nextTrap > 0 ? 'TRAPPING' : 'CARRIED';

        return {
          ...prev,
          x: clampedX,
          y: BALL_RADIUS_M,
          z: clampedZ,
          vx: (clampedX - prev.x) / dt,
          vy: 0,
          vz: (clampedZ - prev.z) / dt,
          spinY: prev.spinY * Math.exp(-6 * dt),
          possessionState: 'controlled',
          fsmState: nextState,
          firstTouchCushionSec: nextTrap,
          trapTimerSec: nextTrap,
          dribbleTouchCooldownSec: Math.max(0, (prev.dribbleTouchCooldownSec ?? 0) - dt),
        };
      }

      // Shielding or stationary/slow close control
      if (owner.isShielding || ownerSpeed <= 0.85) {
        let targetX = owner.x + fwdX * 0.50 + rightX * (owner.isShielding ? 0 : 0.04);
        let targetZ = owner.z + fwdZ * 0.50 + rightZ * (owner.isShielding ? 0 : 0.04);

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
              targetX = owner.x + (awayX / awayLen) * 0.54;
              targetZ = owner.z + (awayZ / awayLen) * 0.54;
            }
          }
        }

        const closeLerp = 1 - Math.exp(-15.0 * dt);
        const rawX = prev.x + (targetX - prev.x) * closeLerp;
        const rawZ = prev.z + (targetZ - prev.z) * closeLerp;
        // When shielding, allow ball behind carrier away from the pressing defender (radial clamp only <= 0.64m)
        const clamped = owner.isShielding
          ? clampBallToOwnerRadius(rawX, rawZ, owner.x, owner.z, fwdX, fwdZ, -CARRIED_MAX_DISTANCE_M, CARRIED_MAX_DISTANCE_M)
          : clampBallToOwnerRadius(rawX, rawZ, owner.x, owner.z, fwdX, fwdZ, CARRIED_MIN_AHEAD_M, CARRIED_MAX_DISTANCE_M);

        return {
          ...prev,
          x: Math.max(-bounds.halfWidthM, Math.min(bounds.halfWidthM, clamped.x)),
          y: BALL_RADIUS_M,
          z: Math.max(-bounds.halfLengthM, Math.min(bounds.halfLengthM, clamped.z)),
          vx: (clamped.x - prev.x) / dt,
          vy: 0,
          vz: (clamped.z - prev.z) / dt,
          possessionState: 'controlled',
          fsmState: 'CARRIED',
          firstTouchCushionSec: 0,
          trapTimerSec: 0,
          dribbleTouchCooldownSec: Math.max(0, (prev.dribbleTouchCooldownSec ?? 0) - dt),
        };
      }

      // CARRIED running dribble: deterministic stride-synced micro-touches locked strictly inside [0.42m..0.64m]
      // Zero independent free-rolling drift; ball speed pulses cleanly above/below runner speed across each stride.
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
      const tuning = resolveDribblePhysicsTuning({
        style: activeStyle,
        ownerSpeedMps: ownerSpeed,
        turnRateDegPerSec: owner.turnRateDegPerSec ?? 0,
        stridePhase,
        forwardDistM: (prev.x - owner.x) * fwdX + (prev.z - owner.z) * fwdZ,
        lateralDistM: (prev.x - owner.x) * rightX + (prev.z - owner.z) * rightZ,
        nearestOpponentDistM: nearestOppDistM,
        nearestOpponentLatSign: nearestOppLatSign,
        activeRightSide: owner.x >= 0,
        rightFootTouchWindow,
        leftFootTouchWindow,
      });

      // A heavy touch exits the carried-ball envelope once, creates 2–3m of space,
      // and lets the player's existing sprint command carry them onto the loose ball.
      if (tuning.isHeavyKnock && (prev.dribbleTouchCooldownSec ?? 0) <= 0) {
        const turnLeadDeg = Math.max(-24, Math.min(24, (owner.turnRateDegPerSec ?? 0) * 0.14));
        const knockLeadRad = ((owner.headingDeg + turnLeadDeg) * Math.PI) / 180;
        const knockForwardX = Math.sin(knockLeadRad);
        const knockForwardZ = Math.cos(knockLeadRad);
        const knockRightX = Math.cos(knockLeadRad);
        const knockRightZ = -Math.sin(knockLeadRad);
        const knockAheadM = Math.max(2.0, Math.min(2.8, tuning.desiredAheadM));
        const rawKnockX = owner.x + knockForwardX * knockAheadM + knockRightX * tuning.sideBiasM;
        const rawKnockZ = owner.z + knockForwardZ * knockAheadM + knockRightZ * tuning.sideBiasM;
        const knockX = Math.max(-bounds.halfWidthM, Math.min(bounds.halfWidthM, rawKnockX));
        const knockZ = Math.max(-bounds.halfLengthM, Math.min(bounds.halfLengthM, rawKnockZ));
        const knockSpeed = Math.max(6.8, Math.min(10.5, ownerSpeed * 1.08 + tuning.pushAdditiveMps + 2.2));
        return {
          ...prev,
          x: knockX,
          y: BALL_RADIUS_M,
          z: knockZ,
          vx: knockForwardX * knockSpeed + owner.vx * 0.12,
          vy: 0,
          vz: knockForwardZ * knockSpeed + owner.vz * 0.12,
          spinY: 0,
          possessionState: 'in-flight',
          fsmState: 'LOOSE',
          ownerActorId: null,
          keeperPossession: false,
          lastTouchActorId: owner.id,
          lastEventLabel: 'HEAVY TOUCH · KNOCK-ON',
          firstTouchCushionSec: 0,
          dribbleTouchCooldownSec: 0,
          heavyTouchRecoverySec: tuning.heavyTouchRecoverySec,
          activeDribbleStyle: 'heavy-touch-recover',
          intendedReceiverId: null,
          passArrivalTimeSec: undefined,
          passElapsedSec: 0,
          trapTimerSec: 0,
          trapDurationSec: 0,
          inGoalNet: false,
          goalScoredTeam: null,
        };
      }

      // Deterministic stride-synced micro-touch offset around base pocket (0.50m ± 0.08m => [0.42m..0.58m])
      // Oscillates twice per stride (one right-foot touch, one left-foot touch)
      const strideWave = 0.5 - 0.5 * Math.cos(stridePhase * Math.PI * 4);
      const turnRate = owner.turnRateDegPerSec ?? 0;
      const turnLeadDeg = Math.max(-24, Math.min(24, turnRate * 0.14));
      const leadRad = ((owner.headingDeg + turnLeadDeg) * Math.PI) / 180;
      const leadX = Math.sin(leadRad);
      const leadZ = Math.cos(leadRad);

      const basePocketM = 0.40;
      const touchSurgeM = 0.21 * strideWave;
      const targetAheadM = Math.min(0.62, basePocketM + touchSurgeM);
      // Alternate laterally in lockstep with right/left foot contact phases
      const footLateralWave =
        activeStyle === 'double-touch'
          ? Math.sin(stridePhase * Math.PI * 4) * 0.13
          : activeStyle === 'ball-roll'
            ? Math.sin(stridePhase * Math.PI * 2) * 0.16
            : Math.cos(stridePhase * Math.PI * 2) * 0.072;
      const sideBiasScale =
        activeStyle === 'double-touch' || activeStyle === 'ball-roll' ? 0.42 : 0.42;
      const latSwayM = footLateralWave + tuning.sideBiasM * sideBiasScale;
      const lateralLimitM =
        activeStyle === 'double-touch' || activeStyle === 'ball-roll' ? 0.18 : 0.14;
      const clampedLatM = Math.max(-lateralLimitM, Math.min(lateralLimitM, latSwayM));

      const targetX = owner.x + leadX * targetAheadM + rightX * clampedLatM;
      const targetZ = owner.z + leadZ * targetAheadM + rightZ * clampedLatM;

      // Evaluate in carrier's moving frame so forward velocity never damps discrete stride touches
      const carriedRefX = prev.x + owner.vx * dt;
      const carriedRefZ = prev.z + owner.vz * dt;
      const isSharpCut = Math.abs(turnRate) > 65;
      const followRate = isSharpCut ? 28.0 : 38.0;
      const lerp = 1 - Math.exp(-followRate * dt);
      const nextRawX = carriedRefX + (targetX - carriedRefX) * lerp;
      const nextRawZ = carriedRefZ + (targetZ - carriedRefZ) * lerp;
      const clamped = clampBallToOwnerRadius(
        nextRawX,
        nextRawZ,
        owner.x,
        owner.z,
        leadX,
        leadZ,
        0.40,
        CARRIED_MAX_DISTANCE_M
      );
      const finalX = Math.max(-bounds.halfWidthM, Math.min(bounds.halfWidthM, clamped.x));
      const finalZ = Math.max(-bounds.halfLengthM, Math.min(bounds.halfLengthM, clamped.z));

      // Velocity reflects true displacement (gives realistic spin + velocity-matched micro-touch pulse)
      const instVx = (finalX - prev.x) / dt;
      const instVz = (finalZ - prev.z) / dt;
      const nextVx = Number.isFinite(instVx) ? instVx : owner.vx;
      const nextVz = Number.isFinite(instVz) ? instVz : owner.vz;

      return {
        ...prev,
        x: finalX,
        y: BALL_RADIUS_M,
        z: finalZ,
        vx: nextVx,
        vy: 0,
        vz: nextVz,
        spinY: tuning.curveSpin,
        possessionState: 'controlled',
        fsmState: 'CARRIED',
        firstTouchCushionSec: 0,
        trapTimerSec: 0,
        dribbleTouchCooldownSec: Math.max(0, (prev.dribbleTouchCooldownSec ?? 0) - dt),
        heavyTouchRecoverySec: 0,
        activeDribbleStyle: activeStyle,
        lastEventLabel: tuning.label,
      };
    }
  }

  // --- STATES: PASS_FLIGHT, SHOT_FLIGHT, LOOSE ---
  const prevX = prev.x;
  const prevZ = prev.z;
  let { x, y, z, vx, vy, vz, spinY } = prev;
  const nextPassElapsed = activeFsm === 'PASS_FLIGHT' ? (prev.passElapsedSec ?? 0) + dt : 0;

  // Magnus lateral curve force when spinning through air (amplified smoothly for intentional R2 finesse strikes)
  if (Math.abs(spinY) > 0.05) {
    const horizSpeed = Math.hypot(vx, vz);
    if (horizSpeed > 1.0) {
      const perpX = -vz / horizSpeed;
      const perpZ = vx / horizSpeed;
      const isR2FinesseShot = activeFsm === 'SHOT_FLIGHT' && Math.abs(spinY) >= 2.8;
      const magnusScale = isR2FinesseShot
        ? 0.032
        : activeFsm === 'SHOT_FLIGHT'
          ? 0.015
          : activeFsm === 'PASS_FLIGHT'
            ? 0.018
            : 0.045;
      const magnusAccel = spinY * horizSpeed * magnusScale;
      vx += perpX * magnusAccel * dt;
      vz += perpZ * magnusAccel * dt;
      spinY *= Math.exp((isR2FinesseShot ? -0.45 : -0.85) * dt);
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
    vy = Math.abs(vy) > 0.85 ? -vy * 0.48 : 0;
    const turfDrag = Math.exp(-1.55 * dt);
    vx *= turfDrag;
    vz *= turfDrag;
    spinY *= Math.exp(-2.2 * dt);
  } else {
    const airDrag = Math.exp(-0.22 * dt);
    vx *= airDrag;
    vz *= airDrag;
  }

  // Physics-driven Goalkeeper Dive Save & Defender Block collision during SHOT_FLIGHT
  let activeFsmAfterBlock: BallFsmState = activeFsm;
  let blockTouchActorId: string | null = null;
  let blockEventLabel: string | null = null;
  if (activeFsm === 'SHOT_FLIGHT') {
    const shotSpeed3D = Math.hypot(vx, vy, vz);
    for (const actor of actors) {
      if (actor.id === prev.lastTouchActorId) continue;
      const isGkAction =
        actor.activeAction === 'goalkeeper_dive_left' ||
        actor.activeAction === 'goalkeeper_dive_right' ||
        actor.activeAction === 'goalkeeper_dive_left_low' ||
        actor.activeAction === 'goalkeeper_dive_left_high' ||
        actor.activeAction === 'goalkeeper_dive_right_low' ||
        actor.activeAction === 'goalkeeper_dive_right_high' ||
        actor.activeAction === 'goalkeeper_parry_left' ||
        actor.activeAction === 'goalkeeper_parry_right' ||
        actor.activeAction === 'goalkeeper_tip_over' ||
        actor.activeAction === 'goalkeeper_tip_over_left' ||
        actor.activeAction === 'goalkeeper_tip_over_right' ||
        actor.activeAction === 'goalkeeper_claim' ||
        actor.activeAction === 'goalkeeper_punch';
      const isDefBlock = actor.activeAction === 'defender_block';
      if (!isGkAction && !isDefBlock) continue;

      const swept = closestPointOnSegment2D(prevX, prevZ, x, z, actor.x, actor.z);
      if (isGkAction) {
        const evalRes = evaluateGoalkeeperShotOutcome({
          shotSpeedMps: shotSpeed3D,
          curveSpin: spinY,
          distanceFromKeeperM: swept.dist,
          ballHeightM: y,
        });
        if (evalRes.outcome === 'save') {
          const awayFromGoalSign = actor.team === 'home' ? 1 : -1;
          const keeperHeadingRad = (actor.headingDeg * Math.PI) / 180;
          const keeperRightX = Math.cos(keeperHeadingRad);
          const keeperRightZ = -Math.sin(keeperHeadingRad);
          const isLeftResponse =
            actor.activeAction === 'goalkeeper_dive_left' ||
            actor.activeAction === 'goalkeeper_dive_left_low' ||
            actor.activeAction === 'goalkeeper_dive_left_high' ||
            actor.activeAction === 'goalkeeper_parry_left' ||
            actor.activeAction === 'goalkeeper_tip_over_left';
          const isRightResponse =
            actor.activeAction === 'goalkeeper_dive_right' ||
            actor.activeAction === 'goalkeeper_dive_right_low' ||
            actor.activeAction === 'goalkeeper_dive_right_high' ||
            actor.activeAction === 'goalkeeper_parry_right' ||
            actor.activeAction === 'goalkeeper_tip_over_right';
          const responseSide = isLeftResponse ? -1 : isRightResponse ? 1 : swept.x >= actor.x ? 1 : -1;
          const isTipOver =
          actor.activeAction === 'goalkeeper_tip_over' ||
          actor.activeAction === 'goalkeeper_tip_over_left' ||
          actor.activeAction === 'goalkeeper_tip_over_right';
          const isParry = actor.activeAction === 'goalkeeper_parry_left' ||
            actor.activeAction === 'goalkeeper_parry_right';
          x = swept.x;
          z = swept.z;
          if (isTipOver) {
            // Tip-over pushes the ball upward and beyond the goal mouth rather than back into play.
            vx = keeperRightX * responseSide * 3.2 - vx * 0.08;
            vy = Math.max(4.0, Math.min(6.2, Math.abs(vy) * 0.7 + 3.2));
            vz = awayFromGoalSign * 4.2 + keeperRightZ * responseSide * 1.4;
          } else if (isParry) {
            // A lateral parry sends the rebound wide of the keeper's body with modest lift.
            vx = keeperRightX * responseSide * 6.4 - vx * 0.12;
            vy = Math.max(0.55, Math.min(1.8, Math.abs(vy) * 0.28 + 0.55));
            vz = awayFromGoalSign * 4.1 + keeperRightZ * responseSide * 1.8;
          } else {
            // Low/high dives retain the existing safe push-away rebound.
            vx = keeperRightX * responseSide * 5.2 - vx * 0.12;
            vy = Math.max(1.4, Math.min(3.2, Math.abs(vy) * 0.55 + 1.2));
            vz = awayFromGoalSign * 6.4 + keeperRightZ * responseSide * 0.6;
          }
          spinY *= isTipOver ? 0.12 : 0.25;
          activeFsmAfterBlock = 'LOOSE';
          blockTouchActorId = actor.id;
          blockEventLabel = `SAVE! (${actor.id} · ${shotSpeed3D.toFixed(1)} m/s)`;
          break;
        }
      } else if (isDefBlock && swept.dist <= 1.25 && y <= 1.85) {
        const clearSign = actor.team === 'home' ? 1 : -1;
        x = swept.x;
        z = swept.z;
        vx = (swept.x - actor.x) * 3.5 - vx * 0.18;
        vy = 1.65;
        vz = clearSign * 5.8;
        spinY *= 0.2;
        activeFsmAfterBlock = 'LOOSE';
        blockTouchActorId = actor.id;
        blockEventLabel = `BLOCKED! (${actor.id})`;
        break;
      }
    }
  }

  // Authoritative Goal Mouth & Out-of-Bounds dead-ball lock using real GoalDimensionsSpec
  const awayGoalMouth = getGoalMouthBounds('away', bounds, goalDims);
  const homeGoalMouth = getGoalMouthBounds('home', bounds, goalDims);
  let goalScoredTeam: TeamSide | null = prev.goalScoredTeam ?? null;
  let inGoalNet = false;
  let outOfBounds = false;

  if (z > bounds.halfLengthM) {
    const inAwayGoal = Math.abs(x) <= awayGoalMouth.halfWidthM && y <= awayGoalMouth.heightM;
    if (inAwayGoal) {
      goalScoredTeam = 'home';
      inGoalNet = true;
      const maxNetZ = awayGoalMouth.backNetZ - BALL_RADIUS_M;
      if (z >= maxNetZ) {
        z = maxNetZ;
        vz = -Math.abs(vz) * 0.12;
      } else {
        vz *= Math.exp(-9.5 * dt);
      }
      vx *= Math.exp(-18.0 * dt);
      vy *= Math.exp(-22.0 * dt);
      x = Math.max(-(awayGoalMouth.halfWidthM - BALL_RADIUS_M), Math.min(awayGoalMouth.halfWidthM - BALL_RADIUS_M, x));
    } else {
      // Crossed endline outside goal mouth -> dead OUT_OF_BOUNDS with realistic deceleration
      outOfBounds = true;
    }
  } else if (z < -bounds.halfLengthM) {
    const inHomeGoal = Math.abs(x) <= homeGoalMouth.halfWidthM && y <= homeGoalMouth.heightM;
    if (inHomeGoal) {
      goalScoredTeam = 'away';
      inGoalNet = true;
      const minNetZ = homeGoalMouth.backNetZ + BALL_RADIUS_M;
      if (z <= minNetZ) {
        z = minNetZ;
        vz = Math.abs(vz) * 0.12;
      } else {
        vz *= Math.exp(-9.5 * dt);
      }
      vx *= Math.exp(-18.0 * dt);
      vy *= Math.exp(-22.0 * dt);
      x = Math.max(-(homeGoalMouth.halfWidthM - BALL_RADIUS_M), Math.min(homeGoalMouth.halfWidthM - BALL_RADIUS_M, x));
    } else {
      // Crossed endline outside goal mouth -> dead OUT_OF_BOUNDS with realistic deceleration
      outOfBounds = true;
    }
  } else if (Math.abs(x) > bounds.halfWidthM) {
    // Crossed touchline -> dead OUT_OF_BOUNDS with realistic deceleration
    outOfBounds = true;
  }

  const speed = Math.hypot(vx, vz);
  const disallowCarry = inGoalNet || outOfBounds;
  let ownerActorId: string | null = null;
  let fsmState: BallFsmState = inGoalNet
    ? 'GOAL'
    : outOfBounds
      ? 'OUT_OF_BOUNDS'
      : activeFsmAfterBlock;
  let possessionState: BallStateSnapshot['possessionState'] = disallowCarry
    ? 'free'
    : speed > 0.35 || y > BALL_RADIUS_M + 0.05
      ? 'in-flight'
      : 'free';
  let lastTouchActorId = blockTouchActorId ?? prev.lastTouchActorId;
  let lastEventLabel = inGoalNet
    ? `GOAL! (${goalScoredTeam}${Math.abs(prev.spinY) >= 2.8 ? ' · R2' : ''})`
    : outOfBounds
      ? 'OUT OF BOUNDS'
      : blockEventLabel ?? prev.lastEventLabel;
  let firstTouchCushionSec = 0;
  let trapTimerSec = 0;
  let trapDurationSec = 0;
  let dribbleTouchCooldownSec = 0;
  let intendedReceiverId = disallowCarry ? null : (prev.intendedReceiverId ?? null);
  let passArrivalTimeSec = disallowCarry ? undefined : prev.passArrivalTimeSec;

  // Reception & Interception rules depend strictly on FSM state (NEVER steal dead balls, goals, or shots!)
  if (!disallowCarry && !blockEventLabel && fsmState !== 'SHOT_FLIGHT' && y < 1.65) {
    let bestReceiver: {
      actor: BallActorProxy;
      contactX: number;
      contactZ: number;
      dist: number;
    } | null = null;

    const hasIntended = activeFsm === 'PASS_FLIGHT' && Boolean(intendedReceiverId);

    for (const actor of actors) {
      const isRecentPasser = actor.id === prev.lastTouchActorId && (speed > 3.0 || nextPassElapsed < 0.25);
      if (isRecentPasser) continue;

      const swept = closestPointOnSegment2D(prevX, prevZ, x, z, actor.x, actor.z);

      if (hasIntended) {
        const isIntended = actor.id === intendedReceiverId;
        if (isIntended) {
          // Strict 0.55m foot-trap envelope on arrival so passes settle cleanly without teleporting
          const arrivalReached =
            passArrivalTimeSec !== undefined &&
            nextPassElapsed >= passArrivalTimeSec &&
            swept.dist <= 0.55;
          if (swept.dist <= 0.42 || arrivalReached) {
            bestReceiver = {
              actor,
              contactX: swept.x,
              contactZ: swept.z,
              dist: swept.dist,
            };
            break;
          }
        } else if (actor.isIntercepting && swept.dist <= 0.58 && speed <= 22.0) {
          // Only an explicitly intercepting opponent can cut out a targeted pass inside tight reach
          if (!bestReceiver || swept.dist < bestReceiver.dist) {
            bestReceiver = { actor, contactX: swept.x, contactZ: swept.z, dist: swept.dist };
          }
        }
      } else {
        // Untargeted / loose ball / synthetic unit-test reception
        const maxControllableSpeed =
          actor.isIntercepting || actor.activeAction === 'receive'
            ? 24.0
            : y < 0.45
              ? 19.0
              : 16.0;
        const catchRadius = activeFsm === 'LOOSE' ? 0.78 : 0.92;
        if (swept.dist < catchRadius && speed <= maxControllableSpeed) {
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
    }

    if (bestReceiver) {
      const { actor, contactX, contactZ } = bestReceiver;
      const cDx = contactX - actor.x;
      const cDz = contactZ - actor.z;
      const cDist = Math.hypot(cDx, cDz);
      const headingRad = (actor.headingDeg * Math.PI) / 180;
      const fwdX = Math.sin(headingRad);
      const fwdZ = Math.cos(headingRad);
      const clampedContactR = Math.max(0.45, Math.min(0.60, cDist > 0.05 ? cDist : 0.50));
      const ux = cDist > 0.05 ? cDx / cDist : fwdX;
      const uz = cDist > 0.05 ? cDz / cDist : fwdZ;
      const wasAerial = y > 0.48;

      x = actor.x + ux * clampedContactR;
      z = actor.z + uz * clampedContactR;
      y = BALL_RADIUS_M;

      const actorSpeed = Math.hypot(actor.vx, actor.vz);
      const openX = actorSpeed > 0.5 ? actor.vx / actorSpeed : fwdX;
      const openZ = actorSpeed > 0.5 ? actor.vz / actorSpeed : fwdZ;
      const cushionTouchSpeed = actor.isIntercepting
        ? 0.45
        : actorSpeed > 0.5
          ? Math.min(1.8, actorSpeed * 0.5 + 0.35)
          : 0.45;

      vx = openX * cushionTouchSpeed + vx * (wasAerial ? 0.06 : 0.10);
      vy = 0;
      vz = openZ * cushionTouchSpeed + vz * (wasAerial ? 0.06 : 0.10);
      spinY *= 0.15;

      ownerActorId = actor.id;
      possessionState = 'controlled';
      fsmState = 'TRAPPING';
      lastTouchActorId = actor.id;
      const dur = wasAerial ? TRAP_AERIAL_DURATION_SEC : TRAP_DEFAULT_DURATION_SEC;
      firstTouchCushionSec = dur;
      trapTimerSec = dur;
      trapDurationSec = dur;
      dribbleTouchCooldownSec = 0.22;
      intendedReceiverId = null;
      passArrivalTimeSec = undefined;
      lastEventLabel = actor.isIntercepting
        ? `Intercepted by ${actor.id}`
        : wasAerial
          ? `Aerial first-touch cushion (${actor.id})`
          : `First-touch control (${actor.id})`;
    } else if (
      activeFsm === 'PASS_FLIGHT' &&
      passArrivalTimeSec !== undefined &&
      nextPassElapsed > passArrivalTimeSec + 0.9
    ) {
      // Timed-out pass becomes loose ball so nearest eligible player can recover cleanly
      fsmState = 'LOOSE';
      intendedReceiverId = null;
      passArrivalTimeSec = undefined;
    }
  } else if (
    !inGoalNet &&
    activeFsm === 'PASS_FLIGHT' &&
    passArrivalTimeSec !== undefined &&
    nextPassElapsed > passArrivalTimeSec + 1.2
  ) {
    fsmState = 'LOOSE';
    intendedReceiverId = null;
    passArrivalTimeSec = undefined;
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
    fsmState,
    ownerActorId,
    lastTouchActorId,
    lastEventLabel,
    firstTouchCushionSec,
    dribbleTouchCooldownSec,
    intendedReceiverId,
    passArrivalTimeSec,
    passElapsedSec: fsmState === 'PASS_FLIGHT' ? nextPassElapsed : 0,
    trapTimerSec,
    trapDurationSec,
    goalScoredTeam,
    inGoalNet,
    disallowCarry,
  };
}

