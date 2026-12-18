import { clampToPitchBounds } from './locomotionMath';
import {
  BallStateSnapshot,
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
    | 'press-carrier'
    | 'cover-shadow'
    | 'compact-shift'
    | 'track-runner'
    | 'transition-recover';
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function angleDegTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return (Math.atan2(toX - fromX, toZ - fromZ) * 180) / Math.PI;
}

/**
 * Deterministic, role-aware 5v5 / 6v6 / 7v7 team cooperation solver.
 * Computes attacking support triangles, width/depth, fullback overlaps/underlaps,
 * give-and-go & third-man runs, defensive press+cover pairs, passing-lane screening,
 * compact ball-side shifting, and anti-clustering spacing repulsion with zero LLM calls.
 */
export function computeTeamCooperationDirectives(params: {
  actors: TeamCoopActorInput[];
  playerSpecs: ScenarioPlayerSpec[];
  ball: BallStateSnapshot;
  bounds?: PitchZoneBounds;
  lastPasserId: string | null;
  timeSinceLastPassSec: number;
}): TeamCoopDirective[] {
  const bounds = params.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const { actors, playerSpecs, ball, lastPasserId, timeSinceLastPassSec } = params;
  if (actors.length < 2) return [];

  const specById = new Map<string, ScenarioPlayerSpec>();
  for (const s of playerSpecs) specById.set(s.id, s);

  const ownerActor = ball.ownerActorId
    ? actors.find((a) => a.id === ball.ownerActorId) ?? null
    : null;
  const lastTouchActor = ball.lastTouchActorId
    ? actors.find((a) => a.id === ball.lastTouchActorId) ?? null
    : null;

  const possessingTeam: TeamSide =
    ownerActor?.team ?? lastTouchActor?.team ?? (ball.z <= 0 ? 'home' : 'away');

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

  // Select the two nearest defenders in one stable pass instead of sorting a copied roster.
  // Strict comparisons preserve the original stable-sort tie order.
  let presserId: string | null = null;
  let coverId: string | null = null;
  let presserBallDist = Infinity;
  let coverBallDist = Infinity;
  for (const defender of defendingOutfield) {
    const distance = Math.hypot(defender.x - ball.x, defender.z - ball.z);
    if (distance < presserBallDist) {
      coverId = presserId;
      coverBallDist = presserBallDist;
      presserId = defender.id;
      presserBallDist = distance;
    } else if (distance < coverBallDist) {
      coverId = defender.id;
      coverBallDist = distance;
    }
  }

  // Find attacking roles without allocating sorted copies of the same roster.
  const attackingOutfield = getTeamOutfielders(possessingTeam);
  const atkGoalZ = possessingTeam === 'home' ? bounds.halfLengthM : -bounds.halfLengthM;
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

  // Preserve the original tie behavior: tracker ties follow the defender order sorted by ball distance.
  let runnerTrackerId: string | null = null;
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

  const directives: TeamCoopDirective[] = [];
  const chosenAttackTargets: Array<{ id: string; team: TeamSide; x: number; z: number }> = [];

  for (const actor of actors) {
    if (actor.hasBall || actor.isExplicitlyCommanded) continue;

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

    // --- 1) GOALKEEPER AWARENESS ---
    if (actor.role === 'GK') {
      const ballFracZ = clamp((ball.z - ownGoalZ) * attackDir / (bounds.halfLengthM * 2), 0, 1);
      const stepOutM = actor.team === possessingTeam ? 2.4 + ballFracZ * 4.5 : 1.8 + ballFracZ * 2.8;
      targetX = clamp(ball.x * 0.24, -2.3 * scaleX, 2.3 * scaleX);
      targetZ = ownGoalZ + attackDir * stepOutM;
      pace = Math.hypot(targetX - actor.x, targetZ - actor.z) > 2.2 ? 'jog' : 'jockey';
      facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
      behaviorTag = 'gk-angle';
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
        // Balanced defensive security behind ball (rest defense)
        targetX = clamp(homeBaseX * 0.65 + ball.x * 0.25, -bounds.halfWidthM * 0.72, bounds.halfWidthM * 0.72);
        targetZ = clamp(ball.z - attackDir * 7.5 * scaleZ, -bounds.halfLengthM * 0.78, bounds.halfLengthM * 0.65);
        pace = 'jog';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
        behaviorTag = 'support-triangle';
      }
    }
    // --- 3) DEFENDING TEAM COOPERATION ---
    else {
      // 3a) Nearest presser closes down carrier from goal-side
      if (actor.id === presserId) {
        const goalSideZ = ball.z + defGoalDir * 1.65;
        const goalSideX = ball.x * 0.92;
        targetX = clamp(goalSideX, -bounds.halfWidthM * 0.88, bounds.halfWidthM * 0.88);
        targetZ = clamp(goalSideZ, -bounds.halfLengthM * 0.86, bounds.halfLengthM * 0.86);
        const distToTarget = Math.hypot(targetX - actor.x, targetZ - actor.z);
        pace = distToTarget > 3.2 ? 'sprint' : 'jockey';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
        behaviorTag = 'press-carrier';
      }
      // 3b) Track dangerous breakaway runner behind line
      else if (actor.id === runnerTrackerId && breakawayRunner) {
        targetX = clamp(breakawayRunner.x * 0.9, -bounds.halfWidthM * 0.82, bounds.halfWidthM * 0.82);
        targetZ = clamp(
          breakawayRunner.z + defGoalDir * 1.4,
          -bounds.halfLengthM * 0.86,
          bounds.halfLengthM * 0.86
        );
        pace = 'sprint';
        facingOverrideDeg = null;
        behaviorTag = 'track-runner';
      }
      // 3c) Second defender screens dangerous passing lane / cover shadow
      else if (actor.id === coverId && dangerReceiver) {
        targetX = clamp(
          ball.x * 0.48 + dangerReceiver.x * 0.52,
          -bounds.halfWidthM * 0.75,
          bounds.halfWidthM * 0.75
        );
        targetZ = clamp(
          ball.z * 0.45 + dangerReceiver.z * 0.55 + defGoalDir * 1.1,
          -bounds.halfLengthM * 0.82,
          bounds.halfLengthM * 0.82
        );
        pace = Math.hypot(targetX - actor.x, targetZ - actor.z) > 4.0 ? 'jog' : 'jockey';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
        behaviorTag = 'cover-shadow';
      }
      // 3d) Compact horizontal + vertical block shift & central protection
      else {
        const isForwardRole = actor.role === 'ST' || actor.role === 'RW' || actor.role === 'LW';
        const blockCenterZ = clamp(
          ball.z + defGoalDir * (isForwardRole ? 3.2 : actor.role === 'CM' || actor.role === 'CDM' ? 7.2 : 12.2) * scaleZ,
          -bounds.halfLengthM * 0.82,
          bounds.halfLengthM * 0.82
        );
        // Compress horizontally toward ball side (compact defensive block)
        targetX = clamp(
          homeBaseX * 0.42 + ball.x * 0.48,
          -bounds.halfWidthM * 0.74,
          bounds.halfWidthM * 0.74
        );
        targetZ = blockCenterZ;
        const movingAwayFromOwnGoal = (targetZ - actor.z) * defGoalDir < -1.5;
        const dist = Math.hypot(targetX - actor.x, targetZ - actor.z);
        pace = movingAwayFromOwnGoal && dist > 3.0 ? 'backward' : dist > 5.5 ? 'jog' : 'jockey';
        facingOverrideDeg = angleDegTo(actor.x, actor.z, ball.x, ball.z);
        behaviorTag = isForwardRole ? 'transition-recover' : 'compact-shift';
      }
    }

    // Anti-clustering teammate repulsion on target coordinates (minimum ~4.0m tactical spacing)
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

    const clamped = clampToPitchBounds(targetX, targetZ, bounds);
    chosenAttackTargets.push({ id: actor.id, team: actor.team, x: clamped.x, z: clamped.z });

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
