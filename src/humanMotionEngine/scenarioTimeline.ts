import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { BallInteractionEngine } from './ballInteractionEngine';
import { KICK_WINDUP_LEAD_SEC, resolveGoalkeeperDiveSide, resolveGoalkeeperSaveDecision, resolveGoalkeeperSaveOneShotState, selectPreferredStrikeFoot } from './ballPhysicsMath';
import { CharacterActor } from './characterActor';
import { resolveActorSeparations } from './locomotionMath';
import { resolveSafeClearanceTarget, resolveShoulderDuelImpact, resolveSlideTackleOutcome, resolveStandingTackleOutcome } from './defensiveMath';
import { isHalfVolleyContactHeight, resolveAutomaticPassDecision, solveBackheelPass, solveBallisticPass, solveGoalShot } from './passingMath';
import { getTeamAttackDir } from './stadiumSpec';
import { evaluateUpcomingKickWindups } from './tacticalChoreographyAdapter';
import {
  computeDeterministicTimelineSteps,
  FIXED_SCENARIO_STEP_DT_SEC,
  ScenarioTickOutput,
  TacticalScenarioEngine,
} from './tacticalScenarioEngine';
import {
  computeTeamCooperationDirectives,
  createTeamCoopMemoryState,
  resetTeamCoopMemoryState,
  TeamCoopActorInput,
  TeamCoopMemoryState,
} from './teamCooperationMath';
import {
  GoalDimensionsSpec,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
  ScenarioCameraCue,
  ScenarioEventCommand,
  FootballOneShotState,
  getShotTechniqueOneShotState,
  isShotTechniqueOneShotState,
} from './types';

import { AwarenessPeerSnapshot } from './athleteReactionMath';
import { BallActorProxy } from './ballPhysicsMath';

export function resolveScenarioStrikeOneShotState(
  command: ScenarioEventCommand,
  ballHeightM: number
): FootballOneShotState {
  if (command.type !== 'shoot' || !command.shotType) {
    return command.type === 'shoot' ? 'kick' : 'pass';
  }
  if (command.shotType === 'volley' && ballHeightM < 0.32) {
    return 'kick';
  }
  if (command.shotType === 'half-volley' && !isHalfVolleyContactHeight(ballHeightM)) {
    return 'kick';
  }
  return getShotTechniqueOneShotState(command.shotType);
}

export interface ScenarioCooperationRuntimeState {
  commandLockUntilByActor: Map<string, number>;
  actorById: Map<string, CharacterActor>;
  coopMemory: TeamCoopMemoryState;
  lastPasserId: string | null;
  lastPassTimeSec: number;
  goalCelebrationTriggered: boolean;
  startedWindupEventIds: Set<string>;
  ambientAnchorByActorId: Map<string, { x: number; z: number }>;
  heldActorIds: Set<string>;
  scratchCoopActors: TeamCoopActorInput[];
  scratchBodies: Array<{ x: number; z: number; vx: number; vz: number }>;
  scratchProxies: BallActorProxy[];
  scratchPeers: AwarenessPeerSnapshot[];
}

export function createScenarioCoopRuntimeState(): ScenarioCooperationRuntimeState {
  return {
    commandLockUntilByActor: new Map<string, number>(),
    actorById: new Map<string, CharacterActor>(),
    coopMemory: createTeamCoopMemoryState(0.4),
    lastPasserId: null,
    lastPassTimeSec: -99,
    goalCelebrationTriggered: false,
    startedWindupEventIds: new Set<string>(),
    ambientAnchorByActorId: new Map<string, { x: number; z: number }>(),
    heldActorIds: new Set<string>(),
    scratchCoopActors: [],
    scratchBodies: [],
    scratchProxies: [],
    scratchPeers: [],
  };
}

export interface ScenarioTimelineContext {
  scenarioEngine: TacticalScenarioEngine;
  actors: CharacterActor[];
  ballEngine: BallInteractionEngine;
  ballNode: TransformNode | null;
  ballShadowDisc?: Mesh | null;
  bounds?: PitchZoneBounds;
  goalDimensions?: GoalDimensionsSpec;
  coopState?: ScenarioCooperationRuntimeState;
  normTimeMap?: Map<string, number>;
  onCameraCue?: (cue: ScenarioCameraCue) => void;
  onScenarioEventExecuted?: (ev: ScenarioEventCommand) => void;
}

export interface ScenarioReconstructionResult {
  targetTimeSec: number;
  activeCameraCue: ScenarioCameraCue | null;
  executedEventCount: number;
  stepsRun: number;
}

/**
 * Resets all scenario actors and the shared ball engine (including visual ball transform & shadow disc)
 * to the active scenario's t = 0 baseline.
 */
export function resetScenarioActorsAndBall(
  scenarioEngine: TacticalScenarioEngine,
  actors: CharacterActor[],
  ballEngine: BallInteractionEngine,
  ballNode: TransformNode | null,
  ballShadowDisc?: Mesh | null,
  coopState?: ScenarioCooperationRuntimeState
): void {
  const scenario = scenarioEngine.getScenario();
  ballEngine.setGoalDimensions(scenario.goalDimensions);
  if (coopState) {
    coopState.actorById.clear();
    for (const actor of actors) {
      if (!coopState.actorById.has(actor.id)) coopState.actorById.set(actor.id, actor);
    }
  }
  for (const spec of scenario.players) {
    const actor = coopState?.actorById.get(spec.id) ?? actors.find((a) => a.id === spec.id);
    if (actor) {
      actor.resetToSpec(spec);
    }
  }
  ballEngine.reset(
    scenario.ballStart.x,
    scenario.ballStart.z,
    scenario.ballStart.ownerActorId ?? null,
    ballNode,
    ballShadowDisc
  );
  if (coopState) {
    coopState.commandLockUntilByActor.clear();
    coopState.startedWindupEventIds.clear();
    coopState.ambientAnchorByActorId.clear();
    coopState.heldActorIds.clear();
    resetTeamCoopMemoryState(coopState.coopMemory);
    coopState.lastPasserId = null;
    coopState.lastPassTimeSec = -99;
    coopState.goalCelebrationTriggered = false;
  }
}


function resolveScriptedBallSide(
  actor: CharacterActor,
  ball: { x: number; z: number },
  requested?: ScenarioEventCommand['direction']
): -1 | 1 {
  if (requested === 'left') return -1;
  if (requested === 'right') return 1;
  const state = actor.getAgentState();
  const heading = (state.headingDeg * Math.PI) / 180;
  const lateral = (ball.x - state.x) * Math.cos(heading) +
    (ball.z - state.z) * -Math.sin(heading);
  return lateral < 0 ? -1 : 1;
}

function scriptedDeflectionTarget(
  actor: CharacterActor,
  ball: { x: number; z: number },
  side: -1 | 1,
  requestedX?: number,
  requestedZ?: number
): { x: number; z: number } {
  if (requestedX !== undefined && requestedZ !== undefined) {
    return { x: requestedX, z: requestedZ };
  }
  const heading = (actor.getAgentState().headingDeg * Math.PI) / 180;
  const rightX = Math.cos(heading);
  const rightZ = -Math.sin(heading);
  const forwardX = Math.sin(heading);
  const forwardZ = Math.cos(heading);
  return {
    x: ball.x + rightX * side * 4.2 + forwardX * 0.8,
    z: ball.z + rightZ * side * 4.2 + forwardZ * 0.8,
  };
}

/**
 * Dispatches a single scenario event command onto its target actor and shared ball engine.
 */
export function executeScenarioCommandOnActors(
  cmd: ScenarioEventCommand,
  actors: CharacterActor[],
  ballEngine: BallInteractionEngine,
  deterministicReplay: boolean,
  options?: {
    bounds?: PitchZoneBounds;
    goalDimensions?: GoalDimensionsSpec;
    simTimeSec?: number;
    coopState?: ScenarioCooperationRuntimeState;
    actorById?: Map<string, CharacterActor>;
    ballNode?: TransformNode | null;
    ballShadowDisc?: Mesh | null;
  }
): void {
  const bounds = options?.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const goalDimensions = options?.goalDimensions;
  const simTimeSec = options?.simTimeSec ?? cmd.timeSec;
  const coopState = options?.coopState;

  if (cmd.type === 'phase_reset') {
    if (cmd.positions && cmd.positions.length > 0) {
      for (const p of cmd.positions) {
        const a = options?.actorById?.get(p.actorId) ?? actors.find((x) => x.id === p.actorId);
        if (!a) continue;
        a.resetToSpec({
          id: a.id,
          label: a.label,
          jerseyNumber: a.jerseyNumber,
          team: a.team,
          role: a.role,
          startX: p.x,
          startZ: p.z,
          startHeadingDeg: p.headingDeg,
          startsWithBall: p.actorId === cmd.actorId,
        });
      }
    }
    const owner = options?.actorById?.get(cmd.actorId) ?? actors.find((x) => x.id === cmd.actorId) ?? null;
    const ownerSt = owner?.getAgentState();
    const bx = cmd.targetX ?? ownerSt?.x ?? 0;
    const bz = cmd.targetZ ?? ownerSt?.z ?? 0;
    ballEngine.reset(
      bx,
      bz,
      owner ? owner.id : null,
      options?.ballNode ?? null,
      options?.ballShadowDisc ?? null
    );
    if (coopState) {
      coopState.commandLockUntilByActor.clear();
      coopState.startedWindupEventIds.clear();
      coopState.ambientAnchorByActorId.clear();
      coopState.heldActorIds.clear();
      resetTeamCoopMemoryState(coopState.coopMemory);
      coopState.lastPasserId = null;
      coopState.lastPassTimeSec = -99;
      coopState.goalCelebrationTriggered = false;
    }
    return;
  }

  const actor = options?.actorById?.get(cmd.actorId) ?? actors.find((a) => a.id === cmd.actorId);
  if (!actor) return;
  if (coopState) {
    if (cmd.type === 'hold_face') {
      coopState.heldActorIds.add(actor.id);
    } else {
      coopState.heldActorIds.delete(actor.id);
    }
  }

  const sideFromBall = (): 'left' | 'right' => {
    if (cmd.direction === 'left' || cmd.direction === 'right') return cmd.direction;
    const ball = ballEngine.getState();
    const state = actor.getAgentState();
    if (cmd.type === 'goalkeeper_save' && ball.fsmState === 'SHOT_FLIGHT') {
      const ownGoalLineZ = -getTeamAttackDir(actor.team) *
        (options?.bounds ?? MAYDAN_3D_PITCH_BOUNDS).halfLengthM;
      return resolveGoalkeeperDiveSide({
        keeperX: state.x,
        keeperZ: state.z,
        headingDeg: state.headingDeg,
        ballX: ball.x,
        ballZ: ball.z,
        ballVx: ball.vx,
        ballVz: ball.vz,
        goalLineZ: ownGoalLineZ,
      });
    }
    const headingRad = (state.headingDeg * Math.PI) / 180;
    const rightX = Math.cos(headingRad);
    const rightZ = -Math.sin(headingRad);
    const lateral = (ball.x - state.x) * rightX + (ball.z - state.z) * rightZ;
    return lateral < 0 ? 'left' : 'right';
  };

  if (cmd.type === 'goalkeeper_set') {
    if (actor.role !== 'GK') return;
    actor.setGoalkeeperReady(cmd.ready ?? true);
    actor.setMoveCommand({
      targetX: cmd.targetX ?? null,
      targetZ: cmd.targetZ ?? null,
      pace: 'jockey',
      facingOverrideDeg: cmd.facingDeg ?? null,
      isShielding: false,
      isIntercepting: false,
    });
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.4);
  } else if (cmd.type === 'goalkeeper_save' || cmd.type === 'goalkeeper_claim' ||
      cmd.type === 'goalkeeper_punch' || cmd.type === 'defender_tackle' ||
      cmd.type === 'defender_block' || cmd.type === 'defender_clear') {
    const isKeeperAction = cmd.type === 'goalkeeper_save' || cmd.type === 'goalkeeper_claim' ||
      cmd.type === 'goalkeeper_punch';
    if (isKeeperAction && actor.role !== 'GK') return;
    if (!isKeeperAction && !['CB', 'RB', 'LB', 'CDM'].includes(actor.role)) return;

    actor.setGoalkeeperReady(false);
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.25);
    const ballAtCommand = ballEngine.getState();
    const keeperState = actor.getAgentState();
    const ownGoalLineZ = -getTeamAttackDir(actor.team) * bounds.halfLengthM;
    const keeperDecision =
      cmd.type === 'goalkeeper_save' &&
      cmd.direction === undefined &&
      ballAtCommand.fsmState === 'SHOT_FLIGHT'
        ? resolveGoalkeeperSaveDecision({
            keeperX: keeperState.x,
            keeperZ: keeperState.z,
            headingDeg: keeperState.headingDeg,
            ballX: ballAtCommand.x,
            ballY: ballAtCommand.y,
            ballZ: ballAtCommand.z,
            ballVx: ballAtCommand.vx,
            ballVy: ballAtCommand.vy,
            ballVz: ballAtCommand.vz,
            goalLineZ: ownGoalLineZ,
            goalHeightM: goalDimensions?.heightM ?? 2.2,
          })
        : null;
    const side = keeperDecision && keeperDecision.side !== 'center'
      ? keeperDecision.side
      : sideFromBall();
    const state = cmd.type === 'goalkeeper_save'
      ? keeperDecision
        ? resolveGoalkeeperSaveOneShotState(keeperDecision)
        : (side === 'left' ? 'goalkeeper_dive_left' : 'goalkeeper_dive_right')
      : cmd.type === 'goalkeeper_claim'
        ? 'goalkeeper_claim'
        : cmd.type === 'goalkeeper_punch'
          ? 'goalkeeper_punch'
          : cmd.type === 'defender_block'
            ? 'defender_block'
            : cmd.type === 'defender_tackle'
              ? (side === 'left' ? 'defender_tackle_left' : 'defender_tackle_right')
              : cmd.type === 'defender_clear' ? 'defender_clear' : 'kick';
    const triggerInfo = actor.animationController.triggerOneShot(state, deterministicReplay,
      cmd.foot ?? (side === 'left' ? 'left' : 'right'));

    // A standing or committed slide challenge only connects inside its deterministic
    // reach/facing/momentum window; a miss suppresses ball contact and triggers its recovery phase.
    if (cmd.type === 'defender_tackle') {
      const currentTackler = actor.getAgentState();
      const carrierActor = ballAtCommand.ownerActorId
        ? options?.actorById?.get(ballAtCommand.ownerActorId) ??
          actors.find((candidate) => candidate.id === ballAtCommand.ownerActorId) ?? null
        : null;
      const carrierState = carrierActor?.getAgentState();
      const tackleInput = {
        tacklerX: currentTackler.x,
        tacklerZ: currentTackler.z,
        tacklerVx: currentTackler.vx,
        tacklerVz: currentTackler.vz,
        tacklerHeadingDeg: currentTackler.headingDeg,
        targetX: carrierState?.x ?? ballAtCommand.x,
        targetZ: carrierState?.z ?? ballAtCommand.z,
        targetVx: carrierState?.vx ?? ballAtCommand.vx,
        targetVz: carrierState?.vz ?? ballAtCommand.vz,
        targetHasBall: Boolean(carrierActor && carrierActor.team !== actor.team),
        ballX: ballAtCommand.x,
        ballZ: ballAtCommand.z,
      };
      const tackleOutcome = cmd.tackleTechnique === 'slide'
        ? resolveSlideTackleOutcome(tackleInput)
        : resolveStandingTackleOutcome(tackleInput);
      if (!tackleOutcome.success) {
        actor.triggerPhysicalStumble(side === 'left' ? -1 : 1, tackleOutcome.recoveryDurationSec);
        return;
      }
    }

    const actionType = cmd.type === 'goalkeeper_claim' || keeperDecision?.action === 'catch'
      ? 'receive'
      : cmd.type === 'defender_tackle'
        ? 'intercept'
        : cmd.type === 'defender_clear'
          ? 'clear'
          : 'deflect';
    actor.setMoveCommand({
      targetX: null,
      targetZ: null,
      pace: 'jockey',
      facingOverrideDeg: cmd.facingDeg ?? null,
      isShielding: false,
      isIntercepting: cmd.type === 'defender_tackle',
    });
    let contactTarget: { x: number; z: number } | null = null;
    if (actionType === 'deflect') {
      contactTarget = scriptedDeflectionTarget(
        actor,
        ballAtCommand,
        side === 'left' ? -1 : 1,
        cmd.targetX,
        cmd.targetZ
      );
    } else if (cmd.type === 'defender_clear') {
      const st = actor.getAgentState();
      const resolvedClear = resolveSafeClearanceTarget({
        actorX: st.x,
        actorZ: st.z,
        attackDirection: getTeamAttackDir(actor.team),
        bounds,
        targetX: cmd.targetX,
        targetZ: cmd.targetZ,
        direction: cmd.direction,
        preferredForwardDistanceM: 17,
      });
      contactTarget = { x: resolvedClear.x, z: resolvedClear.z };
    }
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType,
      animationState: state,
      targetX: contactTarget?.x,
      targetZ: contactTarget?.z,
      powerMps: cmd.powerMps ?? (
        cmd.type === 'defender_clear' ? 17 :
        keeperDecision?.action === 'tip' ? 8.8 :
        keeperDecision?.action === 'parry' ? 6.8 :
        cmd.type === 'goalkeeper_punch' || keeperDecision?.action === 'punch' ? 7.8 : 5.2
      ),
      loftMps: cmd.loftMps ?? (
        cmd.type === 'defender_clear'
          ? (cmd.direction === 'high' ? 3.4 : 2.2)
          : keeperDecision?.action === 'tip' ? 4.2 :
          keeperDecision?.action === 'parry' ? 0.9 :
          cmd.type === 'goalkeeper_punch' || keeperDecision?.action === 'punch' ? 2.7 : 0.25
      ),
      curveSpin: cmd.curveSpin ?? 0,
      strikeFoot: triggerInfo.foot,
      contactNormalizedTime: triggerInfo.contactNormalizedTime,
      fallbackDurationSec: triggerInfo.durationSec,
    });
  } else if (cmd.type === 'move' || cmd.type === 'press') {
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.55);
    actor.setMoveCommand({
      targetX: cmd.targetX ?? actor.getAgentState().x,
      targetZ: cmd.targetZ ?? actor.getAgentState().z,
      pace: cmd.dribbleStyle === 'heavy-touch-recover'
        ? 'sprint'
        : cmd.pace ?? (cmd.type === 'press' ? 'sprint' : 'jog'),
      facingOverrideDeg: cmd.facingDeg ?? null,
      isShielding: false,
      isIntercepting: false,
      dribbleStyle: cmd.dribbleStyle ?? null,
    });
  } else if (cmd.type === 'hold_face') {
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.1);
    actor.setMoveCommand({
      targetX: null,
      targetZ: null,
      facingOverrideDeg: cmd.facingDeg ?? 0,
      dribbleStyle: null,
    });
  } else if (cmd.type === 'shield') {
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.4);
    actor.setMoveCommand({
      targetX: cmd.targetX ?? null,
      targetZ: cmd.targetZ ?? null,
      pace: 'walk',
      isShielding: true,
      dribbleStyle: cmd.dribbleStyle ?? 'shield-carry',
    });
  } else if (cmd.type === 'intercept') {
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.4);
    actor.setMoveCommand({
      targetX: cmd.targetX ?? ballEngine.getState().x,
      targetZ: cmd.targetZ ?? ballEngine.getState().z,
      pace: cmd.pace ?? 'sprint',
      isIntercepting: true,
    });
    const contactInfo = actor.animationController.triggerOneShot('defender_intercept', deterministicReplay);
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'intercept',
      animationState: 'defender_intercept',
      contactNormalizedTime: contactInfo.contactNormalizedTime,
      fallbackDurationSec: contactInfo.durationSec,
    });
  } else if (cmd.type === 'pass' || cmd.type === 'shoot') {
    if (coopState) {
      coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 0.65);
      if (cmd.type === 'pass') {
        coopState.lastPasserId = actor.id;
        coopState.lastPassTimeSec = simTimeSec;
      }
    }

    const st = actor.getAgentState();
    let solvedTargetX = cmd.targetX;
    let solvedTargetZ = cmd.targetZ;
    let solvedPower = cmd.powerMps ?? (cmd.type === 'shoot' ? 21.5 : 13.5);
    let solvedLoft = cmd.loftMps ?? (cmd.type === 'shoot' ? 3.2 : 0.25);
    let solvedCurve = cmd.curveSpin ?? 0;
    let solvedTargetActorId: string | null = cmd.targetActorId ?? null;
    let solvedFlightDurationSec: number | undefined;

    if (cmd.type === 'pass') {
      // 1) Prefer explicit targetActorId first (deterministic hard-lock onto receiver)
      let targetActor: CharacterActor | null = null;
      if (cmd.targetActorId) {
        const candidate =
          options?.actorById?.get(cmd.targetActorId) ??
          actors.find((peer) => peer.id === cmd.targetActorId) ??
          null;
        if (candidate && candidate.id !== actor.id) {
          targetActor = candidate;
        }
      }
      // 2) Fallback: nearest teammate within 4.2m of (cmd.targetX, cmd.targetZ)
      if (!targetActor && cmd.targetX !== undefined && cmd.targetZ !== undefined) {
        let bestDist = 4.2;
        for (const peer of actors) {
          if (peer.id === actor.id || peer.team !== actor.team) continue;
          const pst = peer.getAgentState();
          const d = Math.hypot(pst.x - cmd.targetX, pst.z - cmd.targetZ);
          if (d < bestDist) {
            bestDist = d;
            targetActor = peer;
          }
        }
      }

      const receiverProxy = targetActor
        ? (() => {
            const pst = targetActor.getAgentState();
            return { x: pst.x, z: pst.z, vx: pst.vx, vz: pst.vz };
          })()
        : null;
      solvedTargetActorId = targetActor?.id ?? null;

      if (
        targetActor ||
        cmd.passLoftType ||
        cmd.desiredApexM !== undefined ||
        cmd.powerMps === undefined
      ) {
        const accuracy = cmd.accuracyMode === 'simulation'
          ? (() => {
              let pressureDistanceM = 50;
              for (const opponent of actors) {
                if (opponent.team === actor.team) continue;
                const opponentState = opponent.getAgentState();
                pressureDistanceM = Math.min(
                  pressureDistanceM,
                  Math.hypot(opponentState.x - st.x, opponentState.z - st.z)
                );
              }
              const intendedX = cmd.targetX ?? receiverProxy?.x ?? st.x;
              const intendedZ = cmd.targetZ ?? receiverProxy?.z ?? st.z + 1;
              const targetAngleDeg = (Math.atan2(intendedX - st.x, intendedZ - st.z) * 180) / Math.PI;
              const angleErrorRaw = targetAngleDeg - st.headingDeg;
              const angleErrorDeg = ((angleErrorRaw + 540) % 360) - 180;
              let deterministicSeed = 2166136261;
              for (let i = 0; i < cmd.id.length; i++) {
                deterministicSeed = Math.imul(deterministicSeed ^ cmd.id.charCodeAt(i), 16777619) >>> 0;
              }
              return {
                pressureDistanceM,
                angleErrorDeg,
                weakFoot: cmd.weakFoot === true,
                deterministicSeed,
                scripted: false,
              };
            })()
          : undefined;
        const sol = cmd.passTechnique === 'backheel'
          ? solveBackheelPass({
              fromX: st.x,
              fromZ: st.z,
              headingDeg: st.headingDeg,
              targetX: cmd.targetX ?? receiverProxy?.x,
              targetZ: cmd.targetZ ?? receiverProxy?.z,
              powerMps: cmd.powerMps,
              accuracy,
              bounds,
            })
          : solveBallisticPass({
              fromX: st.x,
              fromZ: st.z,
              targetX: cmd.targetX ?? receiverProxy?.x,
              targetZ: cmd.targetZ ?? receiverProxy?.z,
              receiver: receiverProxy,
              passLoftType: cmd.passLoftType,
              desiredApexM: cmd.desiredApexM,
              explicitPowerMps: cmd.powerMps,
              explicitLoftMps: cmd.loftMps,
              explicitCurveSpin: cmd.curveSpin,
              accuracy,
              bounds,
            });
        solvedTargetX = sol.targetX;
        solvedTargetZ = sol.targetZ;
        solvedPower = sol.powerMps;
        solvedLoft = sol.loftMps;
        solvedCurve = sol.curveSpin;
        solvedFlightDurationSec = sol.flightDurationSec;
      }
    } else if (cmd.type === 'shoot') {
      const attackDir = getTeamAttackDir(actor.team);
      const aimingAtGoal =
        cmd.targetZ === undefined ||
        (Math.sign(cmd.targetZ) === attackDir &&
          Math.abs(cmd.targetZ) >= bounds.halfLengthM * 0.72);
      if (aimingAtGoal) {
        const shotSol = solveGoalShot({
          fromX: st.x,
          fromZ: st.z,
          shooterTeam: actor.team,
          targetX: cmd.targetX,
          explicitPowerMps: cmd.powerMps,
          explicitLoftMps: cmd.loftMps,
          explicitCurveSpin: cmd.curveSpin,
          shotType: cmd.shotType === 'volley' && ballEngine.getState().y < 0.32
            ? undefined
            : cmd.shotType === 'half-volley' && !isHalfVolleyContactHeight(ballEngine.getState().y)
              ? undefined
              : cmd.shotType,
          weakFoot: cmd.weakFoot === true,
          bounds,
          goalDimensions,
        });
        solvedTargetX = shotSol.targetX;
        solvedTargetZ = shotSol.targetZ;
        solvedPower = shotSol.powerMps;
        solvedLoft = shotSol.loftMps;
        solvedCurve = shotSol.curveSpin;
        solvedFlightDurationSec = shotSol.flightDurationSec;
      }
    }

    if (solvedTargetX !== undefined && solvedTargetZ !== undefined) {
      const dx = solvedTargetX - st.x;
      const dz = solvedTargetZ - st.z;
      const headingDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
      const aimDist = Math.hypot(dx, dz);
      // Preserve a natural approach stride into the supporting plant foot for moving strikes
      if (st.speedMps > 1.2 && aimDist > 1.2) {
        const stepDist = Math.min(1.45, st.speedMps * 0.30);
        actor.setMoveCommand({
          targetX: st.x + (dx / aimDist) * stepDist,
          targetZ: st.z + (dz / aimDist) * stepDist,
          pace: st.speedMps > 3.5 ? 'jog' : 'walk',
          facingOverrideDeg: headingDeg,
          dribbleStyle: null,
        });
      } else {
        actor.setMoveCommand({
          targetX: null,
          targetZ: null,
          facingOverrideDeg: headingDeg,
          dribbleStyle: null,
        });
      }
    }

    const ballState = ballEngine.getState();
    const preferredFoot =
      cmd.foot ??
      selectPreferredStrikeFoot(
        st.headingDeg,
        st.x,
        st.z,
        solvedTargetX,
        solvedTargetZ,
        ballState.x,
        ballState.z
      );
    const oneShotState = resolveScenarioStrikeOneShotState(cmd, ballState.y);
    const windupAlreadyStarted = Boolean(coopState?.startedWindupEventIds.has(cmd.id));
    if (windupAlreadyStarted) {
      coopState?.startedWindupEventIds.delete(cmd.id);
    }
    const techniqueShot = isShotTechniqueOneShotState(oneShotState);
    const triggerInfo = windupAlreadyStarted && actor.animationController.getActiveOneShotName() === oneShotState
      ? {
          durationSec: techniqueShot
            ? actor.animationController.getEffectiveOneShotDurationSec(oneShotState, preferredFoot)
            : 0.42,
          contactNormalizedTime: techniqueShot
            ? actor.animationController.getShotContactNormalizedTimeForState(oneShotState, preferredFoot)
            : 0,
          foot: preferredFoot,
        }
      : actor.animationController.triggerOneShot(
          oneShotState,
          deterministicReplay,
          preferredFoot
        );
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: cmd.type,
      animationState: oneShotState,
      targetX: solvedTargetX,
      targetZ: solvedTargetZ,
      targetActorId: cmd.type === 'pass' ? solvedTargetActorId : null,
      powerMps: solvedPower,
      loftMps: solvedLoft,
      curveSpin: solvedCurve,
      flightDurationSec: solvedFlightDurationSec,
      strikeFoot: triggerInfo.foot,
      contactNormalizedTime: triggerInfo.contactNormalizedTime,
      fallbackDurationSec: triggerInfo.durationSec,
    });
  } else if (cmd.type === 'header') {
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.0);
    const side = sideFromBall();
    const ball = ballEngine.getState();
    const rawTargetX = cmd.targetX ?? ball.x + (side === 'left' ? -2.5 : 2.5);
    const rawTargetZ = cmd.targetZ ?? ball.z + getTeamAttackDir(actor.team) * 8;
    const isDefensiveHeader = ['CB', 'RB', 'LB', 'CDM'].includes(actor.role);
    const safeHeaderTarget = isDefensiveHeader
      ? resolveSafeClearanceTarget({
          actorX: ball.x,
          actorZ: ball.z,
          attackDirection: getTeamAttackDir(actor.team),
          bounds: options?.bounds ?? MAYDAN_3D_PITCH_BOUNDS,
          targetX: rawTargetX,
          targetZ: rawTargetZ,
          direction: cmd.direction,
          preferredForwardDistanceM: 8,
        })
      : { x: rawTargetX, z: rawTargetZ };
    const targetX = safeHeaderTarget.x;
    const targetZ = safeHeaderTarget.z;
    const st = actor.getAgentState();
    const headingDeg = (Math.atan2(targetX - st.x, targetZ - st.z) * 180) / Math.PI;
    actor.setMoveCommand({
      targetX: null, targetZ: null, pace: 'jockey',
      facingOverrideDeg: headingDeg, isShielding: false, isIntercepting: false,
    });
    const triggerInfo = actor.animationController.triggerOneShot('header', deterministicReplay);
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'header',
      animationState: 'header',
      targetX,
      targetZ,
      powerMps: cmd.powerMps ?? 11.5,
      loftMps: cmd.loftMps ?? 4.2,
      curveSpin: cmd.curveSpin ?? 0,
      contactNormalizedTime: triggerInfo.contactNormalizedTime,
      fallbackDurationSec: triggerInfo.durationSec,
    });
  } else if (cmd.type === 'receive') {
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 0.5);
    const triggerInfo = actor.animationController.triggerOneShot('receive', deterministicReplay);
    actor.triggerProceduralReceiveCue(Math.max(0.36, triggerInfo.durationSec));
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'receive',
      contactNormalizedTime: triggerInfo.contactNormalizedTime,
      fallbackDurationSec: triggerInfo.durationSec,
    });
  }
}

/**
 * Advances a multi-player scenario by one deterministic substep (`dtSec`).
 * Reused identically by fixed-step live playback, timeline seeking reconstruction,
 * and deterministic frame-by-frame video export.
 */
export function stepScenarioSubstep(
  ctx: ScenarioTimelineContext,
  dtSec: number,
  options?: { allowLoop?: boolean; deterministicReplay?: boolean }
): ScenarioTickOutput {
  const allowLoop = options?.allowLoop ?? true;
  const deterministicReplay = options?.deterministicReplay ?? false;
  const scenario = ctx.scenarioEngine.getScenario();
  const bounds = ctx.bounds ?? scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const goalDimensions = ctx.goalDimensions ?? scenario.goalDimensions;
  ctx.ballEngine.setGoalDimensions(goalDimensions);
  const coopState = ctx.coopState;
  // Refresh one reusable roster index per substep; events and directives then resolve actors in O(1).
  const actorById = coopState?.actorById;
  if (actorById) {
    actorById.clear();
    for (const actor of ctx.actors) {
      if (!actorById.has(actor.id)) actorById.set(actor.id, actor);
    }
  }
  const tick = ctx.scenarioEngine.step(dtSec, false, { allowLoop });

  if (tick.didLoopReset) {
    resetScenarioActorsAndBall(
      ctx.scenarioEngine,
      ctx.actors,
      ctx.ballEngine,
      ctx.ballNode,
      ctx.ballShadowDisc,
      coopState
    );
  }

  const simTimeSec = ctx.scenarioEngine.getCurrentTimeSec();

  // 0b) Dynamic lead-time kick wind-up synced to (contactNormalizedTime * clipDurationSec / playbackSpeed)
  if (dtSec > 0 && coopState && scenario.enableLeadTimeWindup) {
    const ballBeforeWindup = ctx.ballEngine.getState();
    const ballLive =
      !ballBeforeWindup.disallowCarry &&
      ballBeforeWindup.fsmState !== 'OUT_OF_BOUNDS' &&
      ballBeforeWindup.fsmState !== 'GOAL';
    if (ballLive) {
      const upcomingKicks = evaluateUpcomingKickWindups(
        scenario.events,
        simTimeSec,
        Math.max(KICK_WINDUP_LEAD_SEC, 0.36)
      );
      for (const ev of upcomingKicks) {
        if (coopState.startedWindupEventIds.has(ev.id)) continue;
        if (ballBeforeWindup.ownerActorId !== ev.actorId) continue;
        const kicker = actorById?.get(ev.actorId) ?? ctx.actors.find((a) => a.id === ev.actorId);
        if (!kicker || kicker.animationController.hasActiveOneShot()) continue;
        const st = kicker.getAgentState();
        const preferredFoot =
          ev.foot ??
          selectPreferredStrikeFoot(
            st.headingDeg,
            st.x,
            st.z,
            ev.targetX,
            ev.targetZ,
            ballBeforeWindup.x,
            ballBeforeWindup.z
          );
        const oneShotState = resolveScenarioStrikeOneShotState(ev, ballBeforeWindup.y);
        const dynamicLeadSec = kicker.animationController.getLeadTimeForState(
          oneShotState,
          preferredFoot
        );
        const timeUntilKick = ev.timeSec - simTimeSec;
        if (timeUntilKick > dynamicLeadSec) {
          // Anti-zoning-out preparation: open hips smoothly toward the pass/shot target before wind-up
          if (
            timeUntilKick <= dynamicLeadSec + 0.32 &&
            st.speedMps < 1.2 &&
            ev.targetX !== undefined &&
            ev.targetZ !== undefined
          ) {
            const aimDeg = (Math.atan2(ev.targetX - st.x, ev.targetZ - st.z) * 180) / Math.PI;
            kicker.setMoveCommand({
              targetX: null,
              targetZ: null,
              pace: 'jockey',
              facingOverrideDeg: aimDeg,
              isShielding: false,
              isIntercepting: false,
            });
          }
          continue;
        }
        kicker.animationController.triggerOneShot(oneShotState, deterministicReplay, preferredFoot);
        coopState.startedWindupEventIds.add(ev.id);
        coopState.commandLockUntilByActor.set(kicker.id, ev.timeSec + 0.55);
      }
    }
  }

  // 1) Scenario events dispatch
  for (const ev of tick.triggeredEvents) {
    executeScenarioCommandOnActors(ev, ctx.actors, ctx.ballEngine, deterministicReplay, {
      bounds,
      goalDimensions,
      simTimeSec,
      coopState,
      actorById,
      ballNode: ctx.ballNode,
      ballShadowDisc: ctx.ballShadowDisc,
    });
    ctx.onScenarioEventExecuted?.(ev);
  }

  if (tick.triggeredCameraCue) {
    ctx.onCameraCue?.(tick.triggeredCameraCue);
  }

  if (dtSec > 0) {
    const currentBall = ctx.ballEngine.getState();
    const isBallDead =
      Boolean(currentBall.disallowCarry) ||
      currentBall.fsmState === 'OUT_OF_BOUNDS' ||
      currentBall.fsmState === 'GOAL';

    // 1b) Deterministic Role-Aware Team Cooperation (hysteresis-locked role memory + goal-side geometry)
    if (!isBallDead && scenario.enableTeamCooperation && ctx.actors.length > 2) {
      const coopActors = coopState ? coopState.scratchCoopActors : [];
      if (!coopState) coopActors.length = 0;
      for (let i = 0; i < ctx.actors.length; i++) {
        const a = ctx.actors[i]!;
        const st = a.getAgentState();
        const lockUntil = coopState?.commandLockUntilByActor.get(a.id) ?? -1;
        const isProtectedScriptedActor =
          lockUntil > simTimeSec ||
          (currentBall.fsmState === 'PASS_FLIGHT' && currentBall.intendedReceiverId === a.id) ||
          a.animationController.hasActiveOneShot();
        const input = coopActors[i];
        if (input) {
          input.id = a.id;
          input.team = a.team;
          input.role = a.role;
          input.x = st.x;
          input.z = st.z;
          input.vx = st.vx;
          input.vz = st.vz;
          input.speedMps = st.speedMps;
          input.headingDeg = st.headingDeg;
          input.hasBall = currentBall.ownerActorId === a.id;
          input.isExplicitlyCommanded = isProtectedScriptedActor;
        } else {
          coopActors.push({
            id: a.id,
            team: a.team,
            role: a.role,
            x: st.x,
            z: st.z,
            vx: st.vx,
            vz: st.vz,
            speedMps: st.speedMps,
            headingDeg: st.headingDeg,
            hasBall: currentBall.ownerActorId === a.id,
            isExplicitlyCommanded: isProtectedScriptedActor,
          });
        }
      }
      coopActors.length = ctx.actors.length;

      const directives = computeTeamCooperationDirectives({
        actors: coopActors,
        playerSpecs: scenario.players,
        ball: currentBall,
        bounds,
        goalDimensions,
        simTimeSec,
        memory: coopState?.coopMemory,
        lastPasserId: coopState?.lastPasserId ?? null,
        timeSinceLastPassSec:
          coopState && coopState.lastPassTimeSec >= 0
            ? Math.max(0, simTimeSec - coopState.lastPassTimeSec)
            : 99,
        enableGoalkeeperRushOut: scenario.enableGoalkeeperRushOut ??
          scenario.events.length === 0,
      });

      for (const dir of directives) {
        const actor = actorById?.get(dir.actorId) ?? ctx.actors.find((a) => a.id === dir.actorId);
        if (!actor) continue;
        actor.setMoveCommand({
          targetX: dir.targetX,
          targetZ: dir.targetZ,
          pace: dir.pace,
          facingOverrideDeg: dir.facingOverrideDeg,
          isShielding: false,
          isIntercepting: false,
        });
      }
    } else if (
      !isBallDead &&
      !scenario.enableTeamCooperation &&
      coopState &&
      coopState.heldActorIds.size === 0 &&
      ctx.actors.length > 4
    ) {
      // 1b-alt) Living Pitch ambient awareness for genuinely idle unscripted actors in choreographed episodes:
      // Keeps head/body facing the live ball with subtle bounded goal-side micro-shifts (<= 1.2m),
      // without ever hijacking actors still travelling toward a scripted targetX/targetZ or held in a freeze frame.
      for (let i = 0; i < ctx.actors.length; i++) {
        const actor = ctx.actors[i]!;
        const st = actor.getAgentState();
        const lockUntil = coopState.commandLockUntilByActor.get(actor.id) ?? -1;
        const hasPendingMoveTarget = st.targetX !== null || st.targetZ !== null;
        const isActiveScripted =
          coopState.heldActorIds.has(actor.id) ||
          lockUntil > simTimeSec ||
          hasPendingMoveTarget ||
          st.speedMps >= 0.35 ||
          actor.id === currentBall.ownerActorId ||
          (currentBall.fsmState === 'PASS_FLIGHT' && actor.id === currentBall.intendedReceiverId) ||
          actor.animationController.hasActiveOneShot();
        if (isActiveScripted) {
          coopState.ambientAnchorByActorId.set(actor.id, { x: st.x, z: st.z });
          continue;
        }
        let anchor = coopState.ambientAnchorByActorId.get(actor.id);
        if (!anchor) {
          anchor = { x: st.x, z: st.z };
          coopState.ambientAnchorByActorId.set(actor.id, anchor);
        }
        const ownGoalZ = actor.team === 'home' ? -bounds.halfLengthM : bounds.halfLengthM;
        const rawShiftX = Math.max(-0.9, Math.min(0.9, (currentBall.x - anchor.x) * 0.045));
        const rawShiftZ = Math.max(
          -0.65,
          Math.min(0.65, (currentBall.z - anchor.z) * 0.02 + (ownGoalZ - anchor.z) * 0.008)
        );
        const shiftDist = Math.hypot(rawShiftX, rawShiftZ);
        const clampScale = shiftDist > 1.2 ? 1.2 / shiftDist : 1.0;
        const ambX = Math.max(
          -bounds.halfWidthM + 0.6,
          Math.min(bounds.halfWidthM - 0.6, anchor.x + rawShiftX * clampScale)
        );
        const ambZ = Math.max(
          -bounds.halfLengthM + 0.6,
          Math.min(bounds.halfLengthM - 0.6, anchor.z + rawShiftZ * clampScale)
        );
        const distToAmb = Math.hypot(ambX - st.x, ambZ - st.z);
        const faceBallDeg = (Math.atan2(currentBall.x - st.x, currentBall.z - st.z) * 180) / Math.PI;
        actor.setMoveCommand({
          targetX: distToAmb > 0.18 ? ambX : null,
          targetZ: distToAmb > 0.18 ? ambZ : null,
          pace: distToAmb > 0.45 ? 'walk' : 'jockey',
          facingOverrideDeg: faceBallDeg,
          isShielding: false,
          isIntercepting: false,
        });
      }
    }

    // 1c) During PASS_FLIGHT, priority-override stale locks so intended receiver always traps cleanly
    if (!isBallDead && currentBall.fsmState === 'PASS_FLIGHT' && currentBall.intendedReceiverId) {
      const receiver =
        actorById?.get(currentBall.intendedReceiverId) ??
        ctx.actors.find((a) => a.id === currentBall.intendedReceiverId);
      if (receiver) {
        const activeOneShot = receiver.animationController.getActiveOneShotName();
        const isExecutingKick =
          activeOneShot === 'kick' ||
          activeOneShot === 'pass' ||
          activeOneShot === 'header' ||
          activeOneShot === 'defender_clear';
        if (!isExecutingKick) {
          // Clear any stale lock so an intended receiver never ignores an incoming pass
          coopState?.commandLockUntilByActor.delete(receiver.id);
          const rSt = receiver.getAgentState();
          const passTargetX = currentBall.passTargetX ?? currentBall.x;
          const passTargetZ = currentBall.passTargetZ ?? currentBall.z;
          const ballSpeed = Math.hypot(currentBall.vx, currentBall.vz);
          const distBallToTarget = Math.hypot(passTargetX - currentBall.x, passTargetZ - currentBall.z);
          // If a low ground through-ball decelerates short of the predicted spot, check back onto the live ball
          const isBallUnderhitOrSlow =
            currentBall.y < 0.55 && ballSpeed < 5.5 && distBallToTarget > 0.9;
          const aimX = isBallUnderhitOrSlow ? currentBall.x : passTargetX;
          const aimZ = isBallUnderhitOrSlow ? currentBall.z : passTargetZ;
          const distToTarget = Math.hypot(aimX - rSt.x, aimZ - rSt.z);
          const faceBallDeg = (Math.atan2(currentBall.x - rSt.x, currentBall.z - rSt.z) * 180) / Math.PI;
          receiver.setMoveCommand({
            targetX: distToTarget > 0.25 ? aimX : null,
            targetZ: distToTarget > 0.25 ? aimZ : null,
            pace: distToTarget > 1.8 ? 'sprint' : distToTarget > 0.55 ? 'jog' : 'jockey',
            facingOverrideDeg: faceBallDeg,
            isShielding: false,
            isIntercepting: false,
          });
        }
      }
    }

    // 2) Locomotion & separation
    for (const actor of ctx.actors) {
      if (deterministicReplay) {
        actor.stepDeterministicLocomotion(dtSec, bounds);
      } else {
        actor.stepAutonomousLocomotion(dtSec, false, bounds);
      }
    }

    if (ctx.actors.length > 1) {
      const bodies = coopState ? coopState.scratchBodies : [];
      for (let i = 0; i < ctx.actors.length; i++) {
        const st = ctx.actors[i]!.getAgentState();
        const body = bodies[i];
        if (body) {
          body.x = st.x;
          body.z = st.z;
          body.vx = st.vx;
          body.vz = st.vz;
        } else {
          bodies.push({ x: st.x, z: st.z, vx: st.vx, vz: st.vz });
        }
      }
      bodies.length = ctx.actors.length;
      resolveActorSeparations(bodies, 0.94, bounds);
      for (let i = 0; i < ctx.actors.length; i++) {
        const b = bodies[i];
        if (b) ctx.actors[i]!.applySeparationPosition(b.x, b.z, b.vx, b.vz);
      }

      // Parallel-running shoulder duels: use the same post-separation actor snapshots
      // in live play and deterministic reconstruction; a loser receives one capped nudge.
      for (let i = 0; i < ctx.actors.length; i++) {
        const actorA = ctx.actors[i]!;
        const stateA = actorA.getAgentState();
        for (let j = i + 1; j < ctx.actors.length; j++) {
          const actorB = ctx.actors[j]!;
          const stateB = actorB.getAgentState();
          const impact = resolveShoulderDuelImpact(
            {
              id: actorA.id,
              team: actorA.team,
              x: stateA.x,
              z: stateA.z,
              vx: stateA.vx,
              vz: stateA.vz,
              speedMps: stateA.speedMps,
              isShielding: stateA.isShielding,
            },
            {
              id: actorB.id,
              team: actorB.team,
              x: stateB.x,
              z: stateB.z,
              vx: stateB.vx,
              vz: stateB.vz,
              speedMps: stateB.speedMps,
              isShielding: stateB.isShielding,
            }
          );
          if (!impact.contact || !impact.loserId) continue;
          const loser = impact.loserId === actorA.id ? actorA : actorB;
          const loserState = loser.getAgentState();
          const headingRad = (loserState.headingDeg * Math.PI) / 180;
          const lateralVelocity = impact.nudgeX * Math.cos(headingRad) -
            impact.nudgeZ * Math.sin(headingRad);
          const stumbleDirection: -1 | 1 = lateralVelocity >= 0 ? 1 : -1;
          if (!loser.triggerPhysicalStumble(stumbleDirection, impact.stumbleDurationSec)) continue;

          const positionImpulse = Math.max(0, Math.min(0.14, impact.displacementM));
          const velocityImpulse = impact.intensity * 0.22;
          loser.applySeparationPosition(
            loserState.x + impact.nudgeX * positionImpulse,
            loserState.z + impact.nudgeZ * positionImpulse,
            loserState.vx + impact.nudgeX * velocityImpulse,
            loserState.vz + impact.nudgeZ * velocityImpulse
          );
        }
      }
    }

    // 3) Ball FSM step
    const normTimeMap = ctx.normTimeMap ?? new Map<string, number>();
    normTimeMap.clear();
    const proxies = coopState ? coopState.scratchProxies : [];
    if (!coopState) proxies.length = 0;
    for (let i = 0; i < ctx.actors.length; i++) {
      const actor = ctx.actors[i]!;
      normTimeMap.set(actor.id, actor.animationController.getActiveNormalizedTime());
      proxies[i] = actor.getBallProxy(proxies[i]);
    }
    proxies.length = ctx.actors.length;
    const ballAfterStep = ctx.ballEngine.step(
      dtSec,
      proxies,
      normTimeMap,
      ctx.ballNode,
      false,
      (receiverId) => {
        const receiver = actorById?.get(receiverId) ?? ctx.actors.find((a) => a.id === receiverId);
        receiver?.triggerProceduralReceiveCue(0.36);
      },
      bounds,
      ctx.ballShadowDisc,
      goalDimensions
    );

    // 3a) Trigger a single goal celebration on the scoring player's last touch.
    // This lives in the same fixed-step timeline used by preview, seek reconstruction and export.
    if (
      coopState &&
      !coopState.goalCelebrationTriggered &&
      ballAfterStep.fsmState === 'GOAL' &&
      ballAfterStep.goalScoredTeam
    ) {
      const scorer = ballAfterStep.lastTouchActorId
        ? actorById?.get(ballAfterStep.lastTouchActorId) ??
          ctx.actors.find((candidate) => candidate.id === ballAfterStep.lastTouchActorId) ?? null
        : ctx.actors.find((candidate) => candidate.team === ballAfterStep.goalScoredTeam && candidate.role === 'ST') ??
          ctx.actors.find((candidate) => candidate.team === ballAfterStep.goalScoredTeam) ?? null;
      if (scorer && scorer.team === ballAfterStep.goalScoredTeam) {
        scorer.animationController.triggerOneShot('celebration_goal', deterministicReplay);
        const scorerState = scorer.getAgentState();
        scorer.setMoveCommand({
          targetX: null,
          targetZ: null,
          pace: 'walk',
          facingOverrideDeg: scorerState.headingDeg,
          isShielding: false,
          isIntercepting: false,
          dribbleStyle: null,
        });
        coopState.commandLockUntilByActor.set(scorer.id, simTimeSec + 1.4);
      }
      coopState.goalCelebrationTriggered = true;
    }

    // 3b) Deterministic automatic first-time outlet / one-two return.
    // Only unscripted receivers are eligible; authored events and actor locks always win.
    // Automatic first-time / wall-pass logic is opt-in per scenario. Existing
    // authored scenes and legacy empty-event tests retain their established choreography.
    const automaticPassingEnabled = scenario.enableAutomaticPassing === true;
    if (
      automaticPassingEnabled &&
      coopState &&
      !ballAfterStep.disallowCarry &&
      (ballAfterStep.fsmState === 'TRAPPING' || ballAfterStep.fsmState === 'CARRIED') &&
      ballAfterStep.ownerActorId
    ) {
      const receiver = actorById?.get(ballAfterStep.ownerActorId) ??
        ctx.actors.find((candidate) => candidate.id === ballAfterStep.ownerActorId) ?? null;
      if (receiver) {
        const receiverLockUntil = coopState.commandLockUntilByActor.get(receiver.id) ?? -1;
        const hasUpcomingAuthoredAction = scenario.events.some((event) =>
          event.actorId === receiver.id &&
          event.timeSec >= simTimeSec - 1e-4
        );
        const eligible = receiverLockUntil <= simTimeSec &&
          !coopState.heldActorIds.has(receiver.id) &&
          !receiver.animationController.hasActiveOneShot() &&
          !hasUpcomingAuthoredAction;
        if (eligible) {
          const receiverState = receiver.getAgentState();
          const teamActors = ctx.actors.filter((candidate) => candidate.team === receiver.team && candidate.id !== receiver.id);
          const opponentActors = ctx.actors.filter((candidate) => candidate.team !== receiver.team);
          const teammates = teamActors.map((candidate) => {
            const state = candidate.getAgentState();
            return {
              id: candidate.id,
              team: candidate.team,
              x: state.x,
              z: state.z,
              vx: state.vx,
              vz: state.vz,
              speedMps: state.speedMps,
            };
          });
          const opponents = opponentActors.map((candidate) => {
            const state = candidate.getAgentState();
            return {
              id: candidate.id,
              team: candidate.team,
              x: state.x,
              z: state.z,
              vx: state.vx,
              vz: state.vz,
              speedMps: state.speedMps,
            };
          });
          const timeSincePreviousPass = coopState.lastPassTimeSec >= 0
            ? Math.max(0, simTimeSec - coopState.lastPassTimeSec)
            : Infinity;
          const decision = resolveAutomaticPassDecision({
            receiver: {
              id: receiver.id,
              team: receiver.team,
              x: receiverState.x,
              z: receiverState.z,
              vx: receiverState.vx,
              vz: receiverState.vz,
              speedMps: receiverState.speedMps,
            },
            teammates,
            opponents,
            lastPasserId: coopState.lastPasserId,
            timeSinceLastPassSec: timeSincePreviousPass,
            attackDirection: getTeamAttackDir(receiver.team),
          });
          if (decision) {
            const targetActor = actorById?.get(decision.targetActorId) ??
              ctx.actors.find((candidate) => candidate.id === decision.targetActorId) ?? null;
            if (targetActor) {
              const targetState = targetActor.getAgentState();
              const preferredFoot = selectPreferredStrikeFoot(
                receiverState.headingDeg,
                receiverState.x,
                receiverState.z,
                targetState.x,
                targetState.z,
                ballAfterStep.x,
                ballAfterStep.z
              );
              const passSolution = solveBallisticPass({
                fromX: receiverState.x,
                fromZ: receiverState.z,
                targetX: targetState.x,
                targetZ: targetState.z,
                receiver: {
                  x: targetState.x,
                  z: targetState.z,
                  vx: targetState.vx,
                  vz: targetState.vz,
                },
                passLoftType: 'one-touch',
                bounds,
              });
              const facingDeg = (Math.atan2(
                passSolution.targetX - receiverState.x,
                passSolution.targetZ - receiverState.z
              ) * 180) / Math.PI;
              const strike = receiver.animationController.triggerOneShot(
                'pass',
                deterministicReplay,
                preferredFoot
              );
              receiver.setMoveCommand({
                targetX: null,
                targetZ: null,
                pace: 'jockey',
                facingOverrideDeg: facingDeg,
                isShielding: false,
                isIntercepting: false,
                dribbleStyle: null,
              });
              ctx.ballEngine.queueContactAction({
                actorId: receiver.id,
                actionType: 'pass',
                animationState: 'pass',
                targetX: passSolution.targetX,
                targetZ: passSolution.targetZ,
                targetActorId: targetActor.id,
                flightDurationSec: passSolution.flightDurationSec,
                powerMps: passSolution.powerMps,
                loftMps: passSolution.loftMps,
                curveSpin: passSolution.curveSpin,
                strikeFoot: strike.foot,
                contactNormalizedTime: strike.contactNormalizedTime,
                fallbackDurationSec: strike.durationSec,
              });
              coopState.commandLockUntilByActor.set(receiver.id, simTimeSec + 0.65);
              coopState.lastPasserId = receiver.id;
              coopState.lastPassTimeSec = simTimeSec;
            }
          } else {
            // No safe first-time outlet: protect the ball instead of forcing a screened pass.
            let nearestOpponent = Infinity;
            let nearestOpponentX = receiverState.x;
            let nearestOpponentZ = receiverState.z;
            for (const opponent of opponents) {
              const distance = Math.hypot(
                opponent.x - receiverState.x,
                opponent.z - receiverState.z
              );
              if (distance < nearestOpponent) {
                nearestOpponent = distance;
                nearestOpponentX = opponent.x;
                nearestOpponentZ = opponent.z;
              }
            }
            if (nearestOpponent <= 2.0) {
              const faceAwayFromPressure = (Math.atan2(
                receiverState.x - nearestOpponentX,
                receiverState.z - nearestOpponentZ
              ) * 180) / Math.PI;
              receiver.setMoveCommand({
                targetX: null,
                targetZ: null,
                pace: 'jockey',
                facingOverrideDeg: faceAwayFromPressure,
                isShielding: true,
                isIntercepting: false,
                dribbleStyle: 'shield-carry',
              });
            }
          }
        }
      }
    }

    // 4) Facing / awareness sync
    const awarenessPeers = coopState ? coopState.scratchPeers : [];
    if (!coopState) awarenessPeers.length = 0;
    for (let i = 0; i < ctx.actors.length; i++) {
      awarenessPeers[i] = ctx.actors[i]!.getAwarenessPeerSnapshot(awarenessPeers[i]);
    }
    awarenessPeers.length = ctx.actors.length;
    for (const actor of ctx.actors) {
      actor.updateAwareness(awarenessPeers, ballAfterStep, dtSec);
    }
  }

  return tick;
}

/**
 * Reconstructs the complete multi-player scenario state (all actors, animation states/frames,
 * pairwise separations, ball physics/possession/spin, events, and active camera cue)
 * deterministically from t = 0 to `targetTimeSec`.
 */
export function reconstructScenarioAtTime(
  ctx: ScenarioTimelineContext,
  targetTimeSec: number,
  stepDtSec = FIXED_SCENARIO_STEP_DT_SEC
): ScenarioReconstructionResult {
  const scenario = ctx.scenarioEngine.getScenario();
  const coopState = ctx.coopState ?? createScenarioCoopRuntimeState();
  ctx.scenarioEngine.resetTimeline();
  resetScenarioActorsAndBall(
    ctx.scenarioEngine,
    ctx.actors,
    ctx.ballEngine,
    ctx.ballNode,
    ctx.ballShadowDisc,
    coopState
  );

  const plan = computeDeterministicTimelineSteps(targetTimeSec, scenario.durationSec, stepDtSec);
  let activeCameraCue: ScenarioCameraCue | null = scenario.cameraCues[0] ?? null;
  let executedEventCount = 0;
  let stepsRun = 0;

  const wrappedCtx: ScenarioTimelineContext = {
    ...ctx,
    coopState,
    onCameraCue: (cue) => {
      activeCameraCue = cue;
      ctx.onCameraCue?.(cue);
    },
    onScenarioEventExecuted: (ev) => {
      executedEventCount += 1;
      ctx.onScenarioEventExecuted?.(ev);
    },
  };

  // Fire any t = 0 events and initial camera cue without advancing physics
  stepScenarioSubstep(wrappedCtx, 0, { allowLoop: false, deterministicReplay: true });

  for (let i = 0; i < plan.fullSteps; i++) {
    stepScenarioSubstep(wrappedCtx, stepDtSec, {
      allowLoop: false,
      deterministicReplay: true,
    });
    stepsRun += 1;
  }

  if (plan.remainderSec > 0) {
    stepScenarioSubstep(wrappedCtx, plan.remainderSec, {
      allowLoop: false,
      deterministicReplay: true,
    });
    stepsRun += 1;
  }

  ctx.scenarioEngine.setExactTimeSec(plan.clampedTimeSec);

  for (const actor of ctx.actors) {
    actor.syncVisualStateFromSimulation();
  }

  if (ctx.ballNode) {
    const b = ctx.ballEngine.getState();
    ctx.ballNode.position.set(b.x, b.y, b.z);
  }

  return {
    targetTimeSec: plan.clampedTimeSec,
    activeCameraCue,
    executedEventCount,
    stepsRun,
  };
}
