import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from './ballInteractionEngine';
import { CharacterActor } from './characterActor';
import { buildCustomMatchFormatScenario, MATCH_FORMAT_PRESETS } from './matchFormats';
import {
  createScenarioCoopRuntimeState,
  resetScenarioActorsAndBall,
  stepScenarioSubstep,
} from './scenarioTimeline';
import { TACTICAL_SCENARIOS } from './tacticalScenarioCatalog';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from './tacticalScenarioEngine';
import { MAYDAN_3D_PITCH_BOUNDS, TacticalScenarioDefinition } from './types';
import { build7v7_231BuildUpEpisode } from './director/referenceEpisodes';
import { build7v7_231MasterShowcaseEpisode } from './director/masterShowcaseEpisode';
import { compileSceneGraphToScenario } from './director/sceneGraph';

const DEFAULT_GOAL_WIDTH_M = 7.32;

function getEffectiveBounds(scenario: TacticalScenarioDefinition) {
  return scenario.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;
}

function getEffectiveGoalWidth(scenario: TacticalScenarioDefinition) {
  return scenario.goalDimensions?.widthM ?? DEFAULT_GOAL_WIDTH_M;
}

function assertStaticScenarioInvariants(scenario: TacticalScenarioDefinition, label: string): void {
  const actorIds = new Set(scenario.players.map((p) => p.id));
  const bounds = getEffectiveBounds(scenario);
  const goalWidthM = getEffectiveGoalWidth(scenario);
  const kickEvents = scenario.events.filter(
    (e) => e.type === 'pass' || e.type === 'shoot' || e.type === 'header'
  );

  // 1. Lead-time windup required on all scenarios with scripted kicks
  if (kickEvents.length > 0) {
    assert.equal(
      scenario.enableLeadTimeWindup,
      true,
      `[${label}] Expected enableLeadTimeWindup === true because scenario has ${kickEvents.length} kick/pass/header event(s)`
    );
  }

  // 2. All events reference valid actors; no self-passes; explicit valid targetActorId on every pass
  for (const ev of scenario.events) {
    assert.ok(
      actorIds.has(ev.actorId),
      `[${label}] Event "${ev.id}" references unknown actorId "${ev.actorId}"`
    );

    if (ev.type === 'pass') {
      assert.ok(
        typeof ev.targetActorId === 'string' && ev.targetActorId.length > 0,
        `[${label}] Pass "${ev.id}" at ${ev.timeSec}s is missing explicit targetActorId`
      );
      assert.ok(
        actorIds.has(ev.targetActorId!),
        `[${label}] Pass "${ev.id}" targetActorId "${ev.targetActorId}" does not match any actor`
      );
      assert.notEqual(
        ev.actorId,
        ev.targetActorId,
        `[${label}] Pass "${ev.id}" at ${ev.timeSec}s is a self-pass by "${ev.actorId}"`
      );
    }

    if (ev.type === 'shoot') {
      if (typeof ev.targetX === 'number') {
        assert.ok(
          Math.abs(ev.targetX) < goalWidthM / 2,
          `[${label}] Shot "${ev.id}" targetX=${ev.targetX} is outside goal mouth ±${(goalWidthM / 2).toFixed(2)}m`
        );
      }
      if (typeof ev.targetZ === 'number') {
        assert.ok(
          Math.abs(ev.targetZ) >= bounds.halfLengthM,
          `[${label}] Shot "${ev.id}" targetZ=${ev.targetZ} falls short of goal line ±${bounds.halfLengthM}m`
        );
      }
      if (typeof ev.loftMps === 'number') {
        assert.ok(
          ev.loftMps <= 2.4,
          `[${label}] Shot "${ev.id}" loftMps=${ev.loftMps} exceeds realistic cap (2.4)`
        );
      }
    }
  }

  // 3. Every intercept event must occur >= 0.30s AFTER the pass it intercepts
  const sortedEvents = [...scenario.events].sort((a, b) => a.timeSec - b.timeSec);
  let lastPassTime: number | null = null;
  let lastPassId: string | null = null;
  let lastResetTime: number | null = null;

  for (const ev of sortedEvents) {
    if (ev.type === 'phase_reset') {
      lastResetTime = ev.timeSec;
      lastPassTime = null;
      lastPassId = null;
      continue;
    }

    if (ev.type === 'pass') {
      lastPassTime = ev.timeSec;
      lastPassId = ev.id;
    }

    if (ev.type === 'intercept') {
      assert.ok(
        lastPassTime !== null,
        `[${label}] Intercept "${ev.id}" at ${ev.timeSec}s has no preceding pass in its phase`
      );
      const gap = ev.timeSec - lastPassTime!;
      assert.ok(
        gap >= 0.30,
        `[${label}] Intercept "${ev.id}" at ${ev.timeSec}s is only ${gap.toFixed(2)}s after pass "${lastPassId}" (${lastPassTime}s); expected >= 0.30s`
      );
    }

    if (lastResetTime !== null && (ev.type === 'pass' || ev.type === 'shoot' || ev.type === 'header')) {
      const gapAfterReset = ev.timeSec - lastResetTime;
      assert.ok(
        gapAfterReset >= 0.90,
        `[${label}] Kick "${ev.id}" (${ev.type}) at ${ev.timeSec}s is only ${gapAfterReset.toFixed(2)}s after phase_reset at ${lastResetTime}s; expected >= 0.90s`
      );
      // Clear reset marker once the first kick after reset is validated
      lastResetTime = null;
    }
  }

  // 4. All players start cleanly inside playable pitch bounds
  for (const p of scenario.players) {
    assert.ok(
      Math.abs(p.startX) <= bounds.halfWidthM - 0.25 && Math.abs(p.startZ) <= bounds.halfLengthM - 0.25,
      `[${label}] Player "${p.id}" starts near/outside bounds at (${p.startX}, ${p.startZ}) for ±${bounds.halfWidthM}x±${bounds.halfLengthM}`
    );
  }
}

interface SimAuditResult {
  warnings: string[];
  nonFiniteCount: number;
  maxActorOutOfBoundsM: number;
  maxBallX: number;
  goalScoredTeam: string | null;
  lastEventLabel: string | null;
  ownersSeen: string[];
  passesTriggered: number;
  shotsTriggered: number;
  maxActivePlayBallJumpM: number;
}

function simulateScenario60Hz(scenario: TacticalScenarioDefinition): SimAuditResult {
  const bounds = getEffectiveBounds(scenario);
  const resetTimes = scenario.events
    .filter((e) => e.type === 'phase_reset')
    .map((e) => e.timeSec);

  const engine = new NullEngine();
  const scene = new Scene(engine);
  const ballNode = new TransformNode('ball', scene);
  const scenarioEngine = new TacticalScenarioEngine(scenario.id);
  scenarioEngine.loadScenarioDefinition({ ...scenario, loop: false });
  const ballEngine = new BallInteractionEngine();
  const warnings: string[] = [];
  ballEngine.setDiagnosticLogger((msg) => warnings.push(msg));
  const coopState = createScenarioCoopRuntimeState();
  const actors = scenario.players.map((spec) => new CharacterActor(spec, scene));

  try {
    resetScenarioActorsAndBall(scenarioEngine, actors, ballEngine, ballNode, null, coopState);

    const ctx = {
      scenarioEngine,
      actors,
      ballEngine,
      ballNode,
      bounds,
      goalDimensions: scenario.goalDimensions,
      coopState,
      normTimeMap: new Map<string, number>(),
    };

    let nonFiniteCount = 0;
    let maxActorOutOfBoundsM = 0;
    let maxBallX = 0;
    let goalScoredTeam: string | null = null;
    const ownersSeen: string[] = [];
    let lastOwner = ballEngine.getState().ownerActorId;
    if (lastOwner) ownersSeen.push(lastOwner);

    let prevBall = { ...ballEngine.getState() };
    let prevLabel = prevBall.lastEventLabel ?? '';
    let passesTriggered = 0;
    let shotsTriggered = 0;
    let maxActivePlayBallJumpM = 0;

    const totalSteps = Math.round(scenario.durationSec / FIXED_SCENARIO_STEP_DT_SEC);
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
      if (Math.abs(b.x) > maxBallX) maxBallX = Math.abs(b.x);
      if (b.ownerActorId && b.ownerActorId !== lastOwner) {
        ownersSeen.push(b.ownerActorId);
        lastOwner = b.ownerActorId;
      }
      if (b.goalScoredTeam && !goalScoredTeam) {
        goalScoredTeam = b.goalScoredTeam;
      }

      const crossedReset = resetTimes.some((rt) => tBefore <= rt + 0.03 && t >= rt - 0.03);
      if (!crossedReset) {
        const jump = Math.hypot(b.x - prevBall.x, b.z - prevBall.z);
        if (jump > maxActivePlayBallJumpM) maxActivePlayBallJumpM = jump;
      }

      if (b.lastEventLabel && b.lastEventLabel !== prevLabel) {
        const upper = b.lastEventLabel.toUpperCase();
        if (upper.includes('PASS')) passesTriggered += 1;
        if (upper.includes('SHOOT') || upper.includes('SHOT') || upper.includes('HEADER')) shotsTriggered += 1;
        prevLabel = b.lastEventLabel;
      }

      for (const actor of actors) {
        const st = actor.getAgentState();
        if (!Number.isFinite(st.x) || !Number.isFinite(st.z)) {
          nonFiniteCount += 1;
          continue;
        }
        const overX = Math.max(0, Math.abs(st.x) - bounds.halfWidthM);
        const overZ = Math.max(0, Math.abs(st.z) - bounds.halfLengthM);
        const over = Math.max(overX, overZ);
        if (over > maxActorOutOfBoundsM) maxActorOutOfBoundsM = over;
      }

      prevBall = { ...b };
    }

    return {
      warnings,
      nonFiniteCount,
      maxActorOutOfBoundsM,
      maxBallX,
      goalScoredTeam,
      lastEventLabel: ballEngine.getState().lastEventLabel,
      ownersSeen,
      passesTriggered,
      shotsTriggered,
      maxActivePlayBallJumpM,
    };
  } finally {
    for (const actor of actors) actor.dispose();
    ballNode.dispose();
    scene.dispose();
    engine.dispose();
  }
}

test('static audit: all 38 custom match permutations satisfy pass/shot/windup/framing invariants', () => {
  const formats: Array<'5v5' | '6v6' | '7v7'> = ['5v5', '6v6', '7v7'];
  let totalPermutations = 0;

  for (const format of formats) {
    const preset = MATCH_FORMAT_PRESETS[format];
    const formations = Object.keys(preset.formations);
    for (const homeFormation of formations) {
      for (const awayFormation of formations) {
        totalPermutations += 1;
        const scenario = buildCustomMatchFormatScenario({
          format,
          homeFormation,
          awayFormation,
        });
        const label = `${format}:${homeFormation}-vs-${awayFormation}`;
        assertStaticScenarioInvariants(scenario, label);

        // Verify post-shot tail >= 2.5s before loop restart
        const lastShot = [...scenario.events].reverse().find((e) => e.type === 'shoot');
        assert.ok(lastShot, `[${label}] Expected a shot event`);
        assert.ok(
          scenario.durationSec - lastShot!.timeSec >= 2.5,
          `[${label}] Expected >= 2.5s tail after shot at ${lastShot!.timeSec}s (duration=${scenario.durationSec}s)`
        );

        // Verify wide starting anchors stay cleanly inside 9:16 portrait tactical overview framing
        for (const p of scenario.players) {
          assert.ok(
            Math.abs(p.startX) <= 13.5,
            `[${label}] Player "${p.id}" startX=${p.startX} too wide for crisp 9:16 framing`
          );
        }
      }
    }
  }

  assert.equal(totalPermutations, 38, 'Expected 2*2 + 3*3 + 5*5 = 38 format/formation permutations');
});

test('static audit: all 11 catalog scenarios and both director episodes satisfy invariants', () => {
  assert.equal(TACTICAL_SCENARIOS.length, 11, 'Expected 11 catalog scenarios');

  for (const scenario of TACTICAL_SCENARIOS) {
    assertStaticScenarioInvariants(scenario, `catalog:${scenario.id}`);
  }

  const buildUp = compileSceneGraphToScenario(build7v7_231BuildUpEpisode({ language: 'ar', aspect: '9:16' }));
  assertStaticScenarioInvariants(buildUp, 'episode:7v7-231-buildup');

  const master = compileSceneGraphToScenario(build7v7_231MasterShowcaseEpisode({ language: 'ar', aspect: '9:16' }));
  assertStaticScenarioInvariants(master, 'episode:7v7-231-master');
});

test('dynamic 60Hz NullEngine audit: all 11 catalog scenarios run cleanly with zero ball warnings', () => {
  const report: Array<Record<string, unknown>> = [];
  const failures: string[] = [];

  for (const scenario of TACTICAL_SCENARIOS) {
    const res = simulateScenario60Hz(scenario);
    report.push({
      id: scenario.id,
      warnings: res.warnings,
      nonFinite: res.nonFiniteCount,
      maxOobM: Number(res.maxActorOutOfBoundsM.toFixed(2)),
      maxJumpM: Number(res.maxActivePlayBallJumpM.toFixed(2)),
      goal: res.goalScoredTeam,
      passes: res.passesTriggered,
      shots: res.shotsTriggered,
      lastEvent: res.lastEventLabel,
    });

    if (res.warnings.length > 0) {
      failures.push(`[${scenario.id}] ball warnings: ${JSON.stringify(res.warnings)}`);
    }
    if (res.nonFiniteCount > 0) {
      failures.push(`[${scenario.id}] nonFiniteCount=${res.nonFiniteCount}`);
    }
    if (res.maxActorOutOfBoundsM > 0.6) {
      failures.push(`[${scenario.id}] actor OOB ${res.maxActorOutOfBoundsM.toFixed(2)}m`);
    }
    if (res.maxActivePlayBallJumpM >= 0.75) {
      failures.push(`[${scenario.id}] unexpected ball jump ${res.maxActivePlayBallJumpM.toFixed(2)}m`);
    }
  }

  console.log('[CATALOG-AUDIT-11]', JSON.stringify(report, null, 2));
  assert.deepEqual(failures, [], `Catalog simulation failures:\n${failures.join('\n')}`);
});

test('dynamic 60Hz NullEngine audit: custom match formats cover all 5v5, 6v6, and 7v7 formations cleanly', () => {
  const samples: Array<{ format: '5v5' | '6v6' | '7v7'; home: string; away: string }> = [
    // Every 5v5 formation
    { format: '5v5', home: '1-2-1', away: '2-2' },
    { format: '5v5', home: '2-2', away: '1-2-1' },
    // Every 6v6 formation
    { format: '6v6', home: '2-2-1', away: '1-3-1' },
    { format: '6v6', home: '1-3-1', away: '2-1-2' },
    { format: '6v6', home: '2-1-2', away: '2-2-1' },
    // Every 7v7 formation
    { format: '7v7', home: '2-3-1', away: '3-2-1' },
    { format: '7v7', home: '2-2-2', away: '1-3-2' },
    { format: '7v7', home: '1-3-2', away: '2-1-2-1' },
    { format: '7v7', home: '2-1-2-1', away: '2-3-1' },
  ];

  const report: Array<Record<string, unknown>> = [];
  const failures: string[] = [];

  for (const s of samples) {
    const scenario = buildCustomMatchFormatScenario({
      format: s.format,
      homeFormation: s.home,
      awayFormation: s.away,
    });
    const label = `${s.format}:${s.home}-vs-${s.away}`;
    const res = simulateScenario60Hz(scenario);
    report.push({
      label,
      warnings: res.warnings,
      nonFinite: res.nonFiniteCount,
      maxOobM: Number(res.maxActorOutOfBoundsM.toFixed(2)),
      maxJumpM: Number(res.maxActivePlayBallJumpM.toFixed(2)),
      goal: res.goalScoredTeam,
      passes: res.passesTriggered,
      shots: res.shotsTriggered,
    });

    if (res.warnings.length > 0) {
      failures.push(`[${label}] ball warnings: ${JSON.stringify(res.warnings)}`);
    }
    if (res.nonFiniteCount > 0) {
      failures.push(`[${label}] nonFiniteCount=${res.nonFiniteCount}`);
    }
    if (res.maxActorOutOfBoundsM > 0.6) {
      failures.push(`[${label}] actor OOB ${res.maxActorOutOfBoundsM.toFixed(2)}m`);
    }
    if (res.maxActivePlayBallJumpM >= 0.75) {
      failures.push(`[${label}] unexpected ball jump ${res.maxActivePlayBallJumpM.toFixed(2)}m`);
    }
  }

  console.log('[FORMAT-AUDIT-SAMPLES]', JSON.stringify(report, null, 2));
  assert.deepEqual(failures, [], `Custom match simulation failures:\n${failures.join('\n')}`);
});

test('dynamic 60Hz NullEngine audit: both director episodes run with zero ball diagnostic warnings', () => {
  const episodes = [
    {
      label: '7v7-231-buildup',
      scenario: compileSceneGraphToScenario(build7v7_231BuildUpEpisode({ language: 'ar', aspect: '9:16' })),
    },
    {
      label: '7v7-231-master',
      scenario: compileSceneGraphToScenario(build7v7_231MasterShowcaseEpisode({ language: 'ar', aspect: '9:16' })),
    },
  ];

  const report: Array<Record<string, unknown>> = [];
  const failures: string[] = [];

  for (const ep of episodes) {
    const res = simulateScenario60Hz(ep.scenario);
    report.push({
      label: ep.label,
      warnings: res.warnings,
      nonFinite: res.nonFiniteCount,
      maxOobM: Number(res.maxActorOutOfBoundsM.toFixed(2)),
      maxJumpM: Number(res.maxActivePlayBallJumpM.toFixed(2)),
      goal: res.goalScoredTeam,
      passes: res.passesTriggered,
      shots: res.shotsTriggered,
    });

    if (res.warnings.length > 0) {
      failures.push(`[${ep.label}] ball warnings: ${JSON.stringify(res.warnings)}`);
    }
    if (res.nonFiniteCount > 0) {
      failures.push(`[${ep.label}] nonFiniteCount=${res.nonFiniteCount}`);
    }
    if (res.maxActorOutOfBoundsM > 0.6) {
      failures.push(`[${ep.label}] actor OOB ${res.maxActorOutOfBoundsM.toFixed(2)}m`);
    }
    if (res.maxActivePlayBallJumpM >= 0.75) {
      failures.push(`[${ep.label}] unexpected ball jump ${res.maxActivePlayBallJumpM.toFixed(2)}m`);
    }
  }

  console.log('[EPISODE-AUDIT]', JSON.stringify(report, null, 2));
  assert.deepEqual(failures, [], `Director episode simulation failures:\n${failures.join('\n')}`);
});
