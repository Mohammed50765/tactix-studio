import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from './ballInteractionEngine';
import { CharacterActor } from './characterActor';
import {
  buildFormationPlayers,
  MATCH_FORMAT_PRESETS,
} from './matchFormats';
import {
  createScenarioCoopRuntimeState,
  reconstructScenarioAtTime,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from './scenarioTimeline';
import { getGoalMouthBounds } from './stadiumSpec';
import {
  FIXED_SCENARIO_STEP_DT_SEC,
  TacticalScenarioEngine,
} from './tacticalScenarioEngine';
import {
  TacticalScenarioDefinition,
} from './types';

function buildFullFlowScenario(format: '6v6' | '7v7'): TacticalScenarioDefinition {
  const preset = MATCH_FORMAT_PRESETS[format];
  const bounds = preset.playableBounds;
  const homePlayers = buildFormationPlayers({
    format,
    team: 'home',
    formationName: preset.defaultHomeFormation,
    idPrefix: 'home',
    ballOwnerSlotIndex: 1,
  });
  const awayPlayers = buildFormationPlayers({
    format,
    team: 'away',
    formationName: preset.defaultAwayFormation,
    idPrefix: 'away',
  });

  // Shift home attacking spine into clear forward lanes and away defenders goal-side
  const carrier = homePlayers[1]!; // LB/CB starts with ball
  const mid = homePlayers[3]!; // CM/LW
  const striker = homePlayers[homePlayers.length - 1]!; // ST

  carrier.startX = -4.0;
  carrier.startZ = -bounds.halfLengthM * 0.42;
  carrier.startHeadingDeg = 10;

  mid.startX = 3.2;
  mid.startZ = -bounds.halfLengthM * 0.14;
  mid.startHeadingDeg = 0;

  striker.startX = -1.2;
  striker.startZ = bounds.halfLengthM * 0.24;
  striker.startHeadingDeg = 0;

  // Place away defenders goal-side of home attackers with realistic spacing
  const awayGoalZ = bounds.halfLengthM;
  const awayOutfield = awayPlayers.filter((p) => p.role !== 'GK');
  if (awayOutfield[0]) {
    awayOutfield[0].startX = -2.2;
    awayOutfield[0].startZ = bounds.halfLengthM * 0.05;
    awayOutfield[0].startHeadingDeg = 180;
  }
  if (awayOutfield[1]) {
    awayOutfield[1].startX = 2.6;
    awayOutfield[1].startZ = bounds.halfLengthM * 0.32;
    awayOutfield[1].startHeadingDeg = 180;
  }
  if (awayOutfield[2]) {
    awayOutfield[2].startX = -3.8;
    awayOutfield[2].startZ = bounds.halfLengthM * 0.56;
    awayOutfield[2].startHeadingDeg = 180;
  }
  const awayGk = awayPlayers.find((p) => p.role === 'GK');
  if (awayGk) {
    // Keep GK offset toward far post so scripted clinical finish cleanly enters goal net
    awayGk.startX = 1.65;
    awayGk.startZ = awayGoalZ - 1.1;
    awayGk.startHeadingDeg = 180;
  }

  return {
    id: `integrity-${format}-flow`,
    category: 'attacking',
    titleAr: `اختبار تكامل تدفق المباراة ${format}`,
    titleEn: `Match Flow Integrity ${format}`,
    descriptionAr: 'تسلسل كامل: مراوغة ثم تمريرتين مع استلام ثم تسديدة وهدف.',
    descriptionEn: 'Full sequence: dribble -> pass 1 -> trap -> dribble -> pass 2 -> trap -> shot -> goal.',
    durationSec: 11.0,
    loop: false,
    matchFormat: format,
    homeFormation: preset.defaultHomeFormation,
    awayFormation: preset.defaultAwayFormation,
    pitchBounds: bounds,
    goalDimensions: preset.goalDimensions,
    enableTeamCooperation: true,
    ballStart: {
      x: carrier.startX,
      y: 0.115,
      z: carrier.startZ + 0.52,
      ownerActorId: carrier.id,
    },
    players: [...homePlayers, ...awayPlayers],
    events: [
      {
        id: 'ev_dribble_1',
        timeSec: 0.15,
        actorId: carrier.id,
        type: 'move',
        targetX: -2.2,
        targetZ: -bounds.halfLengthM * 0.28,
        pace: 'jog',
        dribbleStyle: 'close-control',
      },
      {
        id: 'ev_pass_1',
        timeSec: 1.5,
        actorId: carrier.id,
        targetActorId: mid.id,
        type: 'pass',
        targetX: mid.startX,
        targetZ: mid.startZ,
        passLoftType: 'ground-short',
      },
      {
        id: 'ev_dribble_2',
        timeSec: 3.1,
        actorId: mid.id,
        type: 'move',
        targetX: 2.0,
        targetZ: bounds.halfLengthM * 0.04,
        pace: 'jog',
        dribbleStyle: 'close-control',
      },
      {
        id: 'ev_pass_2',
        timeSec: 4.5,
        actorId: mid.id,
        targetActorId: striker.id,
        type: 'pass',
        targetX: striker.startX,
        targetZ: striker.startZ + 2.5,
        passLoftType: 'ground-medium',
      },
      {
        id: 'ev_dribble_3',
        timeSec: 6.2,
        actorId: striker.id,
        type: 'move',
        targetX: -0.6,
        targetZ: bounds.halfLengthM * 0.54,
        pace: 'jog',
        dribbleStyle: 'close-control',
      },
      {
        id: 'ev_shot_goal',
        timeSec: 7.4,
        actorId: striker.id,
        type: 'shoot',
        targetX: -Math.min(1.2, preset.goalDimensions.widthM * 0.3),
        targetZ: awayGoalZ + 0.1,
        powerMps: 24.5,
      },
    ],
    cameraCues: [
      { timeSec: 0, preset: 'broadcast', focusActorId: 'ball' },
    ],
    markers: [],
  };
}

interface MatchFlowTelemetry {
  format: '6v6' | '7v7';
  maxBallCarrierDistance: number;
  passCountCompleted: number;
  maxPassArrivalError: number;
  shotCrossedGoalLine: boolean;
  shotCrossX: number | null;
  shotCrossY: number | null;
  shotInGoalNet: boolean;
  goalScoredTeam: string | null;
  goalCelebrationTriggered: boolean;
  minPlayerToPlayerDistance: number;
  defenderGoalSideRatio: number;
  presserFacingAlignment: number;
  stalledDefenderTicks: number;
  nonFiniteDetected: number;
  determinismExactMatch: boolean;
}

function runMatchFlowVerification(format: '6v6' | '7v7'): MatchFlowTelemetry {
  const scenario = buildFullFlowScenario(format);
  const bounds = scenario.pitchBounds!;
  const awayGoalBounds = getGoalMouthBounds('away', bounds, scenario.goalDimensions);

  const engine = new NullEngine();
  const scene = new Scene(engine);
  const scenarioEngine = new TacticalScenarioEngine('single-player-lab');
  scenarioEngine.loadScenarioDefinition(scenario);
  const ballEngine = new BallInteractionEngine();
  ballEngine.setGoalDimensions(scenario.goalDimensions);
  const ballNode = new TransformNode(`ball_${format}`, scene);
  const actors = scenario.players.map((p) => new CharacterActor(p, scene));
  const coopState = createScenarioCoopRuntimeState();
  const ctx = {
    scenarioEngine,
    actors,
    ballEngine,
    ballNode,
    bounds,
    goalDimensions: scenario.goalDimensions,
    coopState,
  };

  try {
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, ballNode, null, coopState);

    let maxBallCarrierDistance = 0;
    let passCountCompleted = 0;
    let maxPassArrivalError = 0;
    let activePassTargetId: string | null = null;
    let activePassTargetX = 0;
    let activePassTargetZ = 0;
    let sawActivePassFlight = false;

    let shotCrossedGoalLine = false;
    let shotCrossX: number | null = null;
    let shotCrossY: number | null = null;
    let prevBallZ = ballEngine.getState().z;
    let prevBallX = ballEngine.getState().x;
    let prevBallY = ballEngine.getState().y;

    let minPlayerToPlayerDistance = Infinity;
    let defGoalSideSamples = 0;
    let defGoalSideTotal = 0;
    let presserAlignSum = 0;
    let presserAlignSamples = 0;
    let stalledDefenderTicks = 0;
    let nonFiniteDetected = 0;

    const totalSteps = Math.floor(scenario.durationSec / FIXED_SCENARIO_STEP_DT_SEC);

    for (let step = 0; step < totalSteps; step++) {
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });

      const ball = ballEngine.getState();

      // 6) Zero NaN/Infinity check on ball & camera weighted focus
      if (
        !Number.isFinite(ball.x) ||
        !Number.isFinite(ball.y) ||
        !Number.isFinite(ball.z) ||
        !Number.isFinite(ball.vx) ||
        !Number.isFinite(ball.vy) ||
        !Number.isFinite(ball.vz)
      ) {
        nonFiniteDetected += 1;
      }

      // 1) Ball-carrier tether distance check on EVERY CARRIED frame
      if (ball.fsmState === 'CARRIED' && ball.ownerActorId) {
        const owner = actors.find((a) => a.id === ball.ownerActorId);
        if (owner) {
          const st = owner.getAgentState();
          const d = Math.hypot(ball.x - st.x, ball.z - st.z);
          if (d > maxBallCarrierDistance) maxBallCarrierDistance = d;
        }
      }

      // 2) Track pass arrival error upon completion (ball distance to intended receiver feet at trap)
      if (ball.fsmState === 'PASS_FLIGHT' && ball.intendedReceiverId) {
        sawActivePassFlight = true;
        activePassTargetId = ball.intendedReceiverId;
        activePassTargetX = ball.passTargetX ?? ball.x;
        activePassTargetZ = ball.passTargetZ ?? ball.z;
      } else if (sawActivePassFlight && activePassTargetId && (ball.fsmState === 'TRAPPING' || ball.fsmState === 'CARRIED')) {
        if (ball.ownerActorId === activePassTargetId) {
          const rec = actors.find((a) => a.id === activePassTargetId);
          const rst = rec?.getAgentState();
          const distToTarget = Math.hypot(ball.x - activePassTargetX, ball.z - activePassTargetZ);
          const distToRec = rst ? Math.hypot(ball.x - rst.x, ball.z - rst.z) : distToTarget;
          const err = Math.min(distToTarget, distToRec);
          console.log(`[PassComplete ${format}] to=${activePassTargetId} distToTarget=${distToTarget.toFixed(3)}m distToRec=${distToRec.toFixed(3)}m`);
          if (err > maxPassArrivalError) maxPassArrivalError = err;
          passCountCompleted += 1;
        }
        sawActivePassFlight = false;
        activePassTargetId = null;
      }

      // 3) Check valid goal-plane crossing during SHOT_FLIGHT
      if (!shotCrossedGoalLine && prevBallZ < awayGoalBounds.goalLineZ && ball.z >= awayGoalBounds.goalLineZ) {
        const denom = ball.z - prevBallZ;
        const frac = denom > 1e-6 ? Math.max(0, Math.min(1, (awayGoalBounds.goalLineZ - prevBallZ) / denom)) : 1;
        shotCrossX = prevBallX + (ball.x - prevBallX) * frac;
        shotCrossY = prevBallY + (ball.y - prevBallY) * frac;
        shotCrossedGoalLine =
          Math.abs(shotCrossX) <= awayGoalBounds.halfWidthM &&
          shotCrossY >= 0 &&
          shotCrossY <= awayGoalBounds.heightM;
      }

      // 4) Pairwise separation + NaN check on all actors
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i]!.getAgentState();
        if (
          !Number.isFinite(a.x) ||
          !Number.isFinite(a.z) ||
          !Number.isFinite(a.vx) ||
          !Number.isFinite(a.vz) ||
          !Number.isFinite(a.headingDeg)
        ) {
          nonFiniteDetected += 1;
        }
        for (let j = i + 1; j < actors.length; j++) {
          const b = actors[j]!.getAgentState();
          const d = Math.hypot(b.x - a.x, b.z - a.z);
          if (d < minPlayerToPlayerDistance) minPlayerToPlayerDistance = d;
        }
      }

      // 5) Defender goal-side discipline (defensive roles: CB/LB/RB/CDM), presser facing alignment & active movement
      if (ball.fsmState === 'CARRIED' || ball.fsmState === 'TRAPPING') {
        const awayOutfield = actors.filter((a) => a.team === 'away' && a.role !== 'GK');
        const awayDefRoles = awayOutfield.filter(
          (a) => a.role === 'CB' || a.role === 'LB' || a.role === 'RB' || a.role === 'CDM'
        );
        for (const def of awayDefRoles) {
          const dst = def.getAgentState();
          // Goal-side of ball: away defends +halfLengthM so defender.z >= ball.z - 0.5
          defGoalSideTotal += 1;
          if (dst.z >= ball.z - 0.5) defGoalSideSamples += 1;
        }

        let nearestDef = awayOutfield[0] ?? null;
        let nearestDist = Infinity;
        for (const def of awayOutfield) {
          const dst = def.getAgentState();
          const d = Math.hypot(dst.x - ball.x, dst.z - ball.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearestDef = def;
          }
        }
        if (nearestDef) {
          const pst = nearestDef.getAgentState();
          const toBallX = ball.x - pst.x;
          const toBallZ = ball.z - pst.z;
          const toBallLen = Math.hypot(toBallX, toBallZ);
          if (toBallLen > 0.2) {
            const hRad = (pst.headingDeg * Math.PI) / 180;
            const fwdX = Math.sin(hRad);
            const fwdZ = Math.cos(hRad);
            const align = (fwdX * toBallX + fwdZ * toBallZ) / toBallLen;
            presserAlignSum += align;
            presserAlignSamples += 1;
          }
          // Count stalled ticks only when presser is far from target stand-off (> 2.6m) while ball is moving
          const ballSpeed = Math.hypot(ball.vx, ball.vz);
          if (nearestDist > 2.6 && ballSpeed > 1.0 && pst.speedMps < 0.05) {
            stalledDefenderTicks += 1;
          }
        }
      }

      prevBallX = ball.x;
      prevBallY = ball.y;
      prevBallZ = ball.z;
    }

    const finalBall = ballEngine.getState();
    const goalCelebrationTriggered = coopState.goalCelebrationTriggered;

    // Determinism check: reconstruct at t = 6.0s twice and compare byte-for-byte
    reconstructScenarioAtTime(ctx, 6.0, FIXED_SCENARIO_STEP_DT_SEC);
    const snapA = JSON.stringify({
      ball: ballEngine.getState(),
      actors: actors.map((a) => a.getAgentState()),
    });
    reconstructScenarioAtTime(ctx, 6.0, FIXED_SCENARIO_STEP_DT_SEC);
    const snapB = JSON.stringify({
      ball: ballEngine.getState(),
      actors: actors.map((a) => a.getAgentState()),
    });

    return {
      format,
      maxBallCarrierDistance: Number(maxBallCarrierDistance.toFixed(4)),
      passCountCompleted,
      maxPassArrivalError: Number(maxPassArrivalError.toFixed(4)),
      shotCrossedGoalLine,
      shotCrossX: shotCrossX !== null ? Number(shotCrossX.toFixed(3)) : null,
      shotCrossY: shotCrossY !== null ? Number(shotCrossY.toFixed(3)) : null,
      shotInGoalNet: Boolean(finalBall.inGoalNet),
      goalScoredTeam: finalBall.goalScoredTeam ?? null,
      goalCelebrationTriggered,
      minPlayerToPlayerDistance: Number(minPlayerToPlayerDistance.toFixed(4)),
      defenderGoalSideRatio: Number(
        (defGoalSideTotal > 0 ? defGoalSideSamples / defGoalSideTotal : 1).toFixed(4)
      ),
      presserFacingAlignment: Number(
        (presserAlignSamples > 0 ? presserAlignSum / presserAlignSamples : 1).toFixed(4)
      ),
      stalledDefenderTicks,
      nonFiniteDetected,
      determinismExactMatch: snapA === snapB,
    };
  } finally {
    for (const a of actors) a.dispose();
    scene.dispose();
    engine.dispose();
  }
}

for (const format of ['6v6', '7v7'] as const) {
  test(`matchFlowIntegrity (${format}): full dribble -> pass 1 -> trap -> dribble -> pass 2 -> trap -> shot -> goal`, (t) => {
    const telemetry = runMatchFlowVerification(format);
    console.log(`[MatchFlowIntegrity ${format}]`, JSON.stringify(telemetry));
    t.diagnostic(`[MatchFlowIntegrity ${format}] ${JSON.stringify(telemetry)}`);

    // 1. Hard-locked ball carrier distance
    assert.ok(
      telemetry.maxBallCarrierDistance <= 0.65,
      `Expected maxBallCarrierDistance <= 0.65m, got ${telemetry.maxBallCarrierDistance}m`
    );

    // 2. Pass completion & arrival accuracy
    assert.ok(
      telemetry.passCountCompleted >= 2,
      `Expected >= 2 completed passes, got ${telemetry.passCountCompleted}`
    );
    assert.ok(
      telemetry.maxPassArrivalError <= 0.45,
      `Expected maxPassArrivalError <= 0.45m, got ${telemetry.maxPassArrivalError}m`
    );

    // 3. Goal-bound shot crosses valid goal mouth and settles inside net
    assert.equal(telemetry.shotCrossedGoalLine, true, 'Shot must cross valid goal plane within width & height');
    assert.equal(telemetry.shotInGoalNet, true, 'Shot must settle inside goal net');
    assert.equal(telemetry.goalScoredTeam, 'home', 'Goal must be awarded to home team');
    assert.equal(telemetry.goalCelebrationTriggered, true, 'Goal must trigger exactly one integrated celebration');

    // 4. Physical player separation
    assert.ok(
      telemetry.minPlayerToPlayerDistance >= 0.55,
      `Expected minPlayerToPlayerDistance >= 0.55m, got ${telemetry.minPlayerToPlayerDistance}m`
    );

    // 5. Realistic opponent defensive positioning & alignment
    assert.ok(
      telemetry.defenderGoalSideRatio >= 0.85,
      `Expected defenderGoalSideRatio >= 0.85, got ${telemetry.defenderGoalSideRatio}`
    );
    assert.ok(
      telemetry.presserFacingAlignment >= 0.7,
      `Expected presserFacingAlignment >= 0.70, got ${telemetry.presserFacingAlignment}`
    );
    assert.equal(
      telemetry.stalledDefenderTicks,
      0,
      `Expected zero stalled presser ticks when ball moves, got ${telemetry.stalledDefenderTicks}`
    );

    // 6. Zero NaN / Infinity and exact determinism
    assert.equal(telemetry.nonFiniteDetected, 0, 'Zero NaN/Infinity values allowed');
    assert.equal(telemetry.determinismExactMatch, true, 'Deterministic timeline seek must match byte-for-byte');
  });
}
