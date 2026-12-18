import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { BallInteractionEngine } from './ballInteractionEngine';
import { selectPreferredStrikeFoot } from './ballPhysicsMath';
import { CharacterActor } from './characterActor';
import { resolveActorSeparations } from './locomotionMath';
import { solveBallisticPass } from './passingMath';
import {
  computeDeterministicTimelineSteps,
  FIXED_SCENARIO_STEP_DT_SEC,
  ScenarioTickOutput,
  TacticalScenarioEngine,
} from './tacticalScenarioEngine';
import { computeTeamCooperationDirectives } from './teamCooperationMath';
import {
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
  ScenarioCameraCue,
  ScenarioEventCommand,
  FootballOneShotState,
} from './types';

import { AwarenessPeerSnapshot } from './athleteReactionMath';
import { BallActorProxy } from './ballPhysicsMath';
import { TeamCoopActorInput } from './teamCooperationMath';

export interface ScenarioCooperationRuntimeState {
  commandLockUntilByActor: Map<string, number>;
  actorById: Map<string, CharacterActor>;
  lastPasserId: string | null;
  lastPassTimeSec: number;
  scratchCoopActors: TeamCoopActorInput[];
  scratchBodies: Array<{ x: number; z: number; vx: number; vz: number }>;
  scratchProxies: BallActorProxy[];
  scratchPeers: AwarenessPeerSnapshot[];
}

export function createScenarioCoopRuntimeState(): ScenarioCooperationRuntimeState {
  return {
    commandLockUntilByActor: new Map<string, number>(),
    actorById: new Map<string, CharacterActor>(),
    lastPasserId: null,
    lastPassTimeSec: -99,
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
    coopState.lastPasserId = null;
    coopState.lastPassTimeSec = -99;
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
    simTimeSec?: number;
    coopState?: ScenarioCooperationRuntimeState;
    actorById?: Map<string, CharacterActor>;
  }
): void {
  const actor = options?.actorById?.get(cmd.actorId) ?? actors.find((a) => a.id === cmd.actorId);
  if (!actor) return;

  const bounds = options?.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const simTimeSec = options?.simTimeSec ?? cmd.timeSec;
  const coopState = options?.coopState;

  const sideFromBall = (): 'left' | 'right' => {
    if (cmd.direction === 'left' || cmd.direction === 'right') return cmd.direction;
    const ball = ballEngine.getState();
    const headingRad = (actor.getAgentState().headingDeg * Math.PI) / 180;
    const rightX = Math.cos(headingRad);
    const rightZ = -Math.sin(headingRad);
    const lateral = (ball.x - actor.getAgentState().x) * rightX +
      (ball.z - actor.getAgentState().z) * rightZ;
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
    const side = sideFromBall();
    const state = cmd.type === 'goalkeeper_save'
      ? (side === 'left' ? 'goalkeeper_dive_left' : 'goalkeeper_dive_right')
      : cmd.type === 'goalkeeper_claim'
        ? 'goalkeeper_claim'
        : cmd.type === 'goalkeeper_punch'
          ? 'goalkeeper_punch'
          : cmd.type === 'defender_block'
            ? 'defender_block'
            : cmd.type === 'defender_tackle'
              ? (side === 'left' ? 'defender_tackle_left' : 'defender_tackle_right')
              : 'kick';
    const triggerInfo = actor.animationController.triggerOneShot(state, deterministicReplay,
      cmd.foot ?? (side === 'left' ? 'left' : 'right'));
    const actionType = cmd.type === 'goalkeeper_claim'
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
    const ballAtCommand = ballEngine.getState();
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
      if (cmd.targetX !== undefined && cmd.targetZ !== undefined) {
        contactTarget = { x: cmd.targetX, z: cmd.targetZ };
      } else {
        const st = actor.getAgentState();
        const heading = (st.headingDeg * Math.PI) / 180;
        const rightX = Math.cos(heading);
        const rightZ = -Math.sin(heading);
        const forwardX = Math.sin(heading);
        const forwardZ = Math.cos(heading);
        const lateral = cmd.direction === 'left' ? -3.2 : cmd.direction === 'right' ? 3.2 : 0;
        contactTarget = {
          x: st.x + forwardX * 17 + rightX * lateral,
          z: st.z + forwardZ * 17 + rightZ * lateral,
        };
      }
    }
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType,
      animationState: state,
      targetX: contactTarget?.x,
      targetZ: contactTarget?.z,
      powerMps: cmd.powerMps ?? (cmd.type === 'defender_clear' ? 17 : 5.2),
      loftMps: cmd.loftMps ?? (cmd.type === 'defender_clear'
        ? (cmd.direction === 'high' ? 3.4 : 2.2)
        : cmd.type === 'goalkeeper_punch' ? 2.7 : 0.25),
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
      pace: cmd.pace ?? (cmd.type === 'press' ? 'sprint' : 'jog'),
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
  } else if (cmd.type === 'goalkeeper_set') {
    const ball = ballEngine.getState();
    const state = actor.getAgentState();
    const facingDeg = cmd.facingDeg ?? (Math.atan2(ball.x - state.x, ball.z - state.z) * 180) / Math.PI;
    actor.setGoalkeeperReady(true);
    actor.setMoveCommand({
      targetX: cmd.targetX ?? null,
      targetZ: cmd.targetZ ?? null,
      pace: cmd.pace ?? 'jockey',
      facingOverrideDeg: facingDeg,
      isShielding: false,
      isIntercepting: false,
      dribbleStyle: null,
    });
  } else if (cmd.type === 'goalkeeper_save') {
    const ball = ballEngine.getState();
    const side = resolveScriptedBallSide(actor, ball, cmd.direction);
    const state: FootballOneShotState = side < 0 ? 'goalkeeper_dive_left' : 'goalkeeper_dive_right';
    const actorState = actor.getAgentState();
    const facingDeg = cmd.facingDeg ?? (Math.atan2(ball.x - actorState.x, ball.z - actorState.z) * 180) / Math.PI;
    actor.setGoalkeeperReady(false);
    actor.setMoveCommand({ targetX: null, targetZ: null, pace: 'walk', facingOverrideDeg: facingDeg });
    const trigger = actor.animationController.triggerOneShot(state, deterministicReplay, side < 0 ? 'left' : 'right');
    const target = scriptedDeflectionTarget(actor, ball, side, cmd.targetX, cmd.targetZ);
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'deflect',
      animationState: state,
      targetX: target.x,
      targetZ: target.z,
      powerMps: cmd.powerMps ?? 8.2,
      loftMps: cmd.loftMps ?? 1.35,
      contactNormalizedTime: trigger.contactNormalizedTime,
      fallbackDurationSec: trigger.durationSec,
    });
  } else if (cmd.type === 'goalkeeper_claim') {
    const ball = ballEngine.getState();
    const actorState = actor.getAgentState();
    const facingDeg = cmd.facingDeg ?? (Math.atan2(ball.x - actorState.x, ball.z - actorState.z) * 180) / Math.PI;
    actor.setGoalkeeperReady(false);
    actor.setMoveCommand({ targetX: null, targetZ: null, pace: 'walk', facingOverrideDeg: facingDeg });
    const trigger = actor.animationController.triggerOneShot('goalkeeper_claim', deterministicReplay);
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'trap',
      animationState: 'goalkeeper_claim',
      contactNormalizedTime: trigger.contactNormalizedTime,
      fallbackDurationSec: trigger.durationSec,
    });
  } else if (cmd.type === 'goalkeeper_punch') {
    const ball = ballEngine.getState();
    const side = resolveScriptedBallSide(actor, ball, cmd.direction);
    const actorState = actor.getAgentState();
    const facingDeg = cmd.facingDeg ?? (Math.atan2(ball.x - actorState.x, ball.z - actorState.z) * 180) / Math.PI;
    actor.setGoalkeeperReady(false);
    actor.setMoveCommand({ targetX: null, targetZ: null, pace: 'walk', facingOverrideDeg: facingDeg });
    const trigger = actor.animationController.triggerOneShot('goalkeeper_punch', deterministicReplay, side < 0 ? 'left' : 'right');
    const target = scriptedDeflectionTarget(actor, ball, side, cmd.targetX, cmd.targetZ);
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'deflect',
      animationState: 'goalkeeper_punch',
      targetX: target.x,
      targetZ: target.z,
      powerMps: cmd.powerMps ?? 9.5,
      loftMps: cmd.loftMps ?? 2.4,
      contactNormalizedTime: trigger.contactNormalizedTime,
      fallbackDurationSec: trigger.durationSec,
    });
  } else if (cmd.type === 'defender_tackle') {
    const ball = ballEngine.getState();
    const side = resolveScriptedBallSide(actor, ball, cmd.direction);
    const state: FootballOneShotState = side < 0 ? 'defender_tackle_left' : 'defender_tackle_right';
    if (coopState) coopState.commandLockUntilByActor.set(actor.id, simTimeSec + 1.1);
    actor.setMoveCommand({
      targetX: ball.x,
      targetZ: ball.z,
      pace: cmd.pace ?? 'sprint',
      facingOverrideDeg: cmd.facingDeg ?? null,
      isIntercepting: true,
      dribbleStyle: null,
    });
    const trigger = actor.animationController.triggerOneShot(state, deterministicReplay, side < 0 ? 'left' : 'right');
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'intercept',
      animationState: state,
      contactNormalizedTime: trigger.contactNormalizedTime,
      fallbackDurationSec: trigger.durationSec,
    });
  } else if (cmd.type === 'defender_block') {
    const ball = ballEngine.getState();
    const side = resolveScriptedBallSide(actor, ball, cmd.direction);
    const actorState = actor.getAgentState();
    const facingDeg = cmd.facingDeg ?? (Math.atan2(ball.x - actorState.x, ball.z - actorState.z) * 180) / Math.PI;
    actor.setMoveCommand({ targetX: null, targetZ: null, pace: 'jockey', facingOverrideDeg: facingDeg, isIntercepting: true });
    const trigger = actor.animationController.triggerOneShot('defender_block', deterministicReplay, side < 0 ? 'left' : 'right');
    const target = scriptedDeflectionTarget(actor, ball, side, cmd.targetX, cmd.targetZ);
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'deflect',
      animationState: 'defender_block',
      targetX: target.x,
      targetZ: target.z,
      powerMps: cmd.powerMps ?? 7.2,
      loftMps: cmd.loftMps ?? 0.65,
      contactNormalizedTime: trigger.contactNormalizedTime,
      fallbackDurationSec: trigger.durationSec,
    });
  } else if (cmd.type === 'defender_clear') {
    const ball = ballEngine.getState();
    const actorState = actor.getAgentState();
    const headingDeg = cmd.facingDeg ?? (cmd.targetX !== undefined && cmd.targetZ !== undefined
      ? (Math.atan2(cmd.targetX - actorState.x, cmd.targetZ - actorState.z) * 180) / Math.PI
      : actorState.headingDeg);
    actor.setMoveCommand({ targetX: null, targetZ: null, pace: 'walk', facingOverrideDeg: headingDeg });
    const foot = cmd.foot ?? selectPreferredStrikeFoot(actorState.headingDeg, actorState.x, actorState.z, cmd.targetX, cmd.targetZ, ball.x, ball.z);
    const trigger = actor.animationController.triggerOneShot('kick', deterministicReplay, foot);
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: 'clear',
      animationState: 'kick',
      targetX: cmd.targetX,
      targetZ: cmd.targetZ,
      powerMps: cmd.powerMps ?? 19.5,
      loftMps: cmd.loftMps ?? 4.3,
      strikeFoot: trigger.foot,
      contactNormalizedTime: trigger.contactNormalizedTime,
      fallbackDurationSec: trigger.durationSec,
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

    if (cmd.type === 'pass') {
      // Resolve moving receiver proxy if passing near a teammate
      let receiverProxy: { x: number; z: number; vx: number; vz: number } | null = null;
      if (cmd.targetX !== undefined && cmd.targetZ !== undefined) {
        let bestDist = 4.2;
        for (const peer of actors) {
          if (peer.id === actor.id || peer.team !== actor.team) continue;
          const pst = peer.getAgentState();
          const d = Math.hypot(pst.x - cmd.targetX, pst.z - cmd.targetZ);
          if (d < bestDist) {
            bestDist = d;
            receiverProxy = { x: pst.x, z: pst.z, vx: pst.vx, vz: pst.vz };
          }
        }
      }

      if (
        cmd.passLoftType ||
        cmd.desiredApexM !== undefined ||
        cmd.powerMps === undefined
      ) {
        const sol = solveBallisticPass({
          fromX: st.x,
          fromZ: st.z,
          targetX: cmd.targetX,
          targetZ: cmd.targetZ,
          receiver: receiverProxy,
          passLoftType: cmd.passLoftType,
          desiredApexM: cmd.desiredApexM,
          explicitPowerMps: cmd.powerMps,
          explicitLoftMps: cmd.loftMps,
          explicitCurveSpin: cmd.curveSpin,
          bounds,
        });
        solvedTargetX = sol.targetX;
        solvedTargetZ = sol.targetZ;
        solvedPower = sol.powerMps;
        solvedLoft = sol.loftMps;
        solvedCurve = sol.curveSpin;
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
    const oneShotState = cmd.type === 'shoot' ? 'kick' : 'pass';
    const triggerInfo = actor.animationController.triggerOneShot(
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
      powerMps: solvedPower,
      loftMps: solvedLoft,
      curveSpin: solvedCurve,
      strikeFoot: triggerInfo.foot,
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
      animationState: 'receive',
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

  for (const ev of tick.triggeredEvents) {
    executeScenarioCommandOnActors(ev, ctx.actors, ctx.ballEngine, deterministicReplay, {
      bounds,
      simTimeSec,
      coopState,
      actorById,
    });
    ctx.onScenarioEventExecuted?.(ev);
  }

  if (tick.triggeredCameraCue) {
    ctx.onCameraCue?.(tick.triggeredCameraCue);
  }

  if (dtSec > 0) {
    // Deterministic Role-Aware Team Cooperation (off-ball attacking runs, overlaps, pressing & cover)
    if (scenario.enableTeamCooperation && ctx.actors.length > 2) {
      const currentBall = ctx.ballEngine.getState();
      const coopActors = coopState ? coopState.scratchCoopActors : [];
      if (!coopState) coopActors.length = 0;
      for (let i = 0; i < ctx.actors.length; i++) {
        const a = ctx.actors[i]!;
        const st = a.getAgentState();
        const lockUntil = coopState?.commandLockUntilByActor.get(a.id) ?? -1;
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
          input.isExplicitlyCommanded = lockUntil > simTimeSec;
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
            isExplicitlyCommanded: lockUntil > simTimeSec,
          });
        }
      }
      coopActors.length = ctx.actors.length;

      const directives = computeTeamCooperationDirectives({
        actors: coopActors,
        playerSpecs: scenario.players,
        ball: currentBall,
        bounds,
        lastPasserId: coopState?.lastPasserId ?? null,
        timeSinceLastPassSec:
          coopState && coopState.lastPassTimeSec >= 0
            ? Math.max(0, simTimeSec - coopState.lastPassTimeSec)
            : 99,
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
    }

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
    }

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
      ctx.ballShadowDisc
    );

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
