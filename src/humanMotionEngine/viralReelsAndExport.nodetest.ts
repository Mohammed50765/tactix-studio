import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from './ballInteractionEngine';
import { CharacterActor } from './characterActor';
import {
  buildAllViralReelEpisodes,
  VIRAL_REEL_EPISODES,
} from './director/viralReelsEpisodes';
import {
  compileSceneGraphToScenario,
  evaluateSceneGraphOverlaysAtTime,
} from './director/sceneGraph';
import { REELS_PITCH_PRESETS } from './matchFormats';
import {
  canStartVideoExport,
  pickMediaRecorderMimeType,
} from './productionExporter';
import { getCriticalQualityBlockers } from './director/qualityControl';
import { buildOffBallDecoyRunEpisode } from './director/offBallDecoyRunEpisode';
import {
  createScenarioCoopRuntimeState,
  reconstructScenarioAtTime,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from './scenarioTimeline';
import { TacticalPitchOverlays } from './tacticalPitchOverlays';
import {
  FIXED_SCENARIO_STEP_DT_SEC,
  TacticalScenarioEngine,
} from './tacticalScenarioEngine';

test('MAYDAN 38s off-ball decoy Reel has a valid 7v7 scene and never gives the ball to the decoy', () => {
  const graph = buildOffBallDecoyRunEpisode({ language: 'ar', aspect: '9:16' });
  assert.equal(graph.id, 'ep-7v7-off-ball-decoy-run');
  assert.equal(graph.durationSec, 38);
  assert.equal(graph.aspect, '9:16');
  assert.equal(graph.players.length, 14);
  assert.equal(graph.beats.length, 6);
  assert.equal(graph.matchFormat, '7v7');

  const decoyPasses = graph.actions.filter(
    (item) => item.type === 'pass' && (item.actorId === 'home_st_9' || item.targetActorId === 'home_st_9')
  );
  assert.equal(decoyPasses.length, 0, 'the decoy runner must never touch or receive the ball');

  const decoyRun = graph.actions.find((item) => item.id === 'decoy_start_run')!;
  const markerRun = graph.actions.find((item) => item.id === 'marker_follows_decoy')!;
  assert.ok(decoyRun.timeSec < markerRun.timeSec, 'the defender must react after the decoy starts moving');

  assert.ok(graph.tacticalOverlays?.some((item) => item.id === 'decoy_open_zone'));
  assert.ok(graph.tacticalOverlays?.some((item) => item.id === 'decoy_run_arrow'));
  assert.ok(graph.actions.some((item) => item.id === 'midfielder_through_ball' && item.targetActorId === 'home_rw_11'));
  assert.ok(graph.actions.some((item) => item.type === 'shoot' && item.actorId === 'home_rw_11'));

  const compiled = compileSceneGraphToScenario(graph);
  assert.equal(compiled.enableLeadTimeWindup, true);
  assert.equal(compiled.players.length, 14);
  assert.equal(compiled.events.some((event) => event.actorId === 'home_st_9' && event.type === 'pass'), false);
  for (const player of compiled.players) {
    assert.ok(Math.abs(player.startX) <= compiled.pitchBounds!.halfWidthM - 0.3);
    assert.ok(Math.abs(player.startZ) <= compiled.pitchBounds!.halfLengthM - 0.3);
  }
});

test('export readiness: canStartVideoExport only disables while exporting or before engine ready', () => {
  assert.equal(canStartVideoExport({ isExporting: false, engineReady: true }), true);
  assert.equal(canStartVideoExport({ isExporting: true, engineReady: true }), false);
  assert.equal(canStartVideoExport({ isExporting: false, engineReady: false }), false);
  assert.equal(canStartVideoExport({ isExporting: true, engineReady: false }), false);
});

test('pre-export quality gate blocks unresolved critical issues but allows warnings', () => {
  const warning = {
    id: 'qc_caption_warning',
    category: 'camera-framing' as const,
    severity: 'warning' as const,
    repairable: false,
    message: 'A non-blocking caption warning.',
  };
  const critical = {
    id: 'qc_invalid_actor',
    category: 'movement-and-animation' as const,
    severity: 'critical' as const,
    repairable: false,
    message: 'An unresolved critical actor reference.',
  };

  assert.deepEqual(getCriticalQualityBlockers({ remainingIssues: [warning] }), []);
  assert.deepEqual(getCriticalQualityBlockers({ remainingIssues: [warning, critical] }), [critical]);
});

test('export fallback: pickMediaRecorderMimeType prefers Tier 2 MP4 then Tier 3 WebM VP9/VP8/plain', () => {
  const mp4 = pickMediaRecorderMimeType((mime) => mime === 'video/mp4;codecs=avc1');
  assert.deepEqual(mp4, {
    mimeType: 'video/mp4;codecs=avc1',
    ext: 'mp4',
    engine: 'mediarecorder-mp4',
  });

  const plainMp4 = pickMediaRecorderMimeType((mime) => mime === 'video/mp4');
  assert.deepEqual(plainMp4, {
    mimeType: 'video/mp4',
    ext: 'mp4',
    engine: 'mediarecorder-mp4',
  });

  const vp9 = pickMediaRecorderMimeType(
    (mime) => mime === 'video/webm;codecs=vp9,opus' || mime === 'video/webm;codecs=vp8'
  );
  assert.deepEqual(vp9, {
    mimeType: 'video/webm;codecs=vp9,opus',
    ext: 'webm',
    engine: 'mediarecorder-webm',
  });

  const vp8 = pickMediaRecorderMimeType((mime) => mime === 'video/webm;codecs=vp8');
  assert.deepEqual(vp8, {
    mimeType: 'video/webm;codecs=vp8',
    ext: 'webm',
    engine: 'mediarecorder-webm',
  });

  const throwingProbe = pickMediaRecorderMimeType((mime) => {
    if (mime.includes('mp4')) throw new Error('probe error');
    return mime === 'video/webm';
  });
  assert.deepEqual(throwingProbe, {
    mimeType: 'video/webm',
    ext: 'webm',
    engine: 'mediarecorder-webm',
  });

  const fallback = pickMediaRecorderMimeType(() => false);
  assert.deepEqual(fallback, {
    mimeType: 'video/webm',
    ext: 'webm',
    engine: 'mediarecorder-webm',
  });
});

test('REELS_PITCH_PRESETS match compact 5v5/6v6/7v7 dimensions', () => {
  assert.equal(REELS_PITCH_PRESETS['5v5'].pitchLengthM, 34);
  assert.equal(REELS_PITCH_PRESETS['5v5'].pitchWidthM, 20);
  assert.equal(REELS_PITCH_PRESETS['5v5'].defaultFormation, '1-2-1');

  assert.equal(REELS_PITCH_PRESETS['6v6'].pitchLengthM, 40);
  assert.equal(REELS_PITCH_PRESETS['6v6'].pitchWidthM, 24);
  assert.equal(REELS_PITCH_PRESETS['6v6'].defaultFormation, '2-2-1');

  assert.equal(REELS_PITCH_PRESETS['7v7'].pitchLengthM, 46);
  assert.equal(REELS_PITCH_PRESETS['7v7'].pitchWidthM, 28);
  assert.equal(REELS_PITCH_PRESETS['7v7'].defaultFormation, '3-2-1');
});

test('all 4 viral episodes have clean Arabic scripts/captions without jersey numbers and valid metadata', () => {
  const episodes = buildAllViralReelEpisodes({ language: 'ar', aspect: '9:16' });
  assert.equal(episodes.length, 4);
  assert.equal(VIRAL_REEL_EPISODES.length, 4);

  const expectedIds = [
    'ep-7v7-buildup-321',
    'ep-6v6-sideline-trap',
    'ep-5v5-diamond-counter',
    'ep-7v7-blindside-run',
  ];
  assert.deepEqual(
    episodes.map((e) => e.id),
    expectedIds
  );

  // Forbid jersey number callouts like "#6", "رقم 6", "لاعب 9" in Arabic captions and narration
  const forbiddenJerseyRef = /#\d+|رقم\s*\d+|لاعب\s*\d+/u;

  for (const graph of episodes) {
    assert.equal(graph.aspect, '9:16');
    assert.equal(graph.beats.length, 4, `${graph.id} must have 4 phases`);
    assert.equal(graph.enableTeamCooperation, false, `${graph.id} must disable autonomous override`);

    const compiled = compileSceneGraphToScenario(graph);
    assert.equal(compiled.enableLeadTimeWindup, true, `${graph.id} must enable lead-time kick wind-up`);

    const bounds = compiled.pitchBounds!;
    for (const p of compiled.players) {
      assert.ok(
        Math.abs(p.startX) <= bounds.halfWidthM - 0.3,
        `${graph.id} player ${p.id} startX ${p.startX} out of bounds ±${bounds.halfWidthM}`
      );
      assert.ok(
        Math.abs(p.startZ) <= bounds.halfLengthM - 0.3,
        `${graph.id} player ${p.id} startZ ${p.startZ} out of bounds ±${bounds.halfLengthM}`
      );
    }

    for (const b of graph.beats) {
      assert.ok(
        !forbiddenJerseyRef.test(b.narrationAr),
        `${graph.id} beat ${b.id} narrationAr contains jersey number: ${b.narrationAr}`
      );
      assert.ok(
        !forbiddenJerseyRef.test(b.captionAr),
        `${graph.id} beat ${b.id} captionAr contains jersey number: ${b.captionAr}`
      );
    }
    for (const ov of graph.overlays) {
      assert.ok(
        !forbiddenJerseyRef.test(ov.textAr),
        `${graph.id} overlay ${ov.id} textAr contains jersey number: ${ov.textAr}`
      );
    }

    // Confirm overlay evaluator produces non-empty caption during every beat midpoint
    for (const b of graph.beats) {
      const mid = (b.startSec + b.endSec) * 0.5;
      const evaluated = evaluateSceneGraphOverlaysAtTime(graph, mid);
      assert.ok(
        evaluated.bottomCaption?.textAr || evaluated.topBanner?.textAr,
        `${graph.id} missing visible overlay at t=${mid.toFixed(2)}s`
      );
    }
  }
});

test('all 4 viral episodes simulate cleanly at 60Hz in NullEngine to HOME GOAL with zero OOB and exact determinism', () => {
  const episodes = buildAllViralReelEpisodes({ language: 'ar', aspect: '9:16' });

  for (const graph of episodes) {
    const compiled = compileSceneGraphToScenario(graph);
    const freezeBeat = graph.beats[1]!;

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
      let oobCount = 0;
      let minPairDist = Infinity;
      let maxFreezeDisplacement = 0;
      const freezePosStart = new Map<string, { x: number; z: number }>();
      let capturedFreezeStart = false;
      let goalScoredTeam: string | null = null;
      const possessionOwnersSeen: string[] = [];
      let lastOwner: string | null = ballEngine.getState().ownerActorId;
      if (lastOwner) possessionOwnersSeen.push(lastOwner);

      const freezeStartMeasure = freezeBeat.startSec + 0.9;
      const freezeEndMeasure = freezeBeat.endSec - 0.3;
      const totalSteps = Math.round(compiled.durationSec / FIXED_SCENARIO_STEP_DT_SEC);

      for (let i = 0; i < totalSteps; i++) {
        stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
          allowLoop: false,
          deterministicReplay: true,
        });
        const t = scenarioEngine.getCurrentTimeSec();
        const b = ballEngine.getState();

        if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.z)) {
          nonFiniteCount += 1;
        }
        if (b.fsmState === 'OUT_OF_BOUNDS') {
          oobCount += 1;
        }
        if (b.ownerActorId && b.ownerActorId !== lastOwner) {
          possessionOwnersSeen.push(b.ownerActorId);
          lastOwner = b.ownerActorId;
        }
        if (b.goalScoredTeam && !goalScoredTeam) {
          goalScoredTeam = b.goalScoredTeam;
        }

        for (let a = 0; a < actors.length; a++) {
          const sa = actors[a]!.getAgentState();
          if (!Number.isFinite(sa.x) || !Number.isFinite(sa.z)) nonFiniteCount += 1;
          for (let c = a + 1; c < actors.length; c++) {
            const sc = actors[c]!.getAgentState();
            const d = Math.hypot(sa.x - sc.x, sa.z - sc.z);
            if (d < minPairDist) minPairDist = d;
          }
        }

        if (t >= freezeStartMeasure && !capturedFreezeStart) {
          capturedFreezeStart = true;
          for (const actor of actors) {
            const st = actor.getAgentState();
            freezePosStart.set(actor.id, { x: st.x, z: st.z });
          }
        } else if (t >= freezeStartMeasure && t <= freezeEndMeasure) {
          for (const actor of actors) {
            const start = freezePosStart.get(actor.id);
            if (!start) continue;
            const st = actor.getAgentState();
            const disp = Math.hypot(st.x - start.x, st.z - start.z);
            if (disp > maxFreezeDisplacement) maxFreezeDisplacement = disp;
          }
        }

        if (i % 60 === 0) {
          overlays.update({ graph, scenarioTimeSec: t, actors });
        }
      }

      const finalState = actors.map((a) => {
        const st = a.getAgentState();
        return { id: a.id, x: Number(st.x.toFixed(4)), z: Number(st.z.toFixed(4)) };
      });
      const finalBall = ballEngine.getState();

      reconstructScenarioAtTime(ctx, compiled.durationSec, FIXED_SCENARIO_STEP_DT_SEC);
      const replayState = actors.map((a) => {
        const st = a.getAgentState();
        return { id: a.id, x: Number(st.x.toFixed(4)), z: Number(st.z.toFixed(4)) };
      });
      const replayBall = ballEngine.getState();

      console.log(
        `[VIRAL-REEL:${graph.id}]`,
        JSON.stringify({
          nonFiniteCount,
          oobCount,
          minPairDist: Number(minPairDist.toFixed(3)),
          maxFreezeDisplacement: Number(maxFreezeDisplacement.toFixed(3)),
          possessionOwnersSeen,
          goalScoredTeam,
          finalBall: {
            x: Number(finalBall.x.toFixed(2)),
            y: Number(finalBall.y.toFixed(2)),
            z: Number(finalBall.z.toFixed(2)),
            fsm: finalBall.fsmState,
          },
          lastEvent: finalBall.lastEventLabel,
        })
      );

      assert.equal(nonFiniteCount, 0, `${graph.id}: non-finite coordinates detected`);
      assert.equal(oobCount, 0, `${graph.id}: unexpected OUT_OF_BOUNDS (ball=${finalBall.x.toFixed(2)},${finalBall.y.toFixed(2)},${finalBall.z.toFixed(2)})`);
      assert.ok(minPairDist >= 0.7, `${graph.id}: actor overlap detected minPairDist=${minPairDist.toFixed(3)}`);
      assert.ok(
        maxFreezeDisplacement <= 0.65,
        `${graph.id}: excessive freeze drift ${maxFreezeDisplacement.toFixed(3)}m`
      );
      assert.equal(
        goalScoredTeam,
        'home',
        `${graph.id}: expected HOME goal, got ${goalScoredTeam} (ball=${finalBall.x.toFixed(2)},${finalBall.y.toFixed(2)},${finalBall.z.toFixed(2)} fsm=${finalBall.fsmState} event=${finalBall.lastEventLabel})`
      );
      assert.deepEqual(replayState, finalState, `${graph.id}: non-deterministic actor reconstruction`);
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
  }
});
