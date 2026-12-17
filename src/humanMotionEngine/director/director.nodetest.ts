import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from '../ballInteractionEngine';
import { CharacterActor } from '../characterActor';
import { executeScenarioCommandOnActors, reconstructScenarioAtTime, stepScenarioSubstep } from '../scenarioTimeline';
import { getTacticalScenarioById } from '../tacticalScenarioCatalog';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from '../tacticalScenarioEngine';
import { buildAutonomousSceneGraph } from './autonomousDirector';
import {
  applyCinematicDirection,
  renderSceneGraphSfxTrack,
} from './cinematicDirector';
import {
  analyzeFootballScriptDeterministic,
  validateFootballProductionPlan,
} from './footballIntelligence';
import { runQualityControlAndAutoRepair } from './qualityControl';
import {
  compileSceneGraphToScenario,
  deserializeSceneGraph,
  evaluateSceneGraphCameraAtTime,
  evaluateSceneGraphOverlaysAtTime,
  liftScenarioToSceneGraph,
  serializeSceneGraph,
  TacticalSceneGraph,
} from './sceneGraph';

test('Phase 7: TacticalSceneGraph serialization, scenario lift/compile round-trip, and deterministic camera/overlay evaluation', () => {
  const baseScenario = getTacticalScenarioById('transition-counter-recovery');
  const lifted = liftScenarioToSceneGraph(baseScenario, {
    language: 'ar',
    aspect: '9:16',
    sourceScript: 'اختبار التحول الهجومي والارتداد الدفاعي',
  });

  const serialized = serializeSceneGraph(lifted);
  const restored = deserializeSceneGraph(serialized);
  assert.equal(restored.id, lifted.id);
  assert.equal(restored.players.length, baseScenario.players.length);
  assert.equal(restored.actions.length, baseScenario.events.length);

  const recompiled = compileSceneGraphToScenario(restored);
  assert.equal(recompiled.players.length, baseScenario.players.length);
  assert.equal(recompiled.events.length, baseScenario.events.length);
  assert.ok(recompiled.markers.length > 0);
  assert.ok(recompiled.cameraCues.length > 0);

  const camStart = evaluateSceneGraphCameraAtTime(restored, 0.2);
  const ovMid = evaluateSceneGraphOverlaysAtTime(restored, 1.0);
  assert.ok(camStart !== null);
  assert.ok(ovMid.topBanner !== null);
});

test('Phase 8: Football Intelligence extracts concepts/formations cleanly and flags unsupported mocap moves without fabricating clips', () => {
  const arabicPlan = analyzeFootballScriptDeterministic({
    script: 'في خطة 4-2-3-1 يضغط لاعب الارتكاز بزاوية مغلقة لقطع التمريرة ثم ارتداد هجومي سريع وتنتهي بضربة رأسية.',
    targetDurationSec: 12,
    language: 'ar',
    aspect: '9:16',
  });

  assert.equal(arabicPlan.conceptId, 'pressing-trap-counter');
  assert.equal(arabicPlan.homeFormation, '4-2-3-1');
  assert.equal(arabicPlan.interpretationConfidence, 'high');
  assert.equal(arabicPlan.beats.length, 3);
  assert.ok(arabicPlan.unsupportedRequests.length >= 1, 'Expected heading gap to be explicitly flagged');
  const shareSum = arabicPlan.beats.reduce((acc, b) => acc + b.durationShare, 0);
  assert.ok(Math.abs(shareSum - 1.0) < 0.02);

  const vaguePlan = analyzeFootballScriptDeterministic({
    script: 'Show footballers attacking quickly',
    targetDurationSec: 10,
    language: 'en',
    aspect: '16:9',
  });
  assert.ok(vaguePlan.uncertainties.length >= 1, 'Expected ambiguous script uncertainty to be surfaced');

  const validated = validateFootballProductionPlan({
    ...arabicPlan,
    targetDurationSec: 99,
  });
  assert.equal(validated.targetDurationSec, 40, 'Duration should clamp safely to max supported 40s');
});

test('Phase 9 & 10: Autonomous Director + Cinematic Direction produces verified clips/approx labels, camera cuts, overlays, and non-silent match SFX track', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'In a 4-3-3, the winger cuts inside while the fullback overlaps down the touchline for a low cutback and finish.',
    targetDurationSec: 10,
    language: 'en',
    aspect: '9:16',
  });
  assert.equal(plan.conceptId, 'fullback-overlap-cross');

  const rawGraph = buildAutonomousSceneGraph(plan);
  const directed = applyCinematicDirection(rawGraph);

  assert.ok(directed.cameras.length >= 4, 'Action-aware direction should produce multiple cinematic shots');
  assert.ok(directed.cameras.some((camera) => camera.preset === 'player_track'), 'Dribble should receive a player-tracking shot');
  assert.ok(directed.cameras.some((camera) => camera.preset === 'touchline' && camera.focusActorId === 'ball'), 'Pass should receive a ball-tracking touchline shot');
  assert.ok(directed.cameras.some((camera) => camera.preset === 'low_action'), 'Shot should receive a low action angle');
  assert.ok(directed.cameras.some((camera) => camera.preset === 'follow' && camera.focusActorId === 'ball'), 'Ball flight should receive a follow shot');
  assert.ok(directed.cameras.every((camera, idx, all) => idx === 0 || camera.timeSec > all[idx - 1]!.timeSec), 'Camera cues must be strictly time-ordered');
  assert.ok(directed.overlays.length >= 4, 'Should include top banner + per-beat captions');
  assert.ok(directed.audioCues.some((c) => c.kind === 'whistle'));
  assert.ok(directed.audioCues.some((c) => c.kind === 'pass-kick'));
  assert.ok(directed.audioCues.some((c) => c.kind === 'shot-strike'));
  assert.ok(
    directed.actions.every((a) => a.executionSource === 'mocap-clip' || a.executionSource === 'procedural-approx')
  );

  const sfx = renderSceneGraphSfxTrack(directed, 48000);
  let maxAmp = 0;
  for (let i = 0; i < sfx.length; i += 4) {
    const abs = Math.abs(sfx[i]!);
    if (abs > maxAmp) maxAmp = abs;
  }
  assert.ok(maxAmp > 0.05, `Expected non-silent SFX waveform amplitude, got ${maxAmp}`);
});


test('Instagram 15-second vertical Reel preset keeps cinematic coverage and passes pre-export QC', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'In a 4-3-3, the winger cuts inside while the fullback overlaps down the touchline for a low cutback and finish.',
    targetDurationSec: 15,
    language: 'en',
    aspect: '9:16',
  });
  const directed = applyCinematicDirection(buildAutonomousSceneGraph(plan));
  const qc = runQualityControlAndAutoRepair(directed, 2);

  assert.equal(directed.aspect, '9:16');
  assert.equal(directed.durationSec, 15);
  assert.ok(directed.cameras.length >= 4, 'A Reels production should retain multiple action-aware shots');
  assert.ok(
    directed.cameras.every((camera, idx, all) => idx === 0 || camera.timeSec > all[idx - 1]!.timeSec),
    'Reel camera cuts must be strictly time-ordered'
  );
  assert.equal(qc.graph.durationSec, 15);
  assert.equal(qc.report.passed, true, `15-second Reel must pass critical QC: ${JSON.stringify(qc.report.remainingIssues)}`);
});

test('Dribble actions survive Director -> SceneGraph -> Scenario dispatch and produce controlled stride-synchronized ball touches', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'A winger takes on the fullback with a body feint, drives inside, and releases the overlapping runner.',
    targetDurationSec: 12,
    language: 'en',
    aspect: '9:16',
  });
  const graph = buildAutonomousSceneGraph(plan);
  const graphDribble = graph.actions.find((action) => action.type === 'dribble');
  assert.ok(graphDribble, 'Autonomous Director must create an executable dribble action');
  assert.equal(graphDribble?.dribbleStyle, 'body-feint');

  const scenario = compileSceneGraphToScenario(graph);
  const dribbleEvent = scenario.events.find((event) => event.type === 'dribble');
  assert.ok(dribbleEvent, 'SceneGraph compiler must preserve dribble event type');
  assert.equal(dribbleEvent?.dribbleStyle, 'body-feint');

  const engine = new NullEngine();
  const scene = new Scene(engine);
  const player = scenario.players.find((p) => p.id === dribbleEvent!.actorId);
  assert.ok(player);
  if (!player || !dribbleEvent) {
    scene.dispose();
    engine.dispose();
    return;
  }

  const actor = new CharacterActor(player, scene);
  const ball = new BallInteractionEngine();
  const heading = (player.startHeadingDeg * Math.PI) / 180;
  ball.reset(
    player.startX + Math.sin(heading) * 0.56,
    player.startZ + Math.cos(heading) * 0.56,
    player.id
  );

  try {
    executeScenarioCommandOnActors(dribbleEvent, [actor], ball, true);
    assert.equal(actor.getAgentState().dribbleStyle, 'body-feint');
    const dt = 1 / 60;
    const seenStyles = new Set<string>();
    for (let frame = 0; frame < 90; frame++) {
      actor.stepDeterministicLocomotion(dt);
      const norm = new Map([[actor.id, actor.animationController.getActiveNormalizedTime()]]);
      const state = ball.step(dt, [actor.getBallProxy()], norm, null, false);
      if (state.activeDribbleStyle) seenStyles.add(state.activeDribbleStyle);
    }
    assert.ok(actor.getAgentState().z > player.startZ + 0.35, 'Dribble command must move the carrier forward');
    assert.equal(ball.getState().ownerActorId, actor.id, 'Carrier must retain possession while dribbling');
    assert.ok(seenStyles.has('body-feint'), 'Ball physics must apply the selected body-feint dribble style');
  } finally {
    actor.dispose();
    scene.dispose();
    engine.dispose();
  }
});

test('Phase 11: Quality Control detects injected defects (OOB spawn, player overlap, bad camera focus, oversized Arabic caption) and repairs cleanly within <= 2 passes', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'ثنائية الجدار لتجاوز لاعب الارتكاز والتسديد نحو المرمى',
    targetDurationSec: 10,
    language: 'ar',
    aspect: '9:16',
  });
  const directed = applyCinematicDirection(buildAutonomousSceneGraph(plan));

  const brokenGraph: TacticalSceneGraph = {
    ...directed,
    players: directed.players.map((p, idx) =>
      idx === 0
        ? { ...p, startX: 48, startZ: 60 }
        : idx === 1
          ? { ...p, startX: 47.7, startZ: 59.8 }
          : p
    ),
    cameras: [
      {
        id: 'broken_cam',
        timeSec: 0,
        preset: 'follow',
        focusActorId: 'non_existent_actor',
        durationSec: 10,
        transition: 'cut',
      },
    ],
    overlays: directed.overlays.map((ov) => ({
      ...ov,
      rtl: false,
      textAr:
        ov.kind === 'caption'
          ? 'هذا نص عربي طويل جداً يتجاوز بكثير الحد المسموح به للعرض الواضح على شاشة البث العمودية السريعة'
          : ov.textAr,
    })),
  };

  const qc = runQualityControlAndAutoRepair(brokenGraph, 2);
  assert.ok(qc.report.initialIssues.length >= 4, 'Expected QC to catch injected defects');
  assert.ok(qc.report.repairAttemptsRun <= 2, 'Auto-repair must remain strictly bounded <= 2');
  assert.ok(qc.report.repairsApplied.length >= 3, 'Expected automated repairs to run');
  assert.equal(qc.report.passed, true, `Expected repaired scene to pass critical checks: ${JSON.stringify(qc.report.remainingIssues)}`);
  assert.ok(qc.graph.cameras.length >= 2, 'Expected static/broken camera list to be regenerated');
  assert.ok(qc.graph.overlays.every((o) => o.rtl === true), 'Expected RTL flags enforced on Arabic mode');
});

test('Phase 12 End-to-End Acceptance (Unseen Script): Script -> AI/Validator -> SceneGraph -> Direction -> QC -> Deterministic 60Hz Execution & Seek Parity', () => {
  const unseenScript =
    'في التنظيم 4-3-3 يقوم الظهير الأيمن بانطلاقة تداخل خلف الجناح الذي يراوغ للداخل، ثم يرسل عرضية أرضية حاسمة للمهاجم ليسدد في المرمى، مع تعليق عربي مختصر بدون تدخل زاحف.';

  // 1. Analyze unseen script
  const plan = analyzeFootballScriptDeterministic({
    script: unseenScript,
    targetDurationSec: 11,
    language: 'ar',
    aspect: '9:16',
  });
  assert.equal(plan.conceptId, 'fullback-overlap-cross');
  assert.equal(plan.targetDurationSec, 11);
  assert.ok(plan.unsupportedRequests.length >= 1, 'Expected sliding tackle disclaimer');

  // 2. Direct & QC
  const directed = applyCinematicDirection(buildAutonomousSceneGraph(plan));
  const { graph, report } = runQualityControlAndAutoRepair(directed, 2);
  assert.equal(report.passed, true);
  assert.ok(report.metrics.passesAttempted >= 2);
  assert.ok(report.metrics.shotsFired >= 1);

  // 3. Compile & simulate headlessly at 60Hz with deterministic backward/forward seek check
  const compiled = compileSceneGraphToScenario(graph);
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const scenarioEngine = new TacticalScenarioEngine('single-player-lab');
    scenarioEngine.loadScenarioDefinition(compiled);
    const ballEngine = new BallInteractionEngine();
    const ballNode = new TransformNode('unseen_ball', scene);
    const actors = compiled.players.map((p) => new CharacterActor(p, scene));
    const ctx = { scenarioEngine, actors, ballEngine, ballNode };

    // Play all the way through
    reconstructScenarioAtTime(ctx, 0);
    const steps = Math.floor(compiled.durationSec * 60);
    let maxSpeedObserved = 0;
    const executionTrace: string[] = [];
    for (let i = 0; i < steps; i++) {
      const tick = stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      if (tick.triggeredEvents.length) {
        executionTrace.push(
          `t=${((i + 1) * FIXED_SCENARIO_STEP_DT_SEC).toFixed(2)} events=${tick.triggeredEvents.map((ev) => ev.id).join(',')}`
        );
      }
      if ((i + 1) % 60 === 0) {
        const b = ballEngine.getState();
        executionTrace.push(
          `t=${((i + 1) * FIXED_SCENARIO_STEP_DT_SEC).toFixed(0)} ball=${b.ownerActorId ?? 'free'}@(${b.x.toFixed(1)},${b.z.toFixed(1)}) ${b.lastEventLabel}`
        );
      }
      for (const actor of actors) {
        const st = actor.getAgentState();
        if (st.speedMps > maxSpeedObserved) maxSpeedObserved = st.speedMps;
      }
    }
    const ballEnd = ballEngine.getState();
    const trace = executionTrace.join(' | ');
    assert.ok(maxSpeedObserved > 3.5, `Expected realistic sprint velocity during overlap, got ${maxSpeedObserved}`);
    assert.ok(ballEnd.z > 10, `Expected final shot/play near attacking goal area (z > 10), got z=${ballEnd.z.toFixed(2)} owner=${ballEnd.ownerActorId ?? 'free'} last=${ballEnd.lastEventLabel} trace=${trace}`);

    // Deterministic seek parity test: t = 5.5 -> t = 9.0 -> back to t = 5.5
    reconstructScenarioAtTime(ctx, 5.5, FIXED_SCENARIO_STEP_DT_SEC);
    const snapA = actors.map((a) => ({ id: a.id, x: a.getAgentState().x, z: a.getAgentState().z }));
    const ballA = { x: ballEngine.getState().x, z: ballEngine.getState().z };

    reconstructScenarioAtTime(ctx, 9.0, FIXED_SCENARIO_STEP_DT_SEC);
    reconstructScenarioAtTime(ctx, 5.5, FIXED_SCENARIO_STEP_DT_SEC);
    const snapB = actors.map((a) => ({ id: a.id, x: a.getAgentState().x, z: a.getAgentState().z }));
    const ballB = { x: ballEngine.getState().x, z: ballEngine.getState().z };

    assert.deepEqual(snapA, snapB, 'Deterministic seek to t=5.5s must reproduce identical actor positions');
    assert.deepEqual(ballA, ballB, 'Deterministic seek to t=5.5s must reproduce identical ball position');

    for (const actor of actors) actor.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

test('First Production Test readiness: 32s 7-a-side 2-3-1 Arabic press-escape pipeline generates 8 actors, directional switch, and passes 60Hz QC', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'في كرة السباعيات وبخطة 2-3-1، نكسر الضغط العالي بالتمرير للطرف ثم الارتكاز وتغيير اتجاه اللعب نحو الجهة الفارغة مع التحرك بدون كرة والإنهاء.',
    targetDurationSec: 32,
    language: 'ar',
    aspect: '9:16',
  });
  assert.equal(plan.conceptId, 'press-escape-231');
  assert.equal(plan.homeFormation, '2-3-1');
  assert.equal(plan.awayFormation, '2-3-1');
  assert.equal(plan.targetDurationSec, 32);
  assert.equal(plan.roles.length, 8);
  assert.equal(plan.beats.length, 4);

  const directed = applyCinematicDirection(buildAutonomousSceneGraph(plan));
  const qc = runQualityControlAndAutoRepair(directed, 2);
  assert.equal(qc.report.passed, true, `Expected 32s 2-3-1 QC pass, issues: ${JSON.stringify(qc.report.remainingIssues)}`);
  assert.equal(qc.graph.durationSec, 32);
  assert.ok(qc.report.metrics.passesCompletedOrIntercepted >= 4);
  assert.ok(qc.report.metrics.shotsFired >= 1);
});
