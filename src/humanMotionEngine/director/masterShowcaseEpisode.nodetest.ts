import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from '../ballInteractionEngine';
import {
  BallActorProxy,
  evaluateGoalkeeperShotOutcome,
} from '../ballPhysicsMath';
import { CharacterActor } from '../characterActor';
import { MATCH_FORMAT_PRESETS } from '../matchFormats';
import {
  createScenarioCoopRuntimeState,
  reconstructScenarioAtTime,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from '../scenarioTimeline';
import { TacticalPitchOverlays } from '../tacticalPitchOverlays';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from '../tacticalScenarioEngine';
import { build7v7_231MasterShowcaseEpisode, REF_EPISODE_7V7_MASTER_ID } from './masterShowcaseEpisode';
import { compileSceneGraphToScenario } from './sceneGraph';

test('ball reach guard prevents disappearing/teleporting passes and shots from distant players', () => {
  const ball = new BallInteractionEngine();
  ball.reset(0, 0, 'home_cb_4');

  const owner: BallActorProxy = {
    id: 'home_cb_4',
    team: 'home',
    x: 0,
    z: -0.45,
    vx: 0,
    vz: 0,
    headingDeg: 0,
    activeAction: null,
  };
  const farPlayer: BallActorProxy = {
    id: 'home_st_9',
    team: 'home',
    x: 8.5,
    z: 10.0,
    vx: 0,
    vz: 0,
    headingDeg: 0,
    activeAction: 'pass',
    actionNormalizedTime: 0.6,
  };

  ball.queueContactAction({
    actorId: 'home_st_9',
    actionType: 'pass',
    targetActorId: 'home_cb_4',
    powerMps: 14,
    loftMps: 0.2,
    curveSpin: 0,
    contactNormalizedTime: 0.45,
    fallbackDurationSec: 0.35,
  });

  const normMap = new Map<string, number>([['home_st_9', 0.6]]);
  for (let i = 0; i < 30; i++) {
    ball.step(1 / 60, [owner, farPlayer], normMap, null, false);
  }

  const state = ball.getState();
  assert.equal(state.ownerActorId, 'home_cb_4', 'Ball must stay with real owner instead of teleporting to distant actor');
  assert.ok(Math.hypot(state.x - owner.x, state.z - owner.z) < 1.2, 'Ball must remain near its true owner');

  // Same check for distant shoot while ball is loose (>5m away)
  ball.reset(-6.0, 0, null);
  farPlayer.activeAction = 'kick';
  ball.queueContactAction({
    actorId: 'home_st_9',
    actionType: 'shoot',
    targetX: 0,
    targetZ: 29.2,
    powerMps: 24,
    loftMps: 1.5,
    curveSpin: 0,
    contactNormalizedTime: 0.5,
    fallbackDurationSec: 0.35,
  });

  for (let i = 0; i < 30; i++) {
    ball.step(1 / 60, [owner, farPlayer], normMap, null, false);
  }

  const postShot = ball.getState();
  assert.ok(
    Math.hypot(postShot.x - (-6.0), postShot.z - 0) < 0.5,
    `Remote shoot must not spawn ball at player foot (ball=${postShot.x.toFixed(2)},${postShot.z.toFixed(2)})`
  );
});

test('goalkeeper shot-sync classifier distinguishes weak save, power goal, and curved R2 goal', () => {
  const weak = evaluateGoalkeeperShotOutcome({
    shotSpeedMps: 13.5,
    curveSpin: 0,
    distanceFromKeeperM: 0.9,
    ballHeightM: 1.1,
  });
  assert.equal(weak.outcome, 'save');
  assert.equal(weak.withinReach, true);
  assert.equal(weak.isCurvedR2, false);

  const power = evaluateGoalkeeperShotOutcome({
    shotSpeedMps: 25.0,
    curveSpin: 0,
    distanceFromKeeperM: 0.9,
    ballHeightM: 1.2,
  });
  assert.equal(power.outcome, 'goal-power');
  assert.equal(power.isCurvedR2, false);

  const finesse = evaluateGoalkeeperShotOutcome({
    shotSpeedMps: 16.5,
    curveSpin: 6.2,
    distanceFromKeeperM: 1.1,
    ballHeightM: 1.4,
  });
  assert.equal(finesse.outcome, 'goal-finesse');
  assert.equal(finesse.isCurvedR2, true);
});

test('7v7 2-3-1 master showcase episode (61.5s) runs all 7 chapters cleanly in NullEngine', () => {
  const graph = build7v7_231MasterShowcaseEpisode({ language: 'ar', aspect: '9:16' });
  assert.equal(graph.id, REF_EPISODE_7V7_MASTER_ID);
  assert.equal(graph.players.length, 14);
  assert.equal(graph.beats.length, 7);
  assert.equal(graph.matchFormat, '7v7');

  const compiled = compileSceneGraphToScenario(graph);
  assert.equal(compiled.durationSec, 61.5);
  assert.deepEqual(compiled.pitchBounds, MATCH_FORMAT_PRESETS['7v7'].playableBounds);

  const resetTimes = new Set(
    compiled.events.filter((e) => e.type === 'phase_reset').map((e) => Number(e.timeSec.toFixed(2)))
  );

  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ballNode = new TransformNode('ball', scene);
  const overlays = new TacticalPitchOverlays(scene);
  const scenarioEngine = new TacticalScenarioEngine(compiled.id);
  scenarioEngine.loadScenarioDefinition({ ...compiled, loop: false });
  const ballEngine = new BallInteractionEngine();
  const coopState = createScenarioCoopRuntimeState();
  const actors = compiled.players.map((spec) => new CharacterActor(spec, scene));

  try {
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, ballNode, null, coopState);

    const ctx = {
      scenarioEngine,
      actors,
      ballEngine,
      ballNode,
      bounds: compiled.pitchBounds,
      goalDimensions: compiled.goalDimensions,
      coopState,
      normTimeMap: new Map<string, number>(),
    };

    let nonFiniteCount = 0;
    let minPairDist = Infinity;
    let maxActivePlayBallJumpM = 0;
    let maxJumpAtTime = 0;

    interface ChapterStats {
      events: string[];
      owners: string[];
      goals: string[];
      minBallX: number;
      maxBallX: number;
      maxBallY: number;
      shotStartX: number | null;
      goalCrossX: number | null;
      goalCrossTime: number | null;
    }

    const chapters = graph.beats.map(() => ({
      events: [] as string[],
      owners: [] as string[],
      goals: [] as string[],
      minBallX: Infinity,
      maxBallX: -Infinity,
      maxBallY: 0,
      shotStartX: null as number | null,
      goalCrossX: null as number | null,
      goalCrossTime: null as number | null,
    }));

    const chapterIndexAt = (t: number) => {
      for (let i = 0; i < graph.beats.length; i++) {
        const b = graph.beats[i]!;
        if (t >= b.startSec && t < b.endSec) return i;
      }
      return graph.beats.length - 1;
    };

    let prevBall = { ...ballEngine.getState() };
    let prevEventLabel = prevBall.lastEventLabel ?? '';
    let prevGoalTeam = prevBall.goalScoredTeam;

    const totalSteps = Math.round(compiled.durationSec / FIXED_SCENARIO_STEP_DT_SEC);
    for (let i = 0; i < totalSteps; i++) {
      const tBefore = scenarioEngine.getCurrentTimeSec();
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      const t = scenarioEngine.getCurrentTimeSec();
      const b = ballEngine.getState();

      if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.z)) {
        nonFiniteCount += 1;
      }

      // Skip jump check strictly across intentional chapter phase_reset cut boundaries
      const crossedReset = [...resetTimes].some((rt) => tBefore <= rt + 0.03 && t >= rt - 0.03);
      if (!crossedReset) {
        const jump = Math.hypot(b.x - prevBall.x, b.z - prevBall.z);
        if (jump > maxActivePlayBallJumpM) {
          maxActivePlayBallJumpM = jump;
          maxJumpAtTime = t;
        }
      }

      const ci = chapterIndexAt(t);
      const ch = chapters[ci] as ChapterStats;
      if (b.ownerActorId && ch.owners[ch.owners.length - 1] !== b.ownerActorId) {
        ch.owners.push(b.ownerActorId);
      }
      if (b.lastEventLabel && b.lastEventLabel !== prevEventLabel) {
        ch.events.push(`${t.toFixed(2)}:${b.lastEventLabel}`);
        if (ci === 6 && b.lastEventLabel.toUpperCase().includes('SHOOT') && ch.shotStartX === null) {
          ch.shotStartX = b.x;
        }
        prevEventLabel = b.lastEventLabel;
      }
      if (b.goalScoredTeam && b.goalScoredTeam !== prevGoalTeam) {
        ch.goals.push(`${t.toFixed(2)}:${b.goalScoredTeam}`);
        ch.goalCrossX = b.x;
        ch.goalCrossTime = t;
      }
      prevGoalTeam = b.goalScoredTeam;

      if (b.x < ch.minBallX) ch.minBallX = b.x;
      if (b.x > ch.maxBallX) ch.maxBallX = b.x;
      if (b.y > ch.maxBallY) ch.maxBallY = b.y;

      for (let a = 0; a < actors.length; a++) {
        const sa = actors[a]!.getAgentState();
        if (!Number.isFinite(sa.x) || !Number.isFinite(sa.z)) nonFiniteCount += 1;
        for (let c = a + 1; c < actors.length; c++) {
          const sc = actors[c]!.getAgentState();
          const d = Math.hypot(sa.x - sc.x, sa.z - sc.z);
          if (d < minPairDist) minPairDist = d;
        }
      }

      if (i % 60 === 0) {
        overlays.update({ graph, scenarioTimeSec: t, actors });
      }
      prevBall = { ...b };
    }

    const finalState = actors.map((a) => {
      const st = a.getAgentState();
      return { id: a.id, x: Number(st.x.toFixed(4)), z: Number(st.z.toFixed(4)) };
    });
    const finalBall = ballEngine.getState();

    // Determinism check
    reconstructScenarioAtTime(ctx, compiled.durationSec, FIXED_SCENARIO_STEP_DT_SEC);
    const replayState = actors.map((a) => {
      const st = a.getAgentState();
      return { id: a.id, x: Number(st.x.toFixed(4)), z: Number(st.z.toFixed(4)) };
    });
    const replayBall = ballEngine.getState();

    console.log(
      '[MASTER-SHOWCASE-7V7]',
      JSON.stringify(
        {
          nonFiniteCount,
          minPairDist: Number(minPairDist.toFixed(3)),
          maxActivePlayBallJumpM: Number(maxActivePlayBallJumpM.toFixed(3)),
          maxJumpAtTime: Number(maxJumpAtTime.toFixed(2)),
          chapters: chapters.map((ch, idx) => ({
            ch: idx + 1,
            id: graph.beats[idx]!.id,
            owners: ch.owners,
            goals: ch.goals,
            maxBallY: Number(ch.maxBallY.toFixed(2)),
            shotStartX: ch.shotStartX === null ? null : Number(ch.shotStartX.toFixed(2)),
            goalCrossX: ch.goalCrossX === null ? null : Number(ch.goalCrossX.toFixed(2)),
            events: ch.events,
          })),
        },
        null,
        2
      )
    );

    assert.equal(nonFiniteCount, 0, 'Expected zero NaN/Infinity values');
    assert.ok(minPairDist >= 0.75, `Expected clean actor separation, got ${minPairDist.toFixed(3)}m`);
    assert.ok(
      maxActivePlayBallJumpM < 0.75,
      `Unexpected ball teleport inside live play: ${maxActivePlayBallJumpM.toFixed(2)}m at t=${maxJumpAtTime.toFixed(2)}s`
    );

    // Ch 1: Away 2-man counter goal
    assert.ok(chapters[0]!.owners.includes('away_cm_10'), 'Ch 1 should involve away_cm_10');
    assert.ok(chapters[0]!.owners.includes('away_st_9'), 'Ch 1 should involve away_st_9');
    assert.ok(
      chapters[0]!.goals.some((g) => g.endsWith(':away')),
      `Ch 1 should end in away counter goal, got ${JSON.stringify(chapters[0]!.events)}`
    );

    // Ch 3: High cross + header goal
    assert.ok(chapters[2]!.maxBallY >= 2.0, `Ch 3 cross should rise into the air (maxY=${chapters[2]!.maxBallY})`);
    assert.ok(
      chapters[2]!.events.some((e) => e.toUpperCase().includes('HEAD')),
      `Ch 3 should trigger a real header event, got ${JSON.stringify(chapters[2]!.events)}`
    );
    assert.ok(
      chapters[2]!.goals.some((g) => g.endsWith(':home')),
      `Ch 3 should score header goal for home, got ${JSON.stringify(chapters[2]!.events)}`
    );

    // Ch 4: Collective defensive recovery -> shot BLOCKED, no away goal
    assert.ok(
      chapters[3]!.events.some((e) => e.toUpperCase().includes('BLOCK')),
      `Ch 4 should trigger a defender BLOCK, got ${JSON.stringify(chapters[3]!.events)}`
    );
    assert.equal(chapters[3]!.goals.length, 0, 'Ch 4 must NOT concede a goal after block');

    // Ch 5: Weak shot -> diving GK SAVE, no goal
    assert.ok(
      chapters[4]!.events.some((e) => e.toUpperCase().includes('SAVE')),
      `Ch 5 weak shot should trigger GK SAVE, got ${JSON.stringify(chapters[4]!.events)}`
    );
    assert.equal(chapters[4]!.goals.length, 0, 'Ch 5 weak shot must NOT score');

    // Ch 6: Power shot -> GOAL past diving keeper
    assert.ok(
      chapters[5]!.goals.some((g) => g.endsWith(':home')),
      `Ch 6 power shot should score for home, got ${JSON.stringify(chapters[5]!.events)}`
    );

    // Ch 7: R2 Finesse shot -> GOAL · R2 with visible Magnus bend
    assert.ok(
      chapters[6]!.events.some((e) => e.includes('R2')),
      `Ch 7 should label R2 finesse goal, got ${JSON.stringify(chapters[6]!.events)}`
    );
    assert.ok(
      chapters[6]!.goals.some((g) => g.endsWith(':home')),
      `Ch 7 curved R2 shot should score for home, got ${JSON.stringify(chapters[6]!.events)}`
    );

    // Exact determinism
    assert.deepEqual(replayState, finalState, 'Expected exact deterministic actor reconstruction');
    assert.equal(Number(replayBall.x.toFixed(4)), Number(finalBall.x.toFixed(4)));
    assert.equal(Number(replayBall.z.toFixed(4)), Number(finalBall.z.toFixed(4)));

    overlays.hideAll();
  } finally {
    overlays.dispose();
    for (const actor of actors) actor.dispose();
    ballNode.dispose();
    scene.dispose();
    engine.dispose();
  }
});
