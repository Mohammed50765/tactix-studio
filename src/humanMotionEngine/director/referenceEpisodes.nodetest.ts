import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from '../ballInteractionEngine';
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
import { build7v7_231BuildUpEpisode, REF_EPISODE_7V7_231_ID } from './referenceEpisodes';
import {
  compileSceneGraphToScenario,
  evaluateSceneGraphOverlaysAtTime,
  evaluateSceneGraphTacticalOverlaysAtTime,
} from './sceneGraph';

test('7v7 2-3-1 flagship episode schema, overlays, and compilation preserve full match metadata', () => {
  const graphAr = build7v7_231BuildUpEpisode({ language: 'ar', aspect: '9:16' });
  const graphEn = build7v7_231BuildUpEpisode({ language: 'en', aspect: '16:9' });

  assert.equal(graphAr.id, REF_EPISODE_7V7_231_ID);
  assert.equal(graphAr.players.length, 14);
  assert.equal(graphAr.players.filter((p) => p.team === 'home').length, 7);
  assert.equal(graphAr.players.filter((p) => p.team === 'away').length, 7);
  assert.equal(graphAr.matchFormat, '7v7');
  assert.equal(graphAr.homeFormation, '2-3-1');
  assert.equal(graphAr.awayFormation, '3-2-1');
  assert.equal(graphAr.enableTeamCooperation, false);
  assert.equal(graphEn.language, 'en');
  assert.equal(graphEn.aspect, '16:9');
  assert.equal(graphAr.beats.length, 4);

  // Verify 3D tactical overlay kinds during Freeze (6.0–10.5s), Reset (10.5–14.0s), and Solution (14.0–26.0s)
  const freezeTactical = evaluateSceneGraphTacticalOverlaysAtTime(graphAr, 7.5);
  assert.ok(freezeTactical.some((o) => o.kind === 'zone' && o.tone === 'crimson'));
  assert.ok(freezeTactical.some((o) => o.kind === 'line' && o.tone === 'crimson'));
  assert.ok(freezeTactical.some((o) => o.kind === 'ring' && o.tone === 'gold'));

  const boundaryReset = evaluateSceneGraphTacticalOverlaysAtTime(graphAr, 10.6);
  assert.ok(!boundaryReset.some((o) => o.tone === 'crimson'), 'No crimson freeze overlay should bleed into t=10.6s reset');
  assert.ok(boundaryReset.some((o) => o.kind === 'arrow' && o.tone === 'emerald'));

  const resetTactical = evaluateSceneGraphTacticalOverlaysAtTime(graphAr, 12.8);
  assert.ok(resetTactical.some((o) => o.kind === 'arrow' && o.tone === 'emerald'));
  assert.ok(resetTactical.some((o) => o.kind === 'line' && o.tone === 'gold'));

  const solutionTactical = evaluateSceneGraphTacticalOverlaysAtTime(graphAr, 17.5);
  assert.ok(solutionTactical.some((o) => o.kind === 'zone' && o.tone === 'emerald'));
  assert.ok(solutionTactical.some((o) => o.kind === 'line' && o.tone === 'emerald'));

  // Verify viral Arabic Reels caption timeline & tones
  const hookCap = evaluateSceneGraphOverlaysAtTime(graphAr, 1.5);
  assert.equal(hookCap.bottomCaption?.textAr, 'أخطر غلطة بالسباعي ❌');
  assert.equal(hookCap.bottomCaption?.tone, 'crimson');

  const trapCap = evaluateSceneGraphOverlaysAtTime(graphAr, 4.5);
  assert.equal(trapCap.bottomCaption?.textAr, 'كمين ضغط 🪤');
  assert.equal(trapCap.bottomCaption?.tone, 'crimson');

  const freezeCaptions = evaluateSceneGraphOverlaysAtTime(graphAr, 7.5);
  assert.equal(freezeCaptions.topBanner?.tone, 'gold');
  assert.equal(freezeCaptions.bottomCaption?.textAr, 'شوف الفجوة 👀');
  assert.equal(freezeCaptions.bottomCaption?.tone, 'gold');

  const resetCaptions = evaluateSceneGraphOverlaysAtTime(graphAr, 12.0);
  assert.equal(resetCaptions.bottomCaption?.textAr, 'نرجع ونصلّحها ⏪');
  assert.equal(resetCaptions.bottomCaption?.tone, 'white');

  const wideCap = evaluateSceneGraphOverlaysAtTime(graphAr, 16.0);
  assert.equal(wideCap.bottomCaption?.textAr, 'افتح العرض ✅');
  assert.equal(wideCap.bottomCaption?.tone, 'emerald');

  const breakCap = evaluateSceneGraphOverlaysAtTime(graphAr, 20.5);
  assert.equal(breakCap.bottomCaption?.textAr, 'كسر الضغط ⚽');
  assert.equal(breakCap.bottomCaption?.tone, 'gold');

  const debateCap = evaluateSceneGraphOverlaysAtTime(graphAr, 24.0);
  assert.equal(debateCap.bottomCaption?.textAr, 'الغلط على مين؟ 👇');
  assert.equal(debateCap.bottomCaption?.tone, 'white');

  // Verify wide-winger-safe 9:16 camera during beat 4 progression
  const progCam = graphAr.cameras.find((c) => c.id === 'cam_b4_prog');
  assert.equal(progCam?.preset, 'tactical_overview');

  // Verify compiler preserves 7v7 bounds, goal dimensions, format, and disables autonomous override
  const compiled = compileSceneGraphToScenario(graphAr);
  const preset = MATCH_FORMAT_PRESETS['7v7'];
  assert.equal(compiled.matchFormat, '7v7');
  assert.equal(compiled.enableTeamCooperation, false);
  assert.deepEqual(compiled.pitchBounds, preset.playableBounds);
  assert.deepEqual(compiled.goalDimensions, preset.goalDimensions);
  for (const p of compiled.players) {
    assert.ok(Math.abs(p.startX) <= preset.playableBounds.halfWidthM - 0.5);
    assert.ok(Math.abs(p.startZ) <= preset.playableBounds.halfLengthM - 0.5);
  }
});

test('7v7 2-3-1 flagship episode executes cleanly in NullEngine with freeze hold, passes, goal, overlays, and determinism', () => {
  const graph = build7v7_231BuildUpEpisode({ language: 'ar', aspect: '9:16' });
  const compiled = compileSceneGraphToScenario(graph);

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
    let maxFreezeDisplacement = 0;
    const freezePosStart = new Map<string, { x: number; z: number }>();
    let capturedFreezeStart = false;
    let goalScoredTeam: string | null = null;
    const possessionOwnersSeen: string[] = [];
    let lastOwner: string | null = ballEngine.getState().ownerActorId;
    if (lastOwner) possessionOwnersSeen.push(lastOwner);

    const totalSteps = Math.round(compiled.durationSec / FIXED_SCENARIO_STEP_DT_SEC);
    for (let i = 0; i < totalSteps; i++) {
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      const t = scenarioEngine.getCurrentTimeSec();
      const b = ballEngine.getState();

      if (
        !Number.isFinite(b.x) ||
        !Number.isFinite(b.y) ||
        !Number.isFinite(b.z)
      ) {
        nonFiniteCount += 1;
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

      // Measure freeze-frame stability between 7.2s and 10.2s
      if (t >= 7.2 && !capturedFreezeStart) {
        capturedFreezeStart = true;
        for (const actor of actors) {
          const st = actor.getAgentState();
          freezePosStart.set(actor.id, { x: st.x, z: st.z });
        }
      } else if (t >= 7.2 && t <= 10.2) {
        for (const actor of actors) {
          const start = freezePosStart.get(actor.id);
          if (!start) continue;
          const st = actor.getAgentState();
          const disp = Math.hypot(st.x - start.x, st.z - start.z);
          if (disp > maxFreezeDisplacement) maxFreezeDisplacement = disp;
        }
      }

      // Exercise 3D tactical turf overlay updater at key timestamps
      if (i % 60 === 0) {
        overlays.update({ graph, scenarioTimeSec: t, actors });
      }
    }

    const finalState = actors.map((a) => {
      const st = a.getAgentState();
      return { id: a.id, x: Number(st.x.toFixed(4)), z: Number(st.z.toFixed(4)) };
    });
    const finalBall = ballEngine.getState();

    // Determinism check via reconstructScenarioAtTime
    reconstructScenarioAtTime(ctx, compiled.durationSec, FIXED_SCENARIO_STEP_DT_SEC);
    const replayState = actors.map((a) => {
      const st = a.getAgentState();
      return { id: a.id, x: Number(st.x.toFixed(4)), z: Number(st.z.toFixed(4)) };
    });
    const replayBall = ballEngine.getState();

    console.log(
      '[REF-EPISODE-7V7]',
      JSON.stringify({
        nonFiniteCount,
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

    assert.equal(nonFiniteCount, 0, 'Expected zero NaN/Infinity coordinates');
    assert.ok(minPairDist >= 0.85, `Expected clean actor separation, got ${minPairDist}`);
    assert.ok(
      maxFreezeDisplacement <= 0.6,
      `Expected steady freeze frame hold, got ${maxFreezeDisplacement}m drift`
    );
    assert.ok(
      possessionOwnersSeen.includes('home_cb_4') &&
        possessionOwnersSeen.includes('home_cdm_6') &&
        possessionOwnersSeen.includes('home_cb_5'),
      `Expected build-up & reset passes through CB4/CDM6/CB5, got ${JSON.stringify(possessionOwnersSeen)}`
    );
    assert.equal(
      goalScoredTeam,
      'home',
      `Expected final shot to score for home, got ${goalScoredTeam} (ball=${finalBall.x.toFixed(2)},${finalBall.y.toFixed(2)},${finalBall.z.toFixed(2)} event=${finalBall.lastEventLabel})`
    );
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
