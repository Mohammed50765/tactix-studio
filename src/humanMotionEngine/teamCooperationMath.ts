import { clampToPitchBounds } from './locomotionMath';
import { getGoalMouthBounds } from './stadiumSpec';
import {
  BallStateSnapshot,
  GoalDimensionsSpec,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
  PlayerRole,
  ScenarioPlayerSpec,
  TeamSide,
} from './types';

export interface TeamCoopActorInput {
  id: string;
  team: TeamSide;
  role: PlayerRole;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speedMps: number;
  headingDeg: number;
  hasBall: boolean;
  isExplicitlyCommanded: boolean;
}

export interface TeamCoopDirective {
  actorId: string;
  targetX: number;
  targetZ: number;
  pace: 'walk' | 'jog' | 'sprint' | 'jockey' | 'backward';
  facingOverrideDeg: number | null;
  behaviorTag:
    | 'support-triangle'
    | 'overlap-run'
    | 'underlap-run'
    | 'give-and-go'
    | 'third-man-run'
    | 'run-in-behind'
    | 'switch-width'
    | 'gk-angle'
    | 'gk-rush-out'
    | 'press-carrier'
    | 'cover-shadow'
    | 'compact-shift'
    | 'track-runner'
    | 'transition-recover';
}

export interface TeamCoopMemoryState {
  lastDecisionTimeSec: number;
  decisionCooldownSec: number;
  lastDefendingTeam: TeamSide | null;
  presserIdByTeam: Record<TeamSide, string | null>;
  coverIdByTeam: Record<TeamSide, string | null>;
  runnerTrackerIdByTeam: Record<TeamSide, string | null>;
  markerByDefenderId: Map<string, string>;
  /** Active keeper rush window, keyed by keeper id; values are simulation-time expiry seconds. */
  keeperRushUntilByActorId: Map<string, number>;
  cachedDirectivesByActorId: Map<string, TeamCoopDirective>;
}

export function createTeamCoopMemoryState(decisionCooldownSec = 0.4): TeamCoopMemoryState {
  return {
    lastDecisionTimeSec: -Infinity,
    decisionCooldownSec: Math.max(0.35, Math.min(0.5, decisionCooldownSec)),
    lastDefendingTeam: null,
    presserIdByTeam: { home: null, away: null },
    coverIdByTeam: { home: null, away: null },
    runnerTrackerIdByTeam: { home: null, away: null },
    markerByDefenderId: new Map<string, string>(),
    keeperRushUntilByActorId: new Map<string, number>(),
    cachedDirectivesByActorId: new Map<string, TeamCoopDirective>(),
  };
}

export function resetTeamCoopMemoryState(memory: TeamCoopMemoryState): void {
  memory.lastDecisionTimeSec = -Infinity;
  memory.lastDefendingTeam = null;
  memory.presserIdByTeam.home = null;
  memory.presserIdByTeam.away = null;
  memory.coverIdByTeam.home = null;
  memory.coverIdByTeam.away = null;
  memory.runnerTrackerIdByTeam.home = null;
  memory.runnerTrackerIdByTeam.away = null;
  memory.markerByDefenderId.clear();
  memory.keeperRushUntilByActorId.clear();
  memory.cachedDirectivesByActorId.clear();
}

const PRESSER_SWITCH_HYSTERESIS_M = 1.2;

export interface GoalkeeperSetPositionInput {
  ballX: number;
  ballZ: number;
  goalLineZ: number;
  attackDirection: -1 | 1;
  goalHalfWidthM: number;
}

export interface GoalkeeperSetPosition {
  x: number;
  z: number;
  ballDistanceFromGoalM: number;
  setDepthM: number;
}

export interface GoalkeeperRushOutInput {
  keeperId: string;
  keeperTeam: TeamSide;
  keeperX: number;
  keeperZ: number;
  ball: BallStateSnapshot;
  ownerActor: TeamCoopActorInput | null;
  intendedReceiver: TeamCoopActorInput | null;
  defendingOutfield: readonly TeamCoopActorInput[];
  goalLineZ: number;
  attackDirection: -1 | 1;
  bounds: PitchZoneBounds;
  simTimeSec: number;
  rushUntilSec?: number;
}

export interface GoalkeeperRushOutTarget {
  kind: 'through-ball' | 'one-v-one';
  targetX: number;
  targetZ: number;
  depthFromGoalM: number;
  cooldownUntilSec: number;
}

/**
 * Allows a keeper to leave the normal 1–3m set depth only for a clear breakaway
 * or a through-ball into the penalty area with no defender within 2m of the receiver.
 * This is deterministic and time-based so preview and export choose the same rush.
 */
export function resolveGoalkeeperRushOutTarget(
  input: GoalkeeperRushOutInput
): GoalkeeperRushOutTarget | null {
  const values = [
    input.keeperX, input.keeperZ, input.goalLineZ, input.simTimeSec,
    input.ball.x, input.ball.z,
  ];
  if (!values.every(Number.isFinite) || !Number.isFinite(input.rushUntilSec ?? 0)) return null;

  const goalDepth = (input.ball.z - input.goalLineZ) * input.attackDirection;
  const lateral = Math.abs(input.ball.x);
  const penaltyDepthM = Math.min(16.5, input.bounds.halfLengthM * 0.48);
  const penaltyHalfWidthM = Math.min(20, input.bounds.halfWidthM * 0.62);
  const ballInsidePenaltyArea = goalDepth >= 0.5 &&
    goalDepth <= penaltyDepthM &&
    lateral <= penaltyHalfWidthM;

  const threatActor = input.ownerActor && input.ownerActor.team !== input.keeperTeam
    ? input.ownerActor
    : input.intendedReceiver && input.intendedReceiver.team !== input.keeperTeam
      ? input.intendedReceiver
      : null;
  if (!threatActor) return null;

  const threatDepth = (threatActor.z - input.goalLineZ) * input.attackDirection;
  const threatInsidePenaltyArea = threatDepth >= 0.5 &&
    threatDepth <= penaltyDepthM &&
    Math.abs(threatActor.x) <= penaltyHalfWidthM;
  const closestDefenderM = input.defendingOutfield.reduce((nearest, defender) => {
    if (defender.id === input.keeperId) return nearest;
    const distance = Math.hypot(defender.x - threatActor.x, defender.z - threatActor.z);
    return Math.min(nearest, Number.isFinite(distance) ? distance : nearest);
  }, Infinity);
  const noDefenderCover = closestDefenderM > 2.0;

  const isOneVOne = input.ownerActor !== null &&
    input.ownerActor.id === threatActor.id &&
    ballInsidePenaltyArea &&
    threatInsidePenaltyArea &&
    noDefenderCover &&
    (input.ball.fsmState === 'CARRIED' || input.ball.fsmState === 'TRAPPING');
  // A through-ball can originate outside the box; the keeper reacts to its
  // intended receiver entering the box, not the ball's current location.
  const isThroughBall = input.ball.fsmState === 'PASS_FLIGHT' &&
    input.intendedReceiver !== null &&
    input.intendedReceiver.id === threatActor.id &&
    threatInsidePenaltyArea &&
    noDefenderCover;
  if (!isOneVOne && !isThroughBall) return null;

  const activeUntil = input.rushUntilSec ?? 0;
  const cooldownSec = 0.8;
  const cooldownUntilSec = input.simTimeSec < activeUntil
    ? activeUntil
    : input.simTimeSec + cooldownSec;
  const targetDepth = clamp(goalDepth - 1.0, 3.05, 7.0);
  const targetX = clamp(threatActor.x, -penaltyHalfWidthM, penaltyHalfWidthM);
  const targetZ = input.goalLineZ + input.attackDirection * targetDepth;

  // A rush-out is suppressed if a teammate blocks the keeper's direct lane.
  // This prevents the keeper from colliding through the defensive line and pushing
  // centre-backs out of their goal-side positions during the separation pass.
  const laneDx = targetX - input.keeperX;
  const laneDz = targetZ - input.keeperZ;
  const laneLengthSq = laneDx * laneDx + laneDz * laneDz;
  for (const defender of input.defendingOutfield) {
    if (defender.id === input.keeperId) continue;
    const projection = laneLengthSq > 1e-4
      ? clamp(((defender.x - input.keeperX) * laneDx +
          (defender.z - input.keeperZ) * laneDz) / laneLengthSq, 0, 1)
      : 0;
    const closestX = input.keeperX + laneDx * projection;
    const closestZ = input.keeperZ + laneDz * projection;
    if (Math.hypot(defender.x - closestX, defender.z - closestZ) < 1.2) {
      return null;
    }
  }

  return {
    kind: isThroughBall ? 'through-ball' : 'one-v-one',
    targetX,
    targetZ,
    depthFromGoalM: targetDepth,
    cooldownUntilSec,
  };
}

/**
 * Deterministic angle-bisector set position for a goalkeeper.
 * The keeper stays 1–3m from the goal centre along the ball-to-goal ray,
 * with the lateral component clamped to the playable goal mouth.
 */
export function computeGoalkeeperSetPosition(
  input: GoalkeeperSetPositionInput
): GoalkeeperSetPosition {
  const ballX = Number.isFinite(input.ballX) ? input.ballX : 0;
  const ballZ = Number.isFinite(input.ballZ) ? input.ballZ : input.goalLineZ;
  const goalLineZ = Number.isFinite(input.goalLineZ) ? input.goalLineZ : 0;
  const halfWidth = Number.isFinite(input.goalHalfWidthM)
    ? Math.max(0.6, input.goalHalfWidthM)
    : 2.8;
  const dx = ballX;
  const dz = Math.max(0, (ballZ - goalLineZ) * input.attackDirection);
  const ballDistanceFromGoalM = Math.hypot(dx, dz);
  const setDepthM = clamp(1 + 0.02 * ballDistanceFromGoalM, 1, 3);
  const safeDistance = Math.max(0.001, ballDistanceFromGoalM);
  const x = clamp((dx / safeDistance) * setDepthM, -halfWidth, halfWidth);
  const forwardFraction = ballDistanceFromGoalM > 0.001
    ? dz / safeDistance
    : 1;
  const z = goalLineZ + input.attackDirection * Math.max(0.25, forwardFraction * setDepthM);

  return { x, z, ballDistanceFromGoalM, setDepthM };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function angleDegTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  if (!Number.isFinite(fromX) || !Number.isFinite(fromZ) || !Number.isFinite(toX) || !Number.isFinite(toZ)) {
    return 0;
  }
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (Math.hypot(dx, dz) < 1e-4) return 0;
  return (Math.atan2(dx, dz) * 180) / Math.PI;
}

/**
 * Deterministic, role-aware 5v5 / 6v6 / 7v7 team cooperation solver.
 * Computes attacking support triangles, width/depth, fullback overlaps/underlaps,
 * give-and-go & third-man runs, hysteresis-locked defensive press+cover+marker roles,
 * goal-side positioning, shot-intercepting GK angles, and anti-clustering spacing.
 */
export function computeTeamCooperationDirectives(params: {
  actors: TeamCoopActorInput[];
  playerSpecs: ScenarioPlayerSpec[];
  ball: BallStateSnapshot;
  bounds?: PitchZoneBounds;
  goalDimensions?: GoalDimensionsSpec;
  lastPasserId: string | null;
  timeSinceLastPassSec: number;
  simTimeSec?: number;
  enableGoalkeeperRushOut?: boolean;
  memory?: TeamCoopMemoryState;
}): TeamCoopDirective[] {
  const bounds = params.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const { actors, playerSpecs, ball, lastPasserId, timeSinceLastPassSec, memory, simTimeSec } = params;
  if (actors.length < 2) return [];

  const specById = new Map<string, ScenarioPlayerSpec>();
  for (const s of playerSpecs) specById.set(s.id, s);

  const actorById = new Map<string, TeamCoopActorInput>();
  for (const a of actors) actorById.set(a.id, a);

  const ownerActor = ball.ownerActorId
    ? actorById.get(ball.ownerActorId) ?? null
    : null;
  const intendedReceiverActor =
    ball.fsmState === 'PASS_FLIGHT' && ball.intendedReceiverId
      ? actorById.get(ball.intendedReceiverId) ?? null
      : null;
  const lastTouchActor = ball.lastTouchActorId
    ? actorById.get(ball.lastTouchActorId) ?? null
    : null;

  const possessingTeam: TeamSide =
    ownerActor?.team ??
    intendedReceiverActor?.team ??
    lastTouchActor?.team ??
    (ball.z <= 0 ? 'home' : 'away');

  // Identify defending back-line Z & highest attacker Z for each team
  const getTeamOutfielders = (team: TeamSide) =>
    actors.filter((a) => a.team === team && a.role !== 'GK');

  const homeOut = getTeamOutfielders('home');
  const awayOut = getTeamOutfielders('away');

  // Home defends -halfLengthM & attacks +halfLengthM; Away defends +halfLengthM & attacks -halfLengthM
  const awayDefLineZ =
    awayOut.length > 0
      ? Math.max(...awayOut.map((a) => a.z))
      : bounds.halfLengthM * 0.45;
  const homeDefLineZ =
    homeOut.length > 0
      ? Math.min(...homeOut.map((a) => a.z))
      : -bounds.halfLengthM * 0.45;

  // Choose designated defensive presser & second-defender passing-lane cover for defending side
  const defendingTeam: TeamSide = possessingTeam === 'home' ? 'away' : 'home';
  const defGoalDir = defendingTeam === 'home' ? -1 : 1; // own goal sign
  const defendingOutfield = getTeamOutfielders(defendingTeam);
  const attackingOutfield = getTeamOutfielders(possessingTeam);
  const atkGoalZ = possessingTeam === 'home' ? bounds.halfLengthM : -bounds.halfLengthM;

  // Find attacking roles without allocating sorted copies of the same roster.
  let dangerReceiver: TeamCoopActorInput | null = null;
  let dangerScore = Infinity;
  let breakawayRunner: TeamCoopActorInput | null = null;
  let primarySupportId: string | null = null;
  let thirdManId: string | null = null;
  let primarySupportDist = Infinity;
  let thirdManDist = Infinity;

  for (const attacker of attackingOutfield) {
    if (attacker.id === ownerActor?.id) continue;

    const candidateDangerScore =
      Math.abs(attacker.z - atkGoalZ) + Math.abs(attacker.x) * 0.35;
    if (candidateDangerScore < dangerScore) {
      dangerReceiver = attacker;
      dangerScore = candidateDangerScore;
    }

    // Array.find semantics: first qualifying actor in roster order wins.
    if (
      !breakawayRunner &&
      (defendingTeam === 'away'
        ? attacker.z > awayDefLineZ - 1.2 && attacker.speedMps > 3.6
        : attacker.z < homeDefLineZ + 1.2 && attacker.speedMps > 3.6)
    ) {
      breakawayRunner = attacker;
    }

    const supportDistance = Math.hypot(attacker.x - ball.x, attacker.z - ball.z);
    if (supportDistance < primarySupportDist) {
      thirdManId = primarySupportId;
      thirdManDist = primarySupportDist;
      primarySupportId = attacker.id;
      primarySupportDist = supportDistance;
    } else if (supportDistance < thirdManDist) {
      thirdManId = attacker.id;
      thirdManDist = supportDistance;
    }
  }

  const activeDefRefZ =
    ownerActor
      ? ownerActor.z
      : ball.fsmState === 'PASS_FLIGHT' && ball.passTargetZ !== undefined
        ? ball.passTargetZ
        : ball.z;

  // Cooldown + hysteresis check for defensive role assignment
  const validPrevPresserId = memory?.presserIdByTeam[defendingTeam] ?? null;
  const prevPresserActor = validPrevPresserId ? actorById.get(validPrevPresserId) ?? null : null;
  const prevPresserValid =
    !!prevPresserActor && defendingOutfield.some((d) => d.id === validPrevPresserId);
  const prevPresserBypassed =
    prevPresserActor !== null && (prevPresserActor.z - activeDefRefZ) * defGoalDir < -0.4;
  const shouldRefreshRoles =
    !memory ||
    simTimeSec === undefined ||
    !Number.isFinite(memory.lastDecisionTimeSec) ||
    memory.lastDefendingTeam !== defendingTeam ||
    !prevPresserValid ||
    prevPresserBypassed ||
    simTimeSec - memory.lastDecisionTimeSec >= memory.decisionCooldownSec;

  let presserId: string | null = prevPresserValid ? validPrevPresserId : null;
  let coverId: string | null = memory?.coverIdByTeam[defendingTeam] ?? null;
  let runnerTrackerId: string | null = memory?.runnerTrackerIdByTeam[defendingTeam] ?? null;

  if (shouldRefreshRoles) {
    // Select the two nearest defenders in one stable pass instead of sorting a copied roster.
    // Strict comparisons preserve the original stable-sort tie order.
    let nearestId: string | null = null;
    let secondId: string | null = null;
    let nearestDist = Infinity;
    let secondDist = Infinity;
    let prevPresserDist = Infinity;

    for (const defender of defendingOutfield) {
      const distance = Math.hypot(defender.x - ball.x, defender.z - ball.z);
      if (defender.id === validPrevPresserId) prevPresserDist = distance;
      if (distance < nearestDist) {
        secondId = nearestId;
        secondDist = nearestDist;
        nearestId = defender.id;
        nearestDist = distance;
      } else if (distance < secondDist) {
        secondId = defender.id;
        secondDist = distance;
      }
    }

    // Apply 1.2m hysteresis only when memory is active and previous presser is still valid
    if (
      memory &&
      prevPresserValid &&
      memory.lastDefendingTeam === defendingTeam &&
      nearestId !== validPrevPresserId &&
      nearestDist + PRESSER_SWITCH_HYSTERESIS_M >= prevPresserDist
    ) {
      presserId = validPrevPresserId;
      coverId = nearestId === presserId ? secondId : nearestId;
    } else {
      presserId = nearestId;
      coverId = secondId;
    }

    // Preserve original tie behavior: tracker ties follow defender order sorted by ball distance.
    runnerTrackerId = null;
    if (breakawayRunner && defendingOutfield.length > 2) {
      let trackerDistance = Infinity;
      let trackerBallDistance = Infinity;
      for (const defender of defendingOutfield) {
        if (defender.id === presserId) continue;
        const distance = Math.hypot(
          defender.x - breakawayRunner.x,
          defender.z - breakawayRunner.z
        );
        const ballDistance = Math.hypot(defender.x - ball.x, defender.z - ball.z);
        if (
          distance < trackerDistance ||
          (distance === trackerDistance && ballDistance < trackerBallDistance)
        ) {
          runnerTrackerId = defender.id;
          trackerDistance = distance;
          trackerBallDistance = ballDistance;
        }
      }
    }

    if (memory) {
      memory.lastDefendingTeam = defendingTeam;
      memory.lastDecisionTimeSec = simTimeSec ?? 0;
      memory.presserIdByTeam[defendingTeam] = presserId;
      memory.coverIdByTeam[defendingTeam] = coverId;
      memory.runnerTrackerIdByTeam[defendingTeam] = runnerTrackerId;
      memory.markerByDefenderId.clear();

      // Assign nearest non-carrier attackers to remaining defenders for goal-side marking
      const assignedAttackers = new Set<string>();
      if (ownerActor) assignedAttackers.add(ownerActor.id);
      if (dangerReceiver && coverId) assignedAttackers.add(dangerReceiver.id);
      for (const defender of defendingOutfield) {
        if (defender.id === presserId || defender.id === coverId || defender.id === runnerTrackerId) {
          continue;
        }
        let bestAttacker: TeamCoopActorInput | null = null;
        let bestDist = Infinity;
        for (const attacker of attackingOutfield) {
          if (assignedAttackers.has(attacker.id)) continue;
          const d = Math.hypot(attacker.x - defender.x, attacker.z - defender.z);
          if (d < bestDist) {
            bestDist = d;
            bestAttacker = attacker;
          }
        }
        if (bestAttacker) {
          memory.markerByDefenderId.set(defender.id, bestAttacker.id);
          assignedAttackers.add(bestAttacker.id);
        }
      }
    }
  } else if (coverId && !defendingOutfield.some((d) => d.id === coverId)) {
    coverId = null;
  }

  const directives: TeamCoopDirective[] = [];
  const chosenAttackTargets: Array<{
    id: string;
    team: TeamSide;
    x: number;
    z: number;
    isDefending: boolean;
    goalSideRefZ: number | null;
  }> = [];

  for (const actor of actors) {
    if (actor.hasBall || actor.isExplicitlyCommanded) continue;
    if (ball.fsmState === 'PASS_FLIGHT' && ball.intendedReceiverId === actor.id) continue;
    if (
      (ball.fsmState === 'PASS_FLIGHT' || ball.fsmState === 'SHOT_FLIGHT') &&
      ball.lastTouchActorId === actor.id &&
      timeSinceLastPassSec >= 0 &&
      timeSinceLastPassSec < 0.28
    ) {
      continue;
    }

    const attackDir = actor.team === 'home' ? 1 : -1;
    const ownGoalZ = actor.team === 'home' ? -bounds.halfLengthM : bounds.halfLengthM;
    const baseSpec = specById.get(actor.id);
    const homeBaseX = baseSpec?.startX ?? actor.x;
    const scaleX = clamp(bounds.halfWidthM / 19.2, 0.65, 1.0);
    const scaleZ = clamp(bounds.halfLengthM / 29.2, 0.65, 1.0);

    let targetX = actor.x;
    let targetZ = actor.z;
    let pace: TeamCoopDirective['pace'] = 'jog';
    let facingOverrideDeg: number | null = angleDegTo(actor.x, actor.z, ball.x, ball.z);
    let behaviorTag: TeamCoopDirective['behaviorTag'] = 'compact-shift';

    // --- 1) GOALKEEPER AWARENESS (Real Goal Mouth + Shot Interception) ---
    if (actor.role === 'GK') {
      const ownGoalBounds = getGoalMouthBounds(actor.team, bounds, params.goalDimensions);
      const gkGoalZ = ownGoalBounds.goalLineZ;
      const gkMaxX = Math.max(0.6, ownGoalBounds.halfWidthM - 0.35);
      const setPosition = computeGoalkeeperSetPosition({
        ballX: ball.x,
        ballZ: ball.z,
        goalLineZ: gkGoalZ,
        attackDirection: attackDir,
        goalHalfWidthM: gkMaxX,
      });

      // Rush only for a clear breakaway or unmarked through-ball inside the box.
      // The short active window avoids flicker while the decision cache is refreshed.
      const rushUntil = memory?.keeperRushUntilByActorId.get(actor.id) ?? 0;
      const rushTarget = params.enableGoalkeeperRushOut === true && simTimeSec !== undefined
        ? resolveGoalkeeperRushOutTarget({
            keeperId: actor.id,
            keeperTeam: actor.team,
            keeperX: actor.x,
            keeperZ: actor.z,
            ball,
            ownerActor,
            intendedReceiver: intendedReceiverActor,
            defendingOutfield,
            goalLineZ: gkGoalZ,
            attackDirection: attackDir,
            bounds,
            simTimeSec,
            rushUntilSec: rushUntil,
          })
        : null;

      // During a live shot, move to its predicted goal-plane intersection.
      // Otherwise hold an angle-bisector set position 1–3m from the goal centre.
      const isIncomingShot =
        ball.fsmState === 'SHOT_FLIGHT' &&
        ball.vz * (gkGoalZ - ball.z) > 0.01 &&
        Math.abs(ball.vz) > 2.5;
      if (isIncomingShot) {
        const tToLine = (gkGoalZ - ball.z) / ball.vz;
        if (tToLine > 0 && tToLine < 2.4) {
          targetX = clamp(ball.x + ball.vx * tToLine, -gkMaxX, gkMaxX);
          targetZ = gkGoalZ + attackDir * 0.85;
          pace = 'sprint';
        } else {
          targetX = setPosition.x;
          targetZ = setPosition.z;
          pace = Math.hypot(targetX - actor.x, targetZ - actor.z) > 2.2 ? 'jog' : 'jockey';
        }
      } else if (rushTarget) {
        targetX = rushTarget.targetX;
        targetZ = rushTarget.targetZ;
        pace = 'sprint';
        behaviorTag = 'gk-rush-out';
        memory?.keeperRushUntilByActorId.set(actor.id, rushTarget.cooldownUntilSec);
      } else {
        targetX = setPosition.x;
        targetZ = setPosition.z;
        pace = Math.hypot(targetX - actor.x, targetZ - actor.z) > 2.2 ? 'jog' : 'jockey';
        memory?.keeperRushUntilByActorId.delete(actor.id);
      }
      facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
      if (!rushTarget) behaviorTag = 'gk-angle';
    }
    // --- 2) ATTACKING TEAM COOPERATION ---
    else if (actor.team === possessingTeam) {
      const ballSideSign = ball.x >= 0 ? 1 : -1;
      const onBallSide = (homeBaseX >= 0 && ballSideSign > 0) || (homeBaseX < 0 && ballSideSign < 0);
      const isDeepCarrier = (ball.z - ownGoalZ) * attackDir < bounds.halfLengthM * 0.85;

      // 2a) Give-and-go forward sprint right after releasing a pass
      if (lastPasserId === actor.id && timeSinceLastPassSec > 0.08 && timeSinceLastPassSec < 1.9) {
        const inwardOffset = actor.x > 0 ? -2.2 : 2.2;
        targetX = clamp(actor.x + inwardOffset * scaleX, -bounds.halfWidthM * 0.78, bounds.halfWidthM * 0.78);
        targetZ = clamp(actor.z + attackDir * (6.2 * scaleZ), -bounds.halfLengthM * 0.85, bounds.halfLengthM * 0.85);
        pace = 'sprint';
        facingOverrideDeg = null;
        behaviorTag = 'give-and-go';
      }
      // 2b) Fullback Overlap or Underlap
      else if ((actor.role === 'RB' || actor.role === 'LB') && onBallSide && !isDeepCarrier) {
        const wingBallWide = Math.abs(ball.x) > bounds.halfWidthM * 0.62;
        const flankSign = actor.role === 'RB' ? 1 : -1;
        if (wingBallWide) {
          // Underlap through half-space inside touchline winger
          targetX = flankSign * bounds.halfWidthM * 0.44;
          targetZ = clamp(ball.z + attackDir * 5.8 * scaleZ, -bounds.halfLengthM * 0.7, bounds.halfLengthM * 0.82);
          behaviorTag = 'underlap-run';
        } else {
          // Touchline overlap past inside-cutting teammate
          targetX = flankSign * bounds.halfWidthM * 0.84;
          targetZ = clamp(ball.z + attackDir * 7.2 * scaleZ, -bounds.halfLengthM * 0.7, bounds.halfLengthM * 0.84);
          behaviorTag = 'overlap-run';
        }
        pace = 'sprint';
        facingOverrideDeg = null;
      }
      // 2c) Striker depth & runs behind defensive line
      else if (actor.role === 'ST') {
        const oppDefZ = actor.team === 'home' ? awayDefLineZ : homeDefLineZ;
        const channelOffset = -ballSideSign * bounds.halfWidthM * 0.24;
        targetX = clamp(channelOffset, -bounds.halfWidthM * 0.55, bounds.halfWidthM * 0.55);
        targetZ = clamp(
          oppDefZ + attackDir * (ownerActor && ownerActor.speedMps > 2.5 ? 2.6 : -0.6),
          -bounds.halfLengthM * 0.86,
          bounds.halfLengthM * 0.86
        );
        pace = ownerActor && ownerActor.speedMps > 2.8 ? 'sprint' : 'jog';
        facingOverrideDeg = Math.hypot(targetX - actor.x, targetZ - actor.z) > 2.5 ? null : angleDegTo(actor.x, actor.z, ball.x, ball.z);
        behaviorTag = 'run-in-behind';
      }
      // 2d) Wide wingers stretching touchlines for switching play or attacking far post
      else if (actor.role === 'RW' || actor.role === 'LW') {
        const wingSign = actor.role === 'RW' ? 1 : -1;
        const isBallOnMyFlank = wingSign === ballSideSign && Math.abs(ball.x) > bounds.halfWidthM * 0.35;
        if (isBallOnMyFlank) {
          // Show diagonal pocket ahead of carrier
          targetX = wingSign * bounds.halfWidthM * 0.76;
          targetZ = clamp(ball.z + attackDir * 6.5 * scaleZ, -bounds.halfLengthM * 0.75, bounds.halfLengthM * 0.84);
          behaviorTag = 'support-triangle';
        } else {
          // Weak-side width outlet to invite diagonal switch of play
          targetX = wingSign * bounds.halfWidthM * 0.82;
          targetZ = clamp(ball.z + attackDir * 4.2 * scaleZ, -bounds.halfLengthM * 0.7, bounds.halfLengthM * 0.8);
          behaviorTag = 'switch-width';
        }
        pace = 'jog';
        facingOverrideDeg = null;
      }
      // 2e) Midfielders & Center-backs creating support triangles & third-man runs
      else if (actor.id === primarySupportId) {
        const sideAway = ball.x > 2 ? -1 : ball.x < -2 ? 1 : homeBaseX >= 0 ? 1 : -1;
        const angleDepth = actor.role === 'CB' ? -4.8 : 2.8;
        targetX = clamp(ball.x + sideAway * 5.8 * scaleX, -bounds.halfWidthM * 0.78, bounds.halfWidthM * 0.78);
        targetZ = clamp(ball.z + attackDir * angleDepth * scaleZ, -bounds.halfLengthM * 0.78, bounds.halfLengthM * 0.78);
        pace = 'jog';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
        behaviorTag = 'support-triangle';
      } else if (actor.id === thirdManId) {
        const pocketX = -ballSideSign * bounds.halfWidthM * 0.32;
        targetX = clamp(pocketX, -bounds.halfWidthM * 0.72, bounds.halfWidthM * 0.72);
        targetZ = clamp(ball.z + attackDir * 7.8 * scaleZ, -bounds.halfLengthM * 0.78, bounds.halfLengthM * 0.82);
        pace = 'jog';
        facingOverrideDeg = null;
        behaviorTag = 'third-man-run';
      } else {
        // Synchronized rest-defense unit stepping up/down TOGETHER behind the ball
        const ballShiftX = clamp(ball.x * 0.36, -bounds.halfWidthM * 0.34, bounds.halfWidthM * 0.34);
        const lineDepthM = actor.role === 'CB' || actor.role === 'LB' || actor.role === 'RB' ? 8.8 : 5.6;
        targetX = clamp(
          ballShiftX + homeBaseX * 0.68,
          -bounds.halfWidthM * 0.76,
          bounds.halfWidthM * 0.76
        );
        targetZ = clamp(
          ball.z - attackDir * lineDepthM * scaleZ,
          -bounds.halfLengthM * 0.80,
          bounds.halfLengthM * 0.68
        );
        pace = Math.hypot(targetX - actor.x, targetZ - actor.z) > 4.2 ? 'sprint' : 'jog';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
        behaviorTag = 'compact-shift';
      }
    }
    // --- 3) DEFENDING TEAM COOPERATION (Strict Goal-Side Geometry) ---
    let goalSideRefZ: number | null = null;
    const isDefendingOutfielder = actor.role !== 'GK' && actor.team !== possessingTeam;
    if (isDefendingOutfielder) {
      const refGoal = getGoalMouthBounds(actor.team, bounds, params.goalDimensions);
      const refBallX = ownerActor
        ? ownerActor.x
        : ball.fsmState === 'PASS_FLIGHT' && ball.passTargetX !== undefined
          ? ball.passTargetX
          : ball.x;
      const refBallZ = activeDefRefZ;

      // 3a) Nearest presser closes down carrier strictly along (ball -> ownGoalCenter) at ~1.60m
      if (actor.id === presserId) {
        const gx = 0 - refBallX;
        const gz = refGoal.goalLineZ - refBallZ;
        const gLen = Math.hypot(gx, gz);
        const ux = gLen > 0.05 ? gx / gLen : 0;
        const uz = gLen > 0.05 ? gz / gLen : defGoalDir;
        const standOffM = 1.6;
        targetX = clamp(refBallX + ux * standOffM, -bounds.halfWidthM * 0.88, bounds.halfWidthM * 0.88);
        targetZ = clamp(refBallZ + uz * standOffM, -bounds.halfLengthM * 0.88, bounds.halfLengthM * 0.88);
        goalSideRefZ = refBallZ;
        const distToTarget = Math.hypot(targetX - actor.x, targetZ - actor.z);
        pace = distToTarget > 2.6 ? 'sprint' : 'jockey';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, refBallX, refBallZ);
        behaviorTag = 'press-carrier';
      }
      // 3b) Track dangerous breakaway runner strictly goal-side
      else if (actor.id === runnerTrackerId && breakawayRunner) {
        const gx = 0 - breakawayRunner.x;
        const gz = refGoal.goalLineZ - breakawayRunner.z;
        const gLen = Math.hypot(gx, gz);
        const ux = gLen > 0.05 ? gx / gLen : 0;
        const uz = gLen > 0.05 ? gz / gLen : defGoalDir;
        targetX = clamp(breakawayRunner.x + ux * 1.5, -bounds.halfWidthM * 0.82, bounds.halfWidthM * 0.82);
        targetZ = clamp(
          breakawayRunner.z + uz * 1.5,
          -bounds.halfLengthM * 0.88,
          bounds.halfLengthM * 0.88
        );
        goalSideRefZ = breakawayRunner.z;
        pace = 'sprint';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, refBallX, refBallZ);
        behaviorTag = 'track-runner';
      }
      // 3c) Second defender screens dangerous passing lane / cover shadow strictly goal-side
      else if (actor.id === coverId && dangerReceiver) {
        const laneX = refBallX * 0.44 + dangerReceiver.x * 0.56;
        const laneZ = refBallZ * 0.42 + dangerReceiver.z * 0.58;
        const ensureGoalSideZ =
          defGoalDir > 0
            ? Math.max(laneZ + 1.25, Math.min(refBallZ + 1.25, dangerReceiver.z + 1.6))
            : Math.min(laneZ - 1.25, Math.max(refBallZ - 1.25, dangerReceiver.z - 1.6));
        targetX = clamp(laneX, -bounds.halfWidthM * 0.78, bounds.halfWidthM * 0.78);
        targetZ = clamp(ensureGoalSideZ, -bounds.halfLengthM * 0.85, bounds.halfLengthM * 0.85);
        goalSideRefZ = dangerReceiver.z;
        pace = Math.hypot(targetX - actor.x, targetZ - actor.z) > 3.6 ? 'jog' : 'jockey';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, refBallX, refBallZ);
        behaviorTag = 'cover-shadow';
      }
      // 3d) Compact synchronized team block (shared horizontal ball-side shift + flat back/mid/front lines)
      else {
        const isForwardRole = actor.role === 'ST' || actor.role === 'RW' || actor.role === 'LW';
        const isMidRole = actor.role === 'CM' || actor.role === 'CDM';
        const isDefensiveRole =
          actor.role === 'CB' || actor.role === 'LB' || actor.role === 'RB' || actor.role === 'CDM';

        // Shared unit anchor so ALL defenders slide left/right/up/down TOGETHER as one compact block
        const unitShiftX = clamp(refBallX * 0.42, -bounds.halfWidthM * 0.38, bounds.halfWidthM * 0.38);
        const sharedBackLineZ = clamp(
          refBallZ + defGoalDir * 10.6 * scaleZ,
          -bounds.halfLengthM * 0.82,
          bounds.halfLengthM * 0.82
        );
        const sharedMidLineZ = clamp(
          refBallZ + defGoalDir * 6.8 * scaleZ,
          -bounds.halfLengthM * 0.78,
          bounds.halfLengthM * 0.78
        );
        const sharedFrontLineZ = clamp(
          refBallZ + defGoalDir * 3.2 * scaleZ,
          -bounds.halfLengthM * 0.74,
          bounds.halfLengthM * 0.74
        );
        const bypassedByBall = (actor.z - refBallZ) * defGoalDir < 0.25;
        const markedAttackerId = memory?.markerByDefenderId.get(actor.id);
        const markedAttacker = markedAttackerId ? actorById.get(markedAttackerId) ?? null : null;

        if (bypassedByBall) {
          // Sprint immediately back goal-side to reform the compact unit together
          targetX = clamp(unitShiftX + homeBaseX * 0.62, -bounds.halfWidthM * 0.76, bounds.halfWidthM * 0.76);
          targetZ = isForwardRole ? sharedFrontLineZ : isMidRole ? sharedMidLineZ : sharedBackLineZ;
          goalSideRefZ = refBallZ;
          pace = 'sprint';
          facingOverrideDeg = angleDegTo(actor.x, actor.z, refBallX, refBallZ);
          behaviorTag = 'transition-recover';
        } else {
          const lineZ = isForwardRole ? sharedFrontLineZ : isMidRole ? sharedMidLineZ : sharedBackLineZ;
          const compactHomeX = unitShiftX + homeBaseX * 0.62;
          // Blend subtly toward nearby mark only laterally & keeping strict flat line depth
          const markBlendX =
            markedAttacker && !isForwardRole && Math.hypot(markedAttacker.x - compactHomeX, markedAttacker.z - lineZ) < 6.5
              ? compactHomeX * 0.72 + markedAttacker.x * 0.28
              : compactHomeX;
          targetX = clamp(markBlendX, -bounds.halfWidthM * 0.74, bounds.halfWidthM * 0.74);
          targetZ = lineZ;
          goalSideRefZ = refBallZ;
          const movingAwayFromOwnGoal = (targetZ - actor.z) * defGoalDir < -1.5;
          const dist = Math.hypot(targetX - actor.x, targetZ - actor.z);
          pace = movingAwayFromOwnGoal && dist > 3.0 ? 'backward' : dist > 3.8 ? 'sprint' : dist > 1.8 ? 'jog' : 'jockey';
          facingOverrideDeg = angleDegTo(actor.x, actor.z, refBallX, refBallZ);
          behaviorTag = isForwardRole ? 'transition-recover' : 'compact-shift';
        }
        void isDefensiveRole;
      }
    }

    // Anti-clustering teammate repulsion on target coordinates (minimum ~3.8m tactical spacing)
    for (const prevTarget of chosenAttackTargets) {
      if (prevTarget.team !== actor.team) continue;
      const tdx = targetX - prevTarget.x;
      const tdz = targetZ - prevTarget.z;
      const tDist = Math.hypot(tdx, tdz);
      if (tDist < 3.8) {
        const pushM = 3.8 - tDist;
        const ux = tDist > 0.05 ? tdx / tDist : actor.x >= 0 ? 1 : -1;
        const uz = tDist > 0.05 ? tdz / tDist : 0;
        targetX += ux * pushM;
        targetZ += uz * pushM;
      }
    }

    // Never allow anti-clustering repulsion to push a defender past their attacker away from own goal
    if (isDefendingOutfielder && goalSideRefZ !== null) {
      const minGoalSideMargin = 0.65;
      if (defGoalDir > 0) {
        targetZ = Math.max(targetZ, goalSideRefZ + minGoalSideMargin);
      } else {
        targetZ = Math.min(targetZ, goalSideRefZ - minGoalSideMargin);
      }
    }

    const clamped = clampToPitchBounds(targetX, targetZ, bounds);
    chosenAttackTargets.push({
      id: actor.id,
      team: actor.team,
      x: clamped.x,
      z: clamped.z,
      isDefending: isDefendingOutfielder,
      goalSideRefZ,
    });

    directives.push({
      actorId: actor.id,
      targetX: Number(clamped.x.toFixed(2)),
      targetZ: Number(clamped.z.toFixed(2)),
      pace,
      facingOverrideDeg,
      behaviorTag,
    });
  }

  return directives;
}
