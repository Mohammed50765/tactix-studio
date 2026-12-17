import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { BallInteractionEngine } from './ballInteractionEngine';
import { selectPreferredStrikeFoot } from './ballPhysicsMath';
import { CharacterActor } from './characterActor';
import { resolveFootballShotProfile } from './ballPhysicsMath';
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
} from './types';

export interface ScenarioCooperationRuntimeState {
  commandLockUntilByActor: Map<string, number>;
  lastPasserId: string | null;
  lastPassTimeSec: number;
}

export function createScenarioCoopRuntimeState(): ScenarioCooperationRuntimeState {
  return {
    commandLockUntilByActor: new Map<string, number>(),
    lastPasserId: null,
    lastPassTimeSec: -99,
  };
}

function estimateScriptedMovementLockSec(
  pace: ScenarioEventCommand['pace'],
  distanceM: number
): number {
  // Lock the authored run for its estimated travel time. A fixed 1.55s lock lets
  // cooperative AI overwrite long overlaps/recovery runs before the player arrives.
  const speedMps =
    pace === 'sprint' ? 5.8 :
    pace === 'jog' ? 3.7 :
    pace === 'jockey' ? 2.5 :
    pace === 'backward' ? 1.8 : 1.45;
  return Math.max(1.55, Math.min(6.5, (Math.max(0, distanceM) / speedMps) * 1.25 + 0.45));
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
  for (const spec of scenario.players) {
    const actor = actors.find((a) => a.id === spec.id);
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
  }
): void {
  const actor = actors.find((a) => a.id === cmd.actorId);
  if (!actor) return;

  const bounds = options?.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const simTimeSec = options?.simTimeSec ?? cmd.timeSec;
  const coopState = options?.coopState;

  if (cmd.type === 'move' || cmd.type === 'press') {
    const current = actor.getAgentState();
    const targetX = cmd.targetX ?? current.x;
    const targetZ = cmd.targetZ ?? current.z;
    const pace = cmd.pace ?? (cmd.type === 'press' ? 'sprint' : 'jog');
    if (coopState) {
      const distance = Math.hypot(targetX - current.x, targetZ - current.z);
      coopState.commandLockUntilByActor.set(
        actor.id,
        simTimeSec + Math.max(
          estimateScriptedMovementLockSec(pace, distance),
          Math.max(0, cmd.commandLockDurationSec ?? 0)
        )
      );
    }
    actor.setMoveCommand({
      targetX,
      targetZ,
      pace,
      facingOverrideDeg: cmd.facingDeg ?? null,
      isShielding: false,
      isIntercepting: cmd.type === 'press',
      dribbleStyle: cmd.dribbleStyle ?? null,
    });
  } else if (cmd.type === 'dribble') {
    // A dribble is a carrier movement command, not a pass/shot one-shot.
    // Keep it locked against team-cooperation overrides while the scripted carry is active.
    const st = actor.getAgentState();
    const headingRad = (cmd.facingDeg ?? st.headingDeg) * (Math.PI / 180);
    const fallbackDistance = cmd.pace === 'sprint' ? 5.2 : cmd.pace === 'walk' ? 2.4 : 3.8;
    const targetX = cmd.targetX ?? st.x + Math.sin(headingRad) * fallbackDistance;
    const targetZ = cmd.targetZ ?? st.z + Math.cos(headingRad) * fallbackDistance;
    if (coopState) {
      const distance = Math.hypot(targetX - st.x, targetZ - st.z);
      coopState.commandLockUntilByActor.set(
        actor.id,
        simTimeSec + Math.max(
          estimateScriptedMovementLockSec(cmd.pace ?? 'jog', distance),
          Math.max(0, cmd.commandLockDurationSec ?? 0)
        )
      );
    }
    const dx = targetX - st.x;
    const dz = targetZ - st.z;
    const targetHeadingDeg = Math.hypot(dx, dz) > 0.12
      ? (Math.atan2(dx, dz) * 180) / Math.PI
      : st.headingDeg;
    actor.setMoveCommand({
      targetX,
      targetZ,
      pace: cmd.pace ?? 'jog',
      facingOverrideDeg: cmd.facingDeg ?? targetHeadingDeg,
      isShielding: false,
      isIntercepting: false,
      // Null lets BallPhysics choose a contextual close-control / cut / beat-defender style.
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
  } else if (cmd.type === 'pass' || cmd.type === 'shoot') {
    const liveBall = ballEngine.getState();
    const carrierState = actor.getAgentState();
    const carrierDistance = Math.hypot(liveBall.x - carrierState.x, liveBall.z - carrierState.z);
    if (
      liveBall.ownerActorId !== actor.id ||
      liveBall.possessionState !== 'controlled' ||
      carrierDistance > 1.45
    ) {
      // Timeline commands are choreography hints, not permission to create a ball at
      // an arbitrary player's feet. Ignore stale passes/shots and let real possession win.
      return;
    }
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
      if (cmd.targetActorId) {
        const namedReceiver = actors.find(
          (peer) => peer.id === cmd.targetActorId && peer.id !== actor.id && peer.team === actor.team
        );
        if (namedReceiver) {
          const pst = namedReceiver.getAgentState();
          const receiveX = cmd.targetX ?? pst.x;
          const receiveZ = cmd.targetZ ?? pst.z;
          const receiveDistance = Math.hypot(receiveX - pst.x, receiveZ - pst.z);
          const receivePace = receiveDistance > 3.5 ? 'sprint' : 'jog';
          const faceBallDeg = (Math.atan2(st.x - receiveX, st.z - receiveZ) * 180) / Math.PI;

          // A named pass is also an off-ball movement instruction. Do not let the
          // support AI pull the receiver away from the actual reception corridor.
          namedReceiver.setMoveCommand({
            targetX: receiveX,
            targetZ: receiveZ,
            pace: receivePace,
            facingOverrideDeg: faceBallDeg,
            isShielding: false,
            isIntercepting: false,
            dribbleStyle: null,
          });
          const approachLockSec = estimateScriptedMovementLockSec(receivePace, receiveDistance);
          if (coopState) {
            const previousLock = coopState.commandLockUntilByActor.get(namedReceiver.id) ?? -1;
            coopState.commandLockUntilByActor.set(
              namedReceiver.id,
              Math.max(previousLock, simTimeSec + approachLockSec)
            );
          }
          // The scripted target point is already the pass lead. Avoid adding current
          // velocity a second time, which can send the ball beyond a receiver who is braking.
          receiverProxy = { x: receiveX, z: receiveZ, vx: 0, vz: 0 };
        }
      } else if (cmd.targetX !== undefined && cmd.targetZ !== undefined) {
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
        cmd.targetActorId ||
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

        // Keep a named receiver moving into the pass corridor until the ball can
        // physically reach them. Team-cooperation AI resumes immediately afterward.
        if (cmd.targetActorId && coopState) {
          const previousLock = coopState.commandLockUntilByActor.get(cmd.targetActorId) ?? -1;
          coopState.commandLockUntilByActor.set(
            cmd.targetActorId,
            Math.max(previousLock, simTimeSec + sol.flightDurationSec + 0.65)
          );
        }
      }
    }

    if (solvedTargetX !== undefined && solvedTargetZ !== undefined) {
      const dx = solvedTargetX - st.x;
      const dz = solvedTargetZ - st.z;
      const headingDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
      const aimDist = Math.hypot(dx, dz);
      // Preserve a brief natural approach stride into the supporting plant foot for moving strikes
      if (st.speedMps > 1.2 && aimDist > 1.2) {
        const stepDist = Math.min(0.65, st.speedMps * 0.14);
        actor.setMoveCommand({
          targetX: st.x + (dx / aimDist) * stepDist,
          targetZ: st.z + (dz / aimDist) * stepDist,
          pace: 'walk',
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
    if (cmd.type === 'shoot') {
      const shotTargetX = solvedTargetX ?? 0;
      const shotTargetZ =
        solvedTargetZ ?? (actor.team === 'home' ? bounds.halfLengthM : -bounds.halfLengthM);
      const profile = resolveFootballShotProfile({
        fromX: st.x,
        fromZ: st.z,
        targetX: shotTargetX,
        targetZ: shotTargetZ,
        actorSpeedMps: st.speedMps,
        technique: cmd.shotTechnique ?? 'auto',
      });
      solvedPower = cmd.powerMps ?? profile.powerMps;
      solvedLoft = cmd.loftMps ?? profile.loftMps;
      solvedCurve = cmd.curveSpin ?? profile.curveSpin;
      solvedTargetX = shotTargetX;
      solvedTargetZ = shotTargetZ;
    }

    const triggerInfo = actor.animationController.triggerOneShot(
      oneShotState,
      deterministicReplay,
      preferredFoot
    );
    ballEngine.queueContactAction({
      actorId: actor.id,
      actionType: cmd.type,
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
    const liveBall = ballEngine.getState();
    const receiverState = actor.getAgentState();
    const receiverDistance = Math.hypot(liveBall.x - receiverState.x, liveBall.z - receiverState.z);
    if (liveBall.ownerActorId !== null || receiverDistance > 1.55 || liveBall.y > 1.8) {
      // A receive animation may cushion a real arriving ball; it may not summon one.
      return;
    }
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
  const coopState = ctx.coopState;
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
      const directives = computeTeamCooperationDirectives({
        actors: ctx.actors.map((a) => {
          const st = a.getAgentState();
          const lockUntil = coopState?.commandLockUntilByActor.get(a.id) ?? -1;
          return {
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
          };
        }),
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
        const actor = ctx.actors.find((a) => a.id === dir.actorId);
        if (!actor) continue;
        const actorState = actor.getAgentState();
        const isNearBall =
          Math.hypot(actorState.x - currentBall.x, actorState.z - currentBall.z) <= 2.35;
        actor.setMoveCommand({
          targetX: dir.targetX,
          targetZ: dir.targetZ,
          pace: dir.pace,
          facingOverrideDeg: dir.facingOverrideDeg,
          isShielding: false,
          // A pressing defender only enters a tackle/interception stance inside challenge range.
          isIntercepting:
            dir.behaviorTag === 'press-carrier' &&
            currentBall.ownerActorId !== actor.id &&
            isNearBall,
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
      const bodies = ctx.actors.map((a) => {
        const st = a.getAgentState();
        return { x: st.x, z: st.z, vx: st.vx, vz: st.vz };
      });
      resolveActorSeparations(bodies, 1.02, bounds);
      ctx.actors.forEach((a, idx) => {
        const b = bodies[idx];
        if (b) a.applySeparationPosition(b.x, b.z, b.vx, b.vz);
      });
    }

    const normTimeMap = ctx.normTimeMap ?? new Map<string, number>();
    normTimeMap.clear();
    for (const actor of ctx.actors) {
      normTimeMap.set(actor.id, actor.animationController.getActiveNormalizedTime());
    }
    const proxies = ctx.actors.map((a) => a.getBallProxy());
    const ballAfterStep = ctx.ballEngine.step(
      dtSec,
      proxies,
      normTimeMap,
      ctx.ballNode,
      false,
      (receiverId) => {
        const receiver = ctx.actors.find((a) => a.id === receiverId);
        receiver?.triggerProceduralReceiveCue(0.36);
      },
      bounds,
      ctx.ballShadowDisc
    );

    const awarenessPeers = ctx.actors.map((a) => a.getAwarenessPeerSnapshot());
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
