import assert from 'node:assert/strict';
import test from 'node:test';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from '../ballInteractionEngine';
import { CMU_SOCCER_KICK_CONTACT_DELAY_SEC } from '../animationLibrary';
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
function projectedShotPathDistance(
  startX: number,
  startZ: number,
  targetX: number,
  targetZ: number,
  actorX: number,
  actorZ: number
): number {
  const dx = targetX - startX;
  const dz = targetZ - startZ;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq > 1e-6
    ? Math.max(0, Math.min(1, ((actorX - startX) * dx + (actorZ - startZ) * dz) / lengthSq))
    : 0;
  return Math.hypot(dx, dz) * t;
}

import {
  compileSceneGraphToScenario,
  deserializeSceneGraph,
  inferActionExecutionMetadata,
  evaluateSceneGraphCameraAtTime,
  evaluateSceneGraphOverlaysAtTime,
  liftScenarioToSceneGraph,
  serializeSceneGraph,
  TacticalSceneGraph,
} from './sceneGraph';

test('Scene graph defaults to Reels framing and labels motion provenance honestly', () => {
  const solo = getTacticalScenarioById('single-player-lab');
  const soloGraph = liftScenarioToSceneGraph({ ...solo, cameraCues: [] });

  assert.equal(soloGraph.aspect, '9:16');
  assert.equal(soloGraph.cameras[0]?.preset, 'player_track');
  assert.equal(soloGraph.cameras[0]?.focusActorId, 'player_1');

  const team = getTacticalScenarioById('transition-counter-recovery');
  const teamGraph = liftScenarioToSceneGraph({ ...team, cameraCues: [] });
  assert.equal(teamGraph.cameras[0]?.preset, 'tactical_overview');
  assert.equal(teamGraph.cameras[0]?.focusActorId, 'centroid');

  const noCameraCompiled = compileSceneGraphToScenario({ ...soloGraph, cameras: [] });
  assert.equal(noCameraCompiled.cameraCues[0]?.preset, 'player_track');
  assert.equal(noCameraCompiled.cameraCues[0]?.focusActorId, 'player_1');

  assert.equal(inferActionExecutionMetadata({ type: 'pass' }).executionSource, 'mocap-clip');
  assert.equal(inferActionExecutionMetadata({ type: 'shoot' }).executionSource, 'mocap-clip');
  assert.equal(inferActionExecutionMetadata({ type: 'receive' }).executionSource, 'procedural-approx');
  assert.equal(inferActionExecutionMetadata({ type: 'header' }).executionSource, 'procedural-approx');
  assert.match(inferActionExecutionMetadata({ type: 'header' }).clipOrMethodLabel, /Head-Height Ball Impulse/);
  assert.equal(inferActionExecutionMetadata({ type: 'defender_clear' }).executionSource, 'procedural-approx');
  assert.equal(inferActionExecutionMetadata({ type: 'shield' }).executionSource, 'hybrid-clip');
  assert.equal(inferActionExecutionMetadata({ type: 'hold_face' }).executionSource, 'animation-library');
  assert.equal(inferActionExecutionMetadata({ type: 'move', pace: 'walk' }).executionSource, 'animation-library');
  assert.equal(inferActionExecutionMetadata({ type: 'move', pace: 'sprint' }).executionSource, 'animation-library');
  assert.equal(inferActionExecutionMetadata({ type: 'move', pace: 'jockey' }).executionSource, 'hybrid-clip');
  assert.equal(inferActionExecutionMetadata({ type: 'move', pace: 'backward' }).executionSource, 'mocap-clip');
  assert.equal(inferActionExecutionMetadata({ type: 'move', pace: 'jog' }).executionSource, 'animation-library');
});

test('Goalkeeper script produces a ready stance, on-target shot, and direction-matched save command', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'الحارس يتمركز ويخفض جسمه، ثم يسدد المهاجم نحو يمين المرمى، فيندفع الحارس إلى اليمين ويتصدى للكرة.',
    targetDurationSec: 12,
    language: 'ar',
    aspect: '9:16',
  });

  assert.equal(plan.conceptId, 'goalkeeper-save-sequence');
  assert.ok(plan.roles.some((role) => role.role === 'GK'));
  assert.ok(plan.beats.some((beat) => beat.keyEvents.some((event) => event.action === 'set')));
  assert.ok(plan.beats.some((beat) => beat.keyEvents.some((event) => event.action === 'save' && event.direction === 'right')));

  const graph = buildAutonomousSceneGraph(plan);
  const setAction = graph.actions.find((action) => action.type === 'goalkeeper_set');
  const saveAction = graph.actions.find((action) => action.type === 'goalkeeper_save');
  const shotAction = graph.actions.find((action) => action.type === 'shoot');
  assert.ok(setAction, 'Goalkeeper ready command must be executable');
  assert.ok(saveAction, 'Scripted goalkeeper save must become an executable scene action');
  assert.ok(shotAction, 'The opponent shot must precede the save in the same generated scene');
  assert.equal(saveAction.direction, 'right');
  assert.ok(shotAction.timeSec < saveAction.timeSec, 'Shot release must precede goalkeeper contact');
  assert.ok(setAction.timeSec <= 0.28, 'Keeper must be in the ready stance before the shot');
  const keeper = graph.players.find((player) => player.role === 'GK')!;
  const saveDistance = projectedShotPathDistance(
    graph.ballStart.x, graph.ballStart.z,
    shotAction.targetX ?? keeper.startX, shotAction.targetZ ?? keeper.startZ,
    keeper.startX, keeper.startZ
  );
  const expectedSaveTime = shotAction.timeSec + CMU_SOCCER_KICK_CONTACT_DELAY_SEC +
    Math.max(0.08, saveDistance / Math.max(12, shotAction.powerMps ?? 21.8)) -
    (27 / 30) * 0.58;
  assert.ok(
    Math.abs(saveAction.timeSec - expectedSaveTime) < 0.002,
    'Goalkeeper dive must reach its own contact marker when the measured shot reaches the keeper lane'
  );

  const scenario = compileSceneGraphToScenario(graph);
  assert.ok(scenario.events.some((event) => event.type === 'goalkeeper_set'));
  assert.ok(scenario.events.some((event) => event.type === 'goalkeeper_save' && event.direction === 'right'));
});

test('Arabic aerial-header script compiles into a timed executable header command', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'يرسل الجناح عرضية عالية داخل المنطقة، ينطلق المهاجم ويرتقي لضرب الكرة بالرأس باتجاه المرمى.',
    targetDurationSec: 12,
    language: 'ar',
    aspect: '9:16',
  });
  assert.equal(plan.conceptId, 'aerial-header-finish');
  assert.ok(plan.roles.some((role) => role.role === 'ST'));
  assert.ok(plan.beats.some((beat) => beat.keyEvents.some((event) => event.action === 'header')));

  const graph = buildAutonomousSceneGraph(plan);
  const header = graph.actions.find((action) => action.type === 'header');
  const cross = graph.actions.find((action) => action.type === 'pass');
  assert.ok(cross, 'The winger cross must compile as a pass event');
  assert.ok(header, 'The striker aerial action must compile as a header event');
  assert.equal(header.actorId, 'home_st');
  assert.equal(header.targetActorId, 'away_gk');
  assert.ok(header.timeSec > cross.timeSec, 'Header must follow the delivery');

  const scenario = compileSceneGraphToScenario(graph);
  assert.ok(scenario.events.some((event) => event.type === 'header'));
  assert.equal(scenario.events.find((event) => event.type === 'pass')?.passLoftType, 'loft-cross');
  assert.equal(inferActionExecutionMetadata({ type: 'header' }).executionSource, 'procedural-approx');
});

test('Defender tackle script produces a lateral tackle and high clearance as executable commands', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'يحاول المهاجم تجاوز قلب الدفاع، فينفذ المدافع تدخلاً زاحفاً إلى اليسار ويستخلص الكرة ثم يبعدها عالية خارج منطقة الخطر.',
    targetDurationSec: 12,
    language: 'ar',
    aspect: '9:16',
  });

  assert.equal(plan.conceptId, 'defender-tackle-sequence');
  assert.ok(plan.roles.some((role) => role.role === 'CB'));
  assert.ok(plan.beats.some((beat) => beat.keyEvents.some((event) => event.action === 'tackle' && event.direction === 'left')));
  assert.ok(plan.beats.some((beat) => beat.keyEvents.some((event) => event.action === 'clear' && event.direction === 'high')));

  const graph = buildAutonomousSceneGraph(plan);
  const tackle = graph.actions.find((action) => action.type === 'defender_tackle');
  const clearance = graph.actions.find((action) => action.type === 'defender_clear');
  assert.ok(tackle, 'Scripted tackle must become an executable scene action');
  assert.ok(clearance, 'Scripted clearance must become an executable scene action');
  assert.equal(tackle.direction, 'left');
  assert.ok(tackle.timeSec < clearance.timeSec, 'The clearance must follow the tackle');
  const attackerDrive = graph.actions
    .filter((action) => action.actorId === 'away_st' && action.type === 'move' && action.timeSec < tackle.timeSec)
    .sort((a, b) => b.timeSec - a.timeSec)[0];
  assert.ok(attackerDrive, 'The attacker must carry the ball into the defender challenge');
  assert.ok(tackle.timeSec >= attackerDrive.timeSec + 0.22, 'The tackle must occur after the attacker approaches');
  assert.ok(clearance.timeSec - tackle.timeSec >= 0.96, 'Clearance must wait until the tackle recovery tail ends');

  const scenario = compileSceneGraphToScenario(graph);
  assert.ok(scenario.events.some((event) => event.type === 'defender_tackle' && event.direction === 'left'));
  assert.ok(scenario.events.some((event) => event.type === 'defender_clear' && event.direction === 'high'));
});

test('Defender block script always includes a shot event before the timed block contact', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'يحمل المهاجم الكرة باتجاه المرمى، ويغلق قلب الدفاع مسار التسديدة ثم يصد التسديدة بجسمه ويحمي منطقة الجزاء.',
    targetDurationSec: 10,
    language: 'ar',
    aspect: '9:16',
  });

  assert.equal(plan.conceptId, 'defender-tackle-sequence');
  assert.ok(plan.beats.some((beat) => beat.keyEvents.some((event) => event.action === 'block')));

  const graph = buildAutonomousSceneGraph(plan);
  const block = graph.actions.find((action) => action.type === 'defender_block');
  const shot = graph.actions.find((action) => action.type === 'shoot');
  assert.ok(block, 'The script must compile to a defender block command');
  assert.ok(shot, 'A block requires an actual ball strike in the scene');
  assert.ok(shot.timeSec < block.timeSec, 'The shot must arrive before the defender block');
  const defender = graph.players.find((player) => player.id === block.actorId)!;
  const blockDistance = projectedShotPathDistance(
    graph.ballStart.x, graph.ballStart.z,
    shot.targetX ?? 0, shot.targetZ ?? 0,
    defender.startX, defender.startZ
  );
  const expectedBlockTime = shot.timeSec + CMU_SOCCER_KICK_CONTACT_DELAY_SEC +
    Math.max(0.04, blockDistance / Math.max(12, shot.powerMps ?? 20.5)) -
    (21 / 30) * 0.56;
  assert.ok(
    Math.abs(block.timeSec - expectedBlockTime) < 0.002,
    'Defender block must align its contact marker with the incoming shot path'
  );

  const scenario = compileSceneGraphToScenario(graph);
  assert.ok(scenario.events.some((event) => event.type === 'shoot'));
  assert.ok(scenario.events.some((event) => event.type === 'defender_block'));
});

test('Scripted goalkeeper save and defender tackle drive real one-shots and resolve the ball at their contact markers', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ballEngine = new BallInteractionEngine();
  const keeper = new CharacterActor({
    id: 'script_keeper',
    label: 'GK #1',
    jerseyNumber: 1,
    team: 'home',
    role: 'GK',
    startX: 0,
    startZ: 0,
    startHeadingDeg: 0,
  }, scene);

  try {
    ballEngine.reset(0, 0.8, null);
    executeScenarioCommandOnActors({
      id: 'scripted_gk_save',
      timeSec: 0,
      actorId: keeper.id,
      type: 'goalkeeper_save',
      direction: 'right',
    }, [keeper], ballEngine, true, { simTimeSec: 0 });

    assert.equal(keeper.animationController.getActiveOneShotState().state, 'goalkeeper_dive_right');
    for (let i = 0; i < 40; i++) {
      keeper.stepDeterministicLocomotion(1 / 60);
      ballEngine.step(
        1 / 60,
        [keeper.getBallProxy()],
        new Map([[keeper.id, keeper.getBallContactNormalizedTime()]]),
        null,
        false
      );
    }
    const parried = ballEngine.getState();
    assert.equal(parried.lastTouchActorId, keeper.id);
    assert.equal(parried.possessionState, 'in-flight');
    assert.ok(parried.vx > 2, 'Right-side save must parry toward the scripted right outlet');

    const defender = new CharacterActor({
      id: 'script_cb',
      label: 'CB #4',
      jerseyNumber: 4,
      team: 'home',
      role: 'CB',
      startX: 0,
      startZ: 0,
      startHeadingDeg: 0,
    }, scene);
    try {
      ballEngine.reset(0, 0.8, null);
      executeScenarioCommandOnActors({
        id: 'scripted_cb_tackle',
        timeSec: 0,
        actorId: defender.id,
        type: 'defender_tackle',
        direction: 'right',
      }, [defender], ballEngine, true, { simTimeSec: 0 });
      assert.equal(defender.animationController.getActiveOneShotState().state, 'defender_tackle_right');

      for (let i = 0; i < 40; i++) {
        defender.stepDeterministicLocomotion(1 / 60);
        ballEngine.step(
          1 / 60,
          [defender.getBallProxy()],
          new Map([[defender.id, defender.getBallContactNormalizedTime()]]),
          null,
          false
        );
      }
      assert.equal(ballEngine.getState().ownerActorId, defender.id);
      assert.match(ballEngine.getState().lastEventLabel, /Interception/);
    } finally {
      defender.dispose();
    }
  } finally {
    keeper.dispose();
    scene.dispose();
    engine.dispose();
  }
});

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

test('Football Intelligence recognizes the 7v7 2-2-2 shape and generates a matching two-striker press-escape plan', () => {
  const plan = analyzeFootballScriptDeterministic({
    script: 'في خطة 2-2-2 للسباعيات، اكسر الضغط بثنائية بين لاعبي الوسط ثم انطلق بالمهاجم الثاني خلف الدفاع.',
    targetDurationSec: 14,
    language: 'ar',
    aspect: '9:16',
  });

  assert.equal(plan.homeFormation, '2-2-2');
  assert.equal(plan.awayFormation, '2-3-1');
  assert.equal(plan.conceptId, 'press-escape-222');
  assert.equal(plan.roles.filter((role) => role.team === 'home').length, 6);
  assert.equal(plan.roles.filter((role) => role.team === 'home' && role.role === 'CM').length, 2);
  assert.equal(plan.roles.filter((role) => role.role === 'ST').length, 3);
  assert.equal(plan.beats.length, 4);
  assert.match(plan.conceptLabelAr, /2-2-2/);
  assert.match(plan.beats[3]?.narrationAr ?? '', /المهاجم الثاني/);
  const planActorIds = new Set(plan.roles.map((role) => role.id));
  assert.ok(
    plan.beats.every((beat) =>
      beat.keyEvents.every((event) =>
        planActorIds.has(event.actorId) &&
        (!event.targetActorId || planActorIds.has(event.targetActorId))
      )
    ),
    'every 2-2-2 teaching event must reference a declared tactical role'
  );
  const graph = buildAutonomousSceneGraph(plan);
  const graphActorIds = new Set(graph.players.map((player) => player.id));
  assert.equal(graph.players.length, 8);
  assert.equal(graph.players.filter((player) => player.team === 'home').length, 6);
  assert.equal(graph.players.filter((player) => player.team === 'home' && player.role === 'CM').length, 2);
  assert.equal(graph.players.filter((player) => player.team === 'home' && player.role === 'ST').length, 2);
  assert.ok(graph.actions.length >= 12);
  assert.ok(graph.actions.every((action) => graphActorIds.has(action.actorId)));
  assert.ok(
    graph.actions.every((action) => !action.targetActorId || graphActorIds.has(action.targetActorId)),
    'every pass receiver and action actor must exist in the generated scene'
  );
  assert.ok(graph.actions.some((action) => action.id === 'pe22_wall_pass'));
  assert.ok(graph.actions.some((action) => action.id === 'pe22_cm_through'));
  assert.ok(graph.actions.some((action) => action.id === 'pe22_finish' && action.type === 'shoot'));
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
  assert.ok(!arabicPlan.unsupportedRequests.some((request) => /header|heading|رأسية/i.test(request)), 'Procedural aerial heading is now supported and must not be reported as unavailable');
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

  assert.ok(directed.cameras.length >= 3, 'Multi-beat scene should produce multi-shot camera direction');
  assert.ok(directed.overlays.length >= 4, 'Should include top banner + per-beat captions');
  assert.ok(directed.audioCues.some((c) => c.kind === 'whistle'));
  assert.ok(directed.audioCues.some((c) => c.kind === 'pass-kick'));
  assert.ok(directed.audioCues.some((c) => c.kind === 'shot-strike'));
  assert.ok(
    directed.actions.every((a) =>
      a.executionSource === 'mocap-clip' ||
      a.executionSource === 'animation-library' ||
      a.executionSource === 'hybrid-clip' ||
      a.executionSource === 'procedural-approx'
    )
  );

  const sfx = renderSceneGraphSfxTrack(directed, 48000);
  let maxAmp = 0;
  for (let i = 0; i < sfx.length; i += 4) {
    const abs = Math.abs(sfx[i]!);
    if (abs > maxAmp) maxAmp = abs;
  }
  assert.ok(maxAmp > 0.05, `Expected non-silent SFX waveform amplitude, got ${maxAmp}`);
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
    for (let i = 0; i < steps; i++) {
      stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });
      for (const actor of actors) {
        const st = actor.getAgentState();
        if (st.speedMps > maxSpeedObserved) maxSpeedObserved = st.speedMps;
      }
    }
    const ballEnd = ballEngine.getState();
    assert.ok(maxSpeedObserved > 3.5, `Expected realistic sprint velocity during overlap, got ${maxSpeedObserved}`);
    assert.ok(ballEnd.z > 10, `Expected final shot/play near attacking goal area (z > 10), got z=${ballEnd.z.toFixed(2)}`);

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

test('Phase 1 Regression — Director reserves strike windup lead margin, QC flags duplicate/bad-owner/late-strike defects, and surgical repair preserves valid user cameras & overlays', () => {
  const shortPlan = analyzeFootballScriptDeterministic({
    script: 'في التنظيم 4-3-3، تمريرة جدارية سريعة ثم تسديدة نحو المرمى.',
    targetDurationSec: 6,
    language: 'ar',
    aspect: '9:16',
  });
  const shortGraph = buildAutonomousSceneGraph(shortPlan);
  const shootAction = shortGraph.actions.find((a) => a.type === 'shoot');
  assert.ok(shootAction, 'Expected shoot action on short 6s graph');
  assert.ok(
    shootAction.timeSec <= shortGraph.durationSec - 0.95,
    `Shot timeSec (${shootAction.timeSec}) must leave >=0.95s lead time inside ${shortGraph.durationSec}s`
  );

  // Build scene with custom user cameras (only 1 broken focusActorId), custom overlay & audioCue,
  // plus duplicate player ID, orphaned ballStart owner, and a late-strike timeSec
  const directed = applyCinematicDirection(shortGraph);
  const customGraph: TacticalSceneGraph = {
    ...directed,
    ballStart: {
      ...directed.ballStart,
      ownerActorId: 'non_existent_owner',
    },
    players: [
      ...directed.players,
      {
        ...directed.players[0]!,
        startX: directed.players[0]!.startX + 2.2,
        startZ: directed.players[0]!.startZ + 2.2,
      },
    ],
    actions: directed.actions.map((a) =>
      a.type === 'shoot' ? { ...a, timeSec: directed.durationSec - 0.15 } : a
    ),
    cameras: [
      {
        id: 'user_cam_1',
        timeSec: 0,
        preset: 'touchline',
        focusActorId: 'centroid',
        durationSec: 3,
        transition: 'smooth',
        labelEn: 'User Custom Touchline Shot',
      },
      {
        id: 'user_cam_bad',
        timeSec: 3,
        preset: 'follow',
        focusActorId: 'ghost_player',
        durationSec: 3,
        transition: 'cut',
        labelEn: 'Needs Focus Patch Only',
      },
    ],
    overlays: [
      {
        id: 'user_custom_ov',
        startSec: 0,
        endSec: 4,
        kind: 'caption',
        textAr: 'تحليل تكتيكي مخصص',
        textEn: 'Custom tactical note',
        position: 'bottom',
        tone: 'gold',
        rtl: true,
      },
    ],
    audioCues: [
      {
        id: 'user_custom_cue',
        timeSec: 0.5,
        kind: 'whistle',
        label: 'Custom whistle',
        gain: 0.25,
      },
    ],
  };

  const qc = runQualityControlAndAutoRepair(customGraph, 2);
  assert.ok(qc.report.initialIssues.some((i) => i.id.startsWith('qc_duplicate_player_')));
  assert.ok(qc.report.initialIssues.some((i) => i.id === 'qc_bad_ball_owner'));
  assert.ok(qc.report.initialIssues.some((i) => i.id.startsWith('qc_late_strike_')));
  assert.ok(qc.report.initialIssues.some((i) => i.id === 'qc_bad_cam_focus_user_cam_bad'));

  assert.equal(qc.report.passed, true, `Repaired custom scene must pass QC: ${JSON.stringify(qc.report.remainingIssues)}`);
  assert.equal(new Set(qc.graph.players.map((p) => p.id)).size, qc.graph.players.length, 'Player IDs must be unique after repair');
  assert.ok(
    qc.graph.players.some((p) => p.id === qc.graph.ballStart.ownerActorId),
    'Orphaned ballStart.ownerActorId must be reassigned to an existing player'
  );
  // Surgical check: valid custom camera, overlay, and audioCue must NOT be wiped!
  assert.equal(qc.graph.cameras.length, 2);
  assert.equal(qc.graph.cameras[0]?.labelEn, 'User Custom Touchline Shot');
  assert.equal(qc.graph.cameras[1]?.focusActorId, 'centroid');
  assert.equal(qc.graph.overlays[0]?.id, 'user_custom_ov');
  assert.equal(qc.graph.audioCues[0]?.id, 'user_custom_cue');
});

