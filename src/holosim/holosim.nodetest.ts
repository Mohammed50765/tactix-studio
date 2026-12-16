import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceStridePhase,
  ATHLETE_DIMS,
  computeDynamicStrideLength,
  computeFpvHeadBob,
  computeFpvSprintFov,
  evaluateAthleteBiomechanics,
  solveTwoBoneLegIK,
} from './biomechanics';
import {
  BALL_RADIUS,
  checkWoodworkCollision,
  computeLeadingPass,
  computeNetVertexDisplacement,
  evaluateCubicBezier,
  GK_REACTION_DELAY_SEC,
  solveGoalkeeperIntercept,
  stepAerodynamicShot,
  stepDefenderWithInertia,
  stepRollingBall,
} from './ballistics';
import {
  computeCalibratedVerticalFov,
  decodeHoloSimShareCode,
  encodeHoloSimShareCode,
  getPitchDimensions,
  getRecommendedPitchFormat,
  parseMaydanFormationJson,
  SAMPLE_MAYDAN_7V7_JSON,
} from './pitchConfig';
import { evaluateScenarioFrame, SCENARIO_DURATIONS } from './scenarios';
import { HOLOSIM_I18N } from './i18n';
import { PlayerFrameState } from './types';

function makeDummyPlayer(overrides: Partial<PlayerFrameState> = {}): PlayerFrameState {
  return {
    id: 'p1',
    number: 10,
    team: 'user',
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    acceleration: { x: 0, y: 0, z: 0 },
    yaw: 0,
    angularVelocity: 0,
    speed: 0,
    stridePhase: 0,
    scanYawOffset: 0,
    lookAtTarget: { x: 10, y: 0.5, z: 0 },
    strike: { active: false, phase: 0, foot: 'right', power: 0 },
    bodyFeintRoll: 0,
    ...overrides,
  };
}

describe('HoloSim 3D — Module 3 Biomechanics & Zero-Sliding Physics', () => {
  it('enforces posterior knee flexion [0°, 135°] and zero-slip y=0 stance foot contact with Pelvis Drop', () => {
    const ik = solveTwoBoneLegIK(0.45, 0, ATHLETE_DIMS.basePelvisY, true);
    assert.ok(ik.kneeFlexion >= 0 && ik.kneeFlexion <= ATHLETE_DIMS.maxKneeRad + 1e-6);
    assert.equal(ik.footWorldY, 0);
    assert.ok(ik.pelvisDrop >= 0, 'Pelvis drop must be non-negative when reaching stride');

    // Extreme reach triggers explicit Pelvis Drop so foot never floats
    const farReach = solveTwoBoneLegIK(0.66, 0, ATHLETE_DIMS.basePelvisY + 0.05, true);
    assert.ok(farReach.pelvisDrop > 0.05, 'Far stride must drop pelvis to keep foot on y=0');
    assert.equal(farReach.footWorldY, 0);
  });

  it('maintains 12°-15° knee bend and 8° forward lean in idle athletic stance', () => {
    const pose = evaluateAthleteBiomechanics(makeDummyPlayer({ speed: 0 }), 0.5, 10);
    const kneeDeg = (pose.leftLeg.kneeFlexion * 180) / Math.PI;
    const leanDeg = (pose.torsoPitch * 180) / Math.PI;
    assert.ok(kneeDeg >= 11.9 && kneeDeg <= 15.1, `Expected 12-15° idle knee bend, got ${kneeDeg}`);
    assert.ok(Math.abs(leanDeg - 8) < 0.5, `Expected ~8° idle forward lean, got ${leanDeg}`);
  });

  it('tilts forward up to 24° accelerating, drops pelvis 12cm & leans backward 10° braking, and banks into turns', () => {
    const accelPose = evaluateAthleteBiomechanics(
      makeDummyPlayer({ speed: 7.5, velocity: { x: 7.5, y: 0, z: 0 }, acceleration: { x: 5.5, y: 0, z: 0 } }),
      1.0,
      10,
    );
    assert.ok(accelPose.torsoPitch > 0.25 && accelPose.torsoPitch <= ATHLETE_DIMS.maxForwardLeanRad + 1e-4);

    const brakePose = evaluateAthleteBiomechanics(
      makeDummyPlayer({ speed: 6.0, velocity: { x: 6.0, y: 0, z: 0 }, acceleration: { x: -6.5, y: 0, z: 0 } }),
      1.0,
      10,
    );
    assert.ok(brakePose.torsoPitch < -0.1, 'Hard braking must lean torso backward');
    assert.ok(brakePose.pelvisY < ATHLETE_DIMS.basePelvisY - 0.1, 'Hard braking must drop pelvis ~12cm');

    const turnPose = evaluateAthleteBiomechanics(
      makeDummyPlayer({ speed: 7.0, angularVelocity: 2.2 }),
      1.0,
      10,
    );
    assert.ok(turnPose.torsoBank > 0.15, 'High-speed turn must bank torso laterally');
  });

  it('locks stride phase strictly to displacement, simplifies elbow LOD above 35m, and caps FPV head bob <= 2.5cm', () => {
    const p0 = advanceStridePhase(0, 0, 0);
    assert.equal(p0, 0);
    const len = computeDynamicStrideLength(7.0);
    const p1 = advanceStridePhase(0, len, 7.0);
    assert.ok(Math.abs(p1 - Math.PI * 2) < 1e-6);

    const lodPose = evaluateAthleteBiomechanics(makeDummyPlayer({ speed: 6.5 }), 1.2, 42);
    assert.equal(lodPose.lodSimplified, true);

    for (let ph = 0; ph < Math.PI * 4; ph += 0.2) {
      const bob = computeFpvHeadBob(ph, 9.5);
      assert.ok(Math.abs(bob) <= 0.025 + 1e-6, `FPV head bob must stay <= 2.5cm, got ${bob}`);
    }
    assert.equal(computeFpvSprintFov(1.5), 65);
    assert.equal(computeFpvSprintFov(8.5), 75);
  });

  it('eliminates kangaroo hopping: pelvis strictly dips <= 3.5cm downward on foot-strike and feet stay clamped >= 0', () => {
    let minPelvisY = Infinity;
    let maxPelvisY = -Infinity;
    for (let i = 0; i <= 64; i++) {
      const phase = (i / 64) * Math.PI * 2;
      const pose = evaluateAthleteBiomechanics(
        makeDummyPlayer({ speed: 6.2, stridePhase: phase, velocity: { x: 6.2, y: 0, z: 0 } }),
        i * 0.02,
        10,
      );
      minPelvisY = Math.min(minPelvisY, pose.pelvisY);
      maxPelvisY = Math.max(maxPelvisY, pose.pelvisY);
      assert.ok(
        pose.pelvisY <= ATHLETE_DIMS.basePelvisY + 1e-6,
        `Pelvis must NEVER hop upward above basePelvisY (${ATHLETE_DIMS.basePelvisY}), got ${pose.pelvisY}`,
      );
      assert.ok(pose.leftLeg.footWorldY >= 0, 'Left cleat must stay >= 0');
      assert.ok(pose.rightLeg.footWorldY >= 0, 'Right cleat must stay >= 0');
      if (pose.leftLeg.isStance) assert.equal(pose.leftLeg.footWorldY, 0);
      if (pose.rightLeg.isStance) assert.equal(pose.rightLeg.footWorldY, 0);
    }
    const osc = maxPelvisY - minPelvisY;
    assert.ok(osc >= 0.025 && osc <= 0.035, `Expected realistic 2.5-3.5cm downward pelvis micro-bob, got ${osc.toFixed(4)}m`);
  });
});

describe('HoloSim 3D — Module 4 Realistic Match Mechanics & Goalkeeper Logic', () => {
  const dims6v6 = getPitchDimensions('6v6');

  it('applies Grass Drag rolling friction and exact roll rotation angle = distance / radius', () => {
    const res = stepRollingBall({ x: 0, z: 0 }, { x: 10, z: 0 }, 0.2);
    assert.ok(res.distanceRolled > 1.8 && res.distanceRolled < 2.05);
    assert.ok(Math.abs(res.rollAngleRad - res.distanceRolled / BALL_RADIUS) < 1e-6);
    assert.ok(res.vel.x < 10, 'Grass drag must decelerate rolling ball');
  });

  it('computes predictive leading pass ahead of moving runner', () => {
    const sol = computeLeadingPass({ x: 0, z: 0 }, { x: 6, z: 8 }, { x: 5, z: 0 }, 14);
    assert.ok(sol.target.x > 6.5, 'Leading pass must target ahead of teammate velocity');
    assert.ok(sol.flightTime > 0.3 && sol.flightTime < 1.5);
  });

  it('curves spinning shots laterally via Magnus force and detects ±6cm woodwork rebounds', () => {
    let straight = { pos: { x: 10, y: 0.2, z: 0 }, vel: { x: 24, y: 5, z: 0 }, spin: { x: 0, y: 0, z: 0 } };
    let curled = { pos: { x: 10, y: 0.2, z: 0 }, vel: { x: 24, y: 5, z: 0 }, spin: { x: 0, y: -40, z: 0 } };
    for (let i = 0; i < 40; i++) {
      straight = stepAerodynamicShot(straight, 0.01);
      curled = stepAerodynamicShot(curled, 0.01);
    }
    assert.ok(Math.abs(curled.pos.z - straight.pos.z) > 0.2, 'Magnus spin must produce measurable lateral curve');

    const postHit = checkWoodworkCollision(
      { x: dims6v6.length / 2, y: 1.2, z: dims6v6.goalWidth / 2 },
      { x: 22, y: 1, z: 0 },
      dims6v6,
      'right',
    );
    assert.equal(postHit.hit, true);
    assert.equal(postHit.part, 'right_post');
    assert.ok(postHit.reboundVel.x < 0, 'Woodwork hit must trigger elastic rebound back into pitch');
  });

  it('solves Dual-Outcome Goalkeeper Intercept: T_gk <= T_ball saves, T_gk > T_ball scores + Net Ripple, <4m K-Block', () => {
    const gkPos = { x: dims6v6.length / 2 - 0.85, y: 0, z: 0 };
    // Slow central shot -> Save
    const saveRes = solveGoalkeeperIntercept(
      { x: 10, y: 0.11, z: 0.2 },
      { x: 15, y: 4.0, z: 0.6 },
      { x: 0, y: 0, z: 0 },
      gkPos,
      dims6v6,
      6.0,
    );
    assert.equal(saveRes.outcome, 'save');
    assert.ok(saveRes.gkReachTime >= GK_REACTION_DELAY_SEC);
    assert.ok(saveRes.gkReachTime <= saveRes.ballArrivalTime);
    assert.ok(saveRes.deflectionVel.x < 0, 'Parry must deflect ball outward');

    // Fast corner shot -> Clinical Goal
    const goalRes = solveGoalkeeperIntercept(
      { x: 13.5, y: 0.11, z: -2.0 },
      { x: 25.5, y: 4.5, z: 10.2 },
      { x: 0, y: -32, z: 0 },
      gkPos,
      dims6v6,
      5.0,
    );
    assert.equal(goalRes.outcome, 'goal');
    assert.ok(goalRes.gkReachTime > goalRes.ballArrivalTime);

    // Close-range < 4m shot -> K-Block animation
    const closeRes = solveGoalkeeperIntercept(
      { x: dims6v6.length / 2 - 3.0, y: 0.11, z: 0.3 },
      { x: 18, y: 1.5, z: 0.4 },
      { x: 0, y: 0, z: 0 },
      gkPos,
      dims6v6,
    );
    assert.equal(closeRes.animation, 'k-block');

    // Net ripple localized bulge + kinetic damping
    const bulgePeak = computeNetVertexDisplacement(1.2, 1.5, 1.0, 1.2, 1.5, 0.95, 0.08);
    const bulgeSettled = computeNetVertexDisplacement(1.2, 1.5, 1.0, 1.2, 1.5, 0.95, 2.0);
    assert.ok(bulgePeak > 0.25, 'Net must visibly bulge on goal impact');
    assert.ok(Math.abs(bulgeSettled) < 0.08, 'Net must damp cleanly over time');
  });

  it('produces smooth Bézier S-curves and defender inertia pursuit', () => {
    const mid = evaluateCubicBezier({ x: 0, z: 0 }, { x: 2, z: -4 }, { x: 4, z: 4 }, { x: 6, z: 0 }, 0.5);
    assert.ok(Math.abs(mid.x - 3) < 0.01);
    const pursued = stepDefenderWithInertia({ x: 0, z: 0 }, { x: 0, z: 5 }, { x: 0, z: -5 }, 0.1);
    assert.ok(pursued.vel.z > 0, 'Inertia must prevent instantaneous reversal on feint');
  });
});

describe('HoloSim 3D — Module 1 & 5 Scenarios, Bilingual i18n, FOV, Share Code & JSON Import', () => {
  it('evaluates all 4 playable scenarios cleanly including Bullet-Time, Multiverse Split, Save vs Goal, and 7v7 Switch', () => {
    const s1Goal = evaluateScenarioFrame({
      scenarioId: 's1_dribble_curl',
      pitchFormat: '6v6',
      simTime: 9.25,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    assert.ok(s1Goal.players.length >= 6);
    assert.ok(s1Goal.netRipple !== null, 'Scenario 1 must trigger procedural Net Ripple on top-corner curl');

    const s2Save = evaluateScenarioFrame({
      scenarioId: 's2_shot_duel',
      pitchFormat: '6v6',
      simTime: 3.1,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    assert.equal(s2Save.calloutBadge, 'save');

    const s2Goal = evaluateScenarioFrame({
      scenarioId: 's2_shot_duel',
      pitchFormat: '6v6',
      simTime: 9.45,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    assert.equal(s2Goal.calloutBadge, 'goal');

    const s3Scan = evaluateScenarioFrame({
      scenarioId: 's3_press_escape',
      pitchFormat: '6v6',
      simTime: 1.8,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    assert.equal(s3Scan.autoCamera.mode, 'fpv');
    assert.ok(s3Scan.countdown?.active, 'Scenario 3 FPV must show circular Decision Countdown');
    assert.ok(s3Scan.tunnelVisionIntensity > 0, 'Close press < 2.5m must activate Tunnel Vision');

    const s3Freeze = evaluateScenarioFrame({
      scenarioId: 's3_press_escape',
      pitchFormat: '6v6',
      simTime: 3.3,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    assert.equal(s3Freeze.timeScaleOverride, 0.0);
    assert.ok(s3Freeze.telemetry.visionCones.length >= 1);
    assert.ok(s3Freeze.telemetry.blindSpots.length >= 1);
    assert.ok((s3Freeze.telemetry.passingTriangles?.length ?? 0) >= 1, 'S3 Freeze must emit Emerald passing triangle');
    assert.ok(s3Freeze.players.some((p) => p.isOpenTarget), 'S3 Freeze must mark open target receiver');

    const s3Split = evaluateScenarioFrame({
      scenarioId: 's3_press_escape',
      pitchFormat: '6v6',
      simTime: 6.0,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    assert.equal(s3Split.timeScaleOverride, 0.65);
    assert.ok(s3Split.players.some((p) => p.cloneKind === 'wrong_red'));
    assert.ok(s3Split.players.some((p) => p.cloneKind === 'optimal_green'));

    const s4 = evaluateScenarioFrame({
      scenarioId: 's4_weak_side_7v7',
      pitchFormat: '7v7',
      simTime: 3.5,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    assert.equal(s4.players.length, 14, '7v7 scenario must field 14 players');
    assert.ok((s4.telemetry.passingTriangles?.length ?? 0) >= 1, 'S4 must emit passing triangle');
    assert.ok(s4.players.some((p) => p.isOpenTarget), 'S4 must mark weak-side open receiver');

    // Pitch auto-sync & exact 7v7 50x30m dimensions
    const dims7v7 = getPitchDimensions('7v7');
    assert.equal(dims7v7.length, 50);
    assert.equal(dims7v7.width, 30);
    assert.equal(getRecommendedPitchFormat('s1_dribble_curl'), '6v6');
    assert.equal(getRecommendedPitchFormat('s2_shot_duel'), '6v6');
    assert.equal(getRecommendedPitchFormat('s3_press_escape'), '6v6');
    assert.equal(getRecommendedPitchFormat('s4_weak_side_7v7'), '7v7');
  });

  it('recalibrates vertical FOV wider for 9:16 Reels so wide wingers are never cropped', () => {
    const fov16x9 = computeCalibratedVerticalFov(52, 16 / 9, '16:9');
    const fov9x16 = computeCalibratedVerticalFov(52, 9 / 16, '9:16');
    assert.ok(fov9x16 > fov16x9 + 15, `9:16 vertical FOV (${fov9x16}) should expand vs 16:9 (${fov16x9})`);
  });

  it('round-trips Share Code export/import (including pitchTheme & custom script) and parses one-way MAYDAN HQ JSON formations', () => {
    const customScript = '0.0s | CAM FPV player=10 fov=70 scan=right\n2.0s | CAM ORBIT target=10 degrees=45 duration=1.5s';
    const code = encodeHoloSimShareCode({
      v: 1,
      sc: 's3_press_escape',
      pf: '7v7',
      pt: 'dark_slate',
      cm: 'xray',
      ar: '9:16',
      lg: 'ar',
      t: 3.45,
      sp: 0.25,
      mv: true,
      dt: false,
      vs: true,
      fp: 'u10',
      sr: customScript,
    });
    assert.ok(code.startsWith('HS1-'));
    const decoded = decodeHoloSimShareCode(`https://maydan.app/?tab=holosim&holosim=${code}`);
    assert.ok(decoded !== null);
    assert.equal(decoded.sc, 's3_press_escape');
    assert.equal(decoded.pf, '7v7');
    assert.equal(decoded.pt, 'dark_slate');
    assert.equal(decoded.sr, customScript);
    assert.equal(decoded.lg, 'ar');
    assert.equal(decoded.sp, 0.25);
    assert.equal(decoded.t, 3.45);

    // Omitted pitchTheme defaults to MAYDAN Obsidian Charcoal ('maydan_obsidian')
    const legacyCode = encodeHoloSimShareCode({
      v: 1,
      sc: 's1_dribble_curl',
      pf: '6v6',
      cm: 'auto',
      ar: '16:9',
      lg: 'en',
      t: 1.0,
      sp: 1.0,
      mv: true,
      dt: true,
      vs: true,
    });
    const decodedLegacy = decodeHoloSimShareCode(legacyCode);
    assert.equal(decodedLegacy?.pt, 'maydan_obsidian');

    const parsed = parseMaydanFormationJson(SAMPLE_MAYDAN_7V7_JSON);
    assert.ok(parsed !== null);
    assert.equal(parsed.pitchFormat, '7v7');
    assert.equal(parsed.players.length, 14);
  });

  it('provides 100% parity between EN and AR localization keys', () => {
    assert.equal(HOLOSIM_I18N.en.hud3d.you, 'YOU');
    assert.equal(HOLOSIM_I18N.ar.hud3d.you, 'أنت');
    assert.equal(HOLOSIM_I18N.en.hud3d.whereDoYouPass, 'WHERE DO YOU PASS?');
    assert.equal(HOLOSIM_I18N.ar.hud3d.whereDoYouPass, 'أين تمرر؟');
    assert.deepEqual(Object.keys(HOLOSIM_I18N.en.controls), Object.keys(HOLOSIM_I18N.ar.controls));
    assert.deepEqual(Object.keys(HOLOSIM_I18N.en.hud3d), Object.keys(HOLOSIM_I18N.ar.hud3d));
    assert.deepEqual(Object.keys(HOLOSIM_I18N.en.phases), Object.keys(HOLOSIM_I18N.ar.phases));
    assert.deepEqual(Object.keys(HOLOSIM_I18N.en.pitchThemes), Object.keys(HOLOSIM_I18N.ar.pitchThemes));
    assert.deepEqual(Object.keys(HOLOSIM_I18N.en.scriptEditor.chips), Object.keys(HOLOSIM_I18N.ar.scriptEditor.chips));
  });
});

describe('HoloSim 3D — Scriptable Camera & Choreography Director', () => {
  it('validates all default scenario scripts, extra templates, JSON format, and reports exact line errors', async () => {
    const {
      DEFAULT_SCENARIO_SCRIPTS,
      EXTRA_SCRIPT_TEMPLATES,
      parseDirectorScript,
      QUICK_INSERT_SNIPPETS,
    } = await import('./scriptDirector');

    for (const [key, script] of Object.entries(DEFAULT_SCENARIO_SCRIPTS)) {
      const res = parseDirectorScript(script);
      assert.equal(res.valid, true, `Default script ${key} must be valid: ${JSON.stringify(res.errors)}`);
      assert.ok(res.commands.length >= 3, `Default script ${key} should have multiple commands`);
    }

    for (const [key, script] of Object.entries(EXTRA_SCRIPT_TEMPLATES)) {
      const res = parseDirectorScript(script);
      assert.equal(res.valid, true, `Template ${key} must be valid`);
    }

    // All 7 Quick-Insert snippets parse cleanly
    for (const [key, fn] of Object.entries(QUICK_INSERT_SNIPPETS)) {
      const res = parseDirectorScript(fn(2.5));
      assert.equal(res.valid, true, `Quick-Insert snippet ${key} must parse cleanly`);
      assert.equal(res.commands.length, 1);
    }

    // JSON script array support
    const jsonRes = parseDirectorScript(
      JSON.stringify([
        { time: 0, kind: 'CAM_FPV', player: 10, fov: 70 },
        { time: 2.0, kind: 'CAM_ORBIT', target: '10', degrees: 60, duration: 1.5 },
      ]),
    );
    assert.equal(jsonRes.valid, true);
    assert.equal(jsonRes.commands.length, 2);

    // Exact line syntax error highlighting (bilingual EN + AR)
    const bad = parseDirectorScript([
      '0.0s | CAM FPV player=10 fov=70',
      'badtime | CAM XRAY height=26',
      '2.0s | CAM UNKNOWN_MODE',
      '3.0s | TELEPORT player=10',
    ].join('\n'));
    assert.equal(bad.valid, false);
    assert.equal(bad.errors.length, 3);
    assert.equal(bad.errors[0]!.line, 2);
    assert.equal(bad.errors[1]!.line, 3);
    assert.equal(bad.errors[2]!.line, 4);
    assert.ok(bad.errors[0]!.messageEn.length > 5 && bad.errors[0]!.messageAr.length > 5);
  });

  it('applies CAM ORBIT, FREEZE, SPEED, bilingual COUNTDOWN, and dual-outcome SHOT directives cleanly', async () => {
    const { applyScriptDirectivesToFrame, parseDirectorScript } = await import('./scriptDirector');
    const dims = getPitchDimensions('6v6');

    const script = [
      '0.0s | COUNTDOWN 2.0s text_en="SCAN RIGHT!" text_ar="امسح اليمين!"',
      '1.0s | FREEZE duration=1.5s',
      '1.0s | SPEED 0.25x',
      '1.0s | CAM ORBIT target=10 degrees=90 duration=2.0s',
      '4.0s | SHOT player=10 target=center speed=16 curve=none',
      '8.0s | SHOT player=10 target=top_right speed=26 curve=high',
    ].join('\n');
    const parsed = parseDirectorScript(script);
    assert.equal(parsed.valid, true);

    const baseAt15 = evaluateScenarioFrame({
      scenarioId: 's1_dribble_curl',
      pitchFormat: '6v6',
      simTime: 1.5,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    const out15 = applyScriptDirectivesToFrame(baseAt15, parsed, dims, {
      multiverseEnabled: true,
      decisionTimerEnabled: true,
    });
    assert.equal(out15.timeScaleOverride, 0.0, 'FREEZE command must set timeScaleOverride to 0.0');
    assert.equal(out15.scriptSpeedOverride, 0.25, 'SPEED command must set scriptSpeedOverride to 0.25');
    assert.equal(out15.countdown?.customTextEn, 'SCAN RIGHT!');
    assert.equal(out15.countdown?.customTextAr, 'امسح اليمين!');
    assert.ok(out15.autoCamera.orbit, 'CAM ORBIT must attach smooth orbital camera config');
    assert.equal(out15.autoCamera.orbit?.degrees, 90);

    // Central slow shot at t=4.0s -> GK Save outcome
    const baseSave = evaluateScenarioFrame({
      scenarioId: 's2_shot_duel',
      pitchFormat: '6v6',
      simTime: 5.2,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    const outSave = applyScriptDirectivesToFrame(baseSave, parsed, dims, {
      multiverseEnabled: true,
      decisionTimerEnabled: true,
    });
    assert.equal(outSave.calloutBadge, 'save', 'Central slow scripted SHOT must be saved by GK');

    // Fast top-right Magnus shot at t=8.0s -> Clinical Goal + Net Ripple
    const baseGoal = evaluateScenarioFrame({
      scenarioId: 's2_shot_duel',
      pitchFormat: '6v6',
      simTime: 8.95,
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
    });
    const outGoal = applyScriptDirectivesToFrame(baseGoal, parsed, dims, {
      multiverseEnabled: true,
      decisionTimerEnabled: true,
    });
    assert.equal(outGoal.calloutBadge, 'goal', 'Fast curled top-right scripted SHOT must score');
    assert.ok(outGoal.netRipple !== null, 'Scripted goal must trigger procedural Net Ripple');
  });
});

describe('HoloSim 3D — 85° X-Ray Vertical Framing, Procedural Audio Timeline, WAV Encoder & Video Codec', () => {
  it('computes 75°-85° X-Ray camera pose framing full 9:16 pitch cleanly with zero near goalpost occlusion', async () => {
    const { computeXRayCameraFrame } = await import('./pitchConfig');
    for (const fmt of ['5v5', '6v6', '7v7', '8v8', '11v11'] as const) {
      const dims = getPitchDimensions(fmt);
      const reels = computeXRayCameraFrame(dims, 9 / 16, '9:16', 0);
      assert.ok(
        reels.elevationDeg >= 75 && reels.elevationDeg <= 85,
        `9:16 X-Ray elevation for ${fmt} must be in [75°, 85°], got ${reels.elevationDeg}°`,
      );
      const actualAngle = (Math.atan2(reels.pos.y, reels.lookAt.x - reels.pos.x) * 180) / Math.PI;
      assert.ok(actualAngle >= 75 && actualAngle <= 85, `Actual camera pitch angle must be 75°-85°, got ${actualAngle}`);
      // Attacking goal (+L/2 + goalDepth) cleanly framed inside upper viewport, near goalpost (-L/2) kept below bottom edge
      assert.ok(
        reels.topGroundX >= dims.length / 2 + dims.goalDepth,
        `9:16 X-Ray top edge (${reels.topGroundX.toFixed(1)}) must include attacking goal (${dims.length / 2 + dims.goalDepth})`,
      );
      assert.ok(
        reels.bottomGroundX >= -dims.length / 2 - 2.5,
        `9:16 X-Ray bottom edge (${reels.bottomGroundX.toFixed(1)}) must keep near goalpost clear of foreground`,
      );

      const wide = computeXRayCameraFrame(dims, 16 / 9, '16:9', 0);
      assert.ok(wide.elevationDeg >= 75 && wide.elevationDeg <= 85);
      assert.ok(wide.bottomGroundX > -dims.length / 2, `16:9 X-Ray must not let near goalpost obstruct foreground`);
    }
  });

  it('extracts deterministic procedural SFX cues across scenarios and encodes valid 48kHz stereo RIFF/WAVE PCM bytes', async () => {
    const { collectScenarioAudioTimeline, encodePcmToWavBytes } = await import('./audioSynth');
    const { DEFAULT_SCENARIO_SCRIPTS } = await import('./scriptDirector');

    const s3Timeline = collectScenarioAudioTimeline({
      scenarioId: 's3_press_escape',
      pitchFormat: '6v6',
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
      activeScriptText: DEFAULT_SCENARIO_SCRIPTS.s3_press_escape,
      scriptActive: true,
    });
    const kinds = new Set(s3Timeline.events.map((e) => e.kind));
    assert.ok(kinds.has('whistle'), 'S3 must include referee start/end whistle');
    assert.ok(kinds.has('tick'), 'S3 must include countdown ticks');
    assert.ok(kinds.has('freeze_drop'), 'S3 must include Bullet-Time sub-bass drop');
    assert.ok(kinds.has('crane_swoosh'), 'S3 must include X-Ray crane swoosh riser');
    assert.ok(kinds.has('heartbeat'), 'S3 must include FPV Tunnel Vision heartbeat');

    const s1Timeline = collectScenarioAudioTimeline({
      scenarioId: 's1_dribble_curl',
      pitchFormat: '6v6',
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
      activeScriptText: DEFAULT_SCENARIO_SCRIPTS.s1_dribble_curl,
      scriptActive: true,
    });
    const s1Kinds = new Set(s1Timeline.events.map((e) => e.kind));
    assert.ok(s1Kinds.has('strike') || s1Kinds.has('pass'), 'S1 must synthesize kick/pass impacts');
    assert.ok(s1Kinds.has('net'), 'S1 must synthesize goal net swish');

    // Verify 44-byte RIFF/WAVE header + exact 16-bit stereo byte length
    const left = new Float32Array([0, 0.5, -0.5, 1.0]);
    const right = new Float32Array([0, -0.5, 0.5, -1.0]);
    const wav = encodePcmToWavBytes(left, right, 48000);
    assert.equal(wav.byteLength, 44 + 4 * 4);
    assert.equal(String.fromCharCode(wav[0]!, wav[1]!, wav[2]!, wav[3]!), 'RIFF');
    assert.equal(String.fromCharCode(wav[8]!, wav[9]!, wav[10]!, wav[11]!), 'WAVE');
    assert.equal(String.fromCharCode(wav[36]!, wav[37]!, wav[38]!, wav[39]!), 'data');
  });

  it('selects MP4 H.264 first and falls back cleanly to VP9/Opus WebM for video export', async () => {
    const { pickBestVideoMimeType, resolveExportDimensions } = await import('./videoExporter');

    const mp4Pick = pickBestVideoMimeType((m) => m.startsWith('video/mp4'));
    assert.equal(mp4Pick.extension, 'mp4');
    assert.ok(mp4Pick.mimeType.includes('mp4'));

    const webmPick = pickBestVideoMimeType((m) => m === 'video/webm;codecs=vp9,opus');
    assert.equal(webmPick.extension, 'webm');
    assert.equal(webmPick.mimeType, 'video/webm;codecs=vp9,opus');

    const reelsFull = resolveExportDimensions('9:16', false);
    assert.equal(reelsFull.width, 1080);
    assert.equal(reelsFull.height, 1920);
    assert.equal(reelsFull.bitrate, 8_000_000);

    const reelsLite = resolveExportDimensions('9:16', true);
    assert.equal(reelsLite.width, 720);
    assert.equal(reelsLite.height, 1280);
  });

  it('scales visual Star-Panel ball cleanly to 0.34m in tactical/X-Ray views and 0.22m in FPV/Close-Up', async () => {
    const { computeVisualBallRadius } = await import('./pitchConfig');
    const { HOLOSIM_COLORS } = await import('./types');

    assert.equal(computeVisualBallRadius('xray'), 0.34);
    assert.equal(computeVisualBallRadius('broadcast'), 0.34);
    assert.equal(computeVisualBallRadius('fpv'), 0.22);
    assert.equal(computeVisualBallRadius('closeup'), 0.22);

    assert.equal(HOLOSIM_COLORS.obsidianBg, '#050608');
    assert.equal(HOLOSIM_COLORS.obsidianStripeEven, '#101215');
    assert.equal(HOLOSIM_COLORS.obsidianStripeOdd, '#15181C');
    assert.equal(HOLOSIM_COLORS.goalpostWhite, '#CBD5E1');
  });
});

describe('HoloSim 3D — Scenario #5 (Messi #10 DNA: Walk, Impossible Pass, S-Feint & Extreme R2 Curler)', () => {
  it('auto-syncs Scenario #5 to 6v6, exposes EN/AR titles, and round-trips via Share Code', () => {
    assert.equal(getRecommendedPitchFormat('s5_messi_10_dna'), '6v6');
    assert.ok(HOLOSIM_I18N.en.scenarios.s5_messi_10_dna.title.includes('Messi #10 DNA'));
    assert.ok(HOLOSIM_I18N.ar.scenarios.s5_messi_10_dna.title.includes('أسطورة رقم 10'));

    const code = encodeHoloSimShareCode({
      v: 1,
      sc: 's5_messi_10_dna',
      pf: '6v6',
      pt: 'maydan_obsidian',
      cm: 'auto',
      ar: '16:9',
      lg: 'ar',
      t: 9.8,
      sp: 1.0,
      mv: true,
      dt: true,
      vs: true,
    });
    const decoded = decodeHoloSimShareCode(code);
    assert.ok(decoded !== null);
    assert.equal(decoded.sc, 's5_messi_10_dna');
    assert.equal(decoded.pf, '6v6');
  });

  it('parses verbatim 10-line multi-command Scenario #5 script cleanly including WALK_SCAN, no_look_curve, trivela, S_feint, r2_curler, and CAM CHASE', async () => {
    const { DEFAULT_SCENARIO_SCRIPTS, parseDirectorScript } = await import('./scriptDirector');

    const parsed = parseDirectorScript(DEFAULT_SCENARIO_SCRIPTS.s5_messi_10_dna);
    assert.equal(parsed.valid, true, `Scenario #5 script errors: ${JSON.stringify(parsed.errors)}`);
    assert.equal(parsed.errors.length, 0);

    const kinds = new Set(parsed.commands.map((c) => c.kind));
    assert.ok(kinds.has('WALK_SCAN'), 'Must parse WALK_SCAN');
    assert.ok(kinds.has('CAM_FPV'), 'Must parse CAM FPV');
    assert.ok(kinds.has('CAM_XRAY'), 'Must parse CAM XRAY');
    assert.ok(kinds.has('CAM_ORBIT'), 'Must parse CAM ORBIT');
    assert.ok(kinds.has('CAM_SIDE'), 'Must parse CAM SIDE');
    assert.ok(kinds.has('CAM_CHASE'), 'Must parse CAM CHASE');
    assert.ok(kinds.has('PASS'), 'Must parse PASS');
    assert.ok(kinds.has('DRIBBLE'), 'Must parse DRIBBLE');
    assert.ok(kinds.has('SHOT'), 'Must parse SHOT');
    assert.ok(kinds.has('OVERLAY'), 'Must parse OVERLAY');

    const noLook = parsed.commands.find((c) => c.kind === 'PASS' && c.passType === 'no_look_curve');
    assert.ok(noLook, 'Must parse PASS type=no_look_curve');

    const laneOverlay = parsed.commands.find((c) => c.kind === 'OVERLAY' && c.impossibleLane === true);
    assert.ok(laneOverlay, 'Must parse OVERLAY impossible_lane=on');

    const feint = parsed.commands.find((c) => c.kind === 'DRIBBLE' && c.curve === 'S_feint');
    assert.ok(feint, 'Must parse DRIBBLE curve=S_feint');

    const r2Shot = parsed.commands.find(
      (c) => c.kind === 'SHOT' && c.style === 'r2_curler' && c.foot === 'left' && c.curve === 'extreme',
    );
    assert.ok(r2Shot, 'Must parse left-foot extreme r2_curler SHOT');

    const chase = parsed.commands.find((c) => c.kind === 'CAM_CHASE');
    assert.ok(chase && chase.kind === 'CAM_CHASE' && chase.behindPlayer === 10 && chase.offset);
    assert.ok(Math.abs(chase.offset.x - 1.6) < 0.01 && Math.abs(chase.offset.y - 1.55) < 0.01);

    // Trivela variant also parses cleanly
    const trivela = parseDirectorScript('1.0s | PASS from=10 to=9 type=trivela');
    assert.equal(trivela.valid, true);
    assert.equal(trivela.commands[0]?.kind, 'PASS');
  });

  it('enforces strictly grounded Messi #10 Walk-Scan, Low-CG Burst S-Feint, Impossible Laser Lane, and CAM CHASE', async () => {
    const { DEFAULT_SCENARIO_SCRIPTS, applyScriptDirectivesToFrame, parseDirectorScript } = await import('./scriptDirector');
    const { evaluateAthleteBiomechanics } = await import('./biomechanics');
    const dims = getPitchDimensions('6v6');
    const parsed = parseDirectorScript(DEFAULT_SCENARIO_SCRIPTS.s5_messi_10_dna);

    const evalAt = (simTime: number) =>
      applyScriptDirectivesToFrame(
        evaluateScenarioFrame({
          scenarioId: 's5_messi_10_dna',
          pitchFormat: '6v6',
          simTime,
          multiverseEnabled: true,
          decisionTimerEnabled: true,
          customFormation: null,
        }),
        parsed,
        dims,
        { multiverseEnabled: true, decisionTimerEnabled: true },
      );

    // Phase 1 (t=1.2s): Calm 1.3 m/s Walk & ±40° Head Scan, strictly grounded
    const fWalk = evalAt(1.2);
    const mWalk = fWalk.players.find((p) => p.id === 'u10')!;
    assert.equal(mWalk.position.y, 0, 'Messi must stay strictly on pitch plane during walk');
    assert.equal(mWalk.walkCalmMode, true);
    const walkSpeed = Math.hypot(mWalk.velocity.x, mWalk.velocity.z);
    assert.ok(walkSpeed >= 1.1 && walkSpeed <= 1.5, `Walk speed must be ~1.3 m/s, got ${walkSpeed}`);
    const walkPose = evaluateAthleteBiomechanics(mWalk, 1.2, 2.0);
    assert.ok(walkPose.leftLeg.footWorldY >= 0 && walkPose.rightLeg.footWorldY >= 0);

    // Phase 2 (t=3.5s): X-Ray Freeze + Impossible Laser Lane between #4 and #5
    const fXray = evalAt(3.5);
    assert.equal(fXray.timeScaleOverride, 0.0, 'X-Ray Freeze must freeze time');
    assert.ok((fXray.telemetry.impossibleLanes?.length ?? 0) >= 1, 'Impossible laser lane must be active during X-Ray');
    assert.ok(fXray.telemetry.visionCones.length >= 2, 'Defenders #4 and #5 must emit vision cones');

    // Phase 4 (t=8.4s): Low-CG Burst S-Feint (-7cm pelvis drop, >=21° forward torso lean, ball glued <= 0.35m)
    const fFeint = evalAt(8.4);
    const mBurst = fFeint.players.find((p) => p.id === 'u10')!;
    assert.equal(mBurst.position.y, 0, 'Zero hopping during S-Feint burst');
    assert.equal(mBurst.burstAccel, true);
    const burstPose = evaluateAthleteBiomechanics(mBurst, 8.4, 8.0);
    assert.ok(burstPose.pelvisY < walkPose.pelvisY - 0.05, 'Low-CG burst must visibly drop pelvis by ~7cm');
    assert.ok(burstPose.torsoPitch >= 0.36, `Low-CG burst forward lean must be ~22° (>=0.36 rad), got ${burstPose.torsoPitch}`);
    assert.ok(burstPose.leftLeg.footWorldY >= 0 && burstPose.rightLeg.footWorldY >= 0);
    const ballDist = Math.hypot(fFeint.ball.position.x - mBurst.position.x, fFeint.ball.position.z - mBurst.position.z);
    assert.ok(ballDist <= 0.36, `Close-control dribble must keep ball <=0.35m from #10, got ${ballDist.toFixed(3)}m`);
    assert.ok(fFeint.telemetry.momentumVectors.length >= 1, 'Defender #4 overcommitment must render #FF3B30 momentum arrow');

    // Phase 5 (t=9.95s): CAM CHASE active behind #10 tracking ball in flight
    const fChase = evalAt(9.95);
    assert.ok(fChase.autoCamera.chase, 'CAM CHASE config must be active at t=9.95s');
    assert.equal(fChase.autoCamera.chase?.behindPlayerId, 'u10');
    assert.equal(fChase.ball.inFlight, true);
    assert.equal(fChase.scriptSpeedOverride, 0.25);

    // Goal impact + Final celebratory Freeze (t=12.5s)
    const fGoal = evalAt(10.5);
    assert.equal(fGoal.calloutBadge, 'goal');
    assert.ok(fGoal.netRipple !== null && fGoal.netRipple.active, 'R2 curler must trigger localized net ripple');

    const fEnd = evalAt(12.5);
    assert.equal(fEnd.timeScaleOverride, 0.0);
    assert.equal(fEnd.calloutBadge, 'goal');
    assert.equal(fEnd.countdown?.customTextEn, 'TOP-90 R2 CURLER');
    assert.equal(fEnd.countdown?.customTextAr, 'آرتو بالزاوية 90');
  });

  it('solves Extreme Magnus R2 Curler aiming 1.2m outside far left post and bending back into top-90 corner past GK', async () => {
    const { solveExtremeR2CurlerShot, solveGoalkeeperIntercept } = await import('./ballistics');
    const dims = getPitchDimensions('6v6');
    const origin = { x: 11.4, y: 0.11, z: 2.2 };

    const curler = solveExtremeR2CurlerShot(origin, dims, { targetCorner: 'top_left', speedMps: 25.5 });
    const dx = dims.length / 2 - origin.x;
    const initialProjectedZ = origin.z + (curler.initialVelocity.z / curler.initialVelocity.x) * dx;
    const farLeftPostZ = -dims.goalWidth / 2;

    assert.ok(
      initialProjectedZ <= farLeftPostZ - 1.15,
      `R2 Curler must initially aim >=1.15m outside far left post (${farLeftPostZ}), got z=${initialProjectedZ.toFixed(2)}`,
    );
    assert.ok(
      curler.predictedHit.z > farLeftPostZ + 0.05 && curler.predictedHit.z < farLeftPostZ + 0.7,
      `R2 Curler must curve violently inward into top-left corner, crossed at z=${curler.predictedHit.z.toFixed(2)}`,
    );
    assert.ok(
      curler.predictedHit.y >= dims.goalHeight * 0.72 && curler.predictedHit.y <= dims.goalHeight - 0.1,
      `R2 Curler must finish in top-90 height window, got y=${curler.predictedHit.y.toFixed(2)}`,
    );

    const gk = solveGoalkeeperIntercept(
      origin,
      curler.initialVelocity,
      curler.spin,
      { x: dims.length / 2 - 1.1, y: 0, z: 0.55 },
      dims,
      4.5,
    );
    assert.equal(gk.outcome, 'goal', 'Diving GK must miss the top-90 R2 curler');
  });

  it('emits full procedural audio cue timeline for Scenario #5 (heartbeat, freeze_drop, crane_swoosh, pass, strike, net)', async () => {
    const { collectScenarioAudioTimeline } = await import('./audioSynth');
    const { DEFAULT_SCENARIO_SCRIPTS } = await import('./scriptDirector');

    const tl = collectScenarioAudioTimeline({
      scenarioId: 's5_messi_10_dna',
      pitchFormat: '6v6',
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
      activeScriptText: DEFAULT_SCENARIO_SCRIPTS.s5_messi_10_dna,
      scriptActive: true,
    });
    const kinds = new Set(tl.events.map((e) => e.kind));
    assert.ok(kinds.has('heartbeat'), 'S5 must emit heartbeat during calm walk');
    assert.ok(kinds.has('freeze_drop'), 'S5 must emit sub-bass drop on X-Ray freeze');
    assert.ok(kinds.has('crane_swoosh'), 'S5 must emit crane swoosh on X-Ray');
    assert.ok(kinds.has('pass'), 'S5 must emit pass thump on no-look/layoff');
    assert.ok(kinds.has('strike'), 'S5 must emit strike boom on R2 curler');
    assert.ok(kinds.has('net'), 'S5 must emit net swish on top-90 goal');
  });
});

describe('HoloSim 3D — Scenario #6 (The Magic Half-Turn: 30.0s Deterministic Reels Timeline)', () => {
  it('auto-syncs Scenario #6 to 6v6, exposes bilingual AR/EN metadata, and round-trips via Share Code', () => {
    assert.equal(getRecommendedPitchFormat('s6_magic_half_turn'), '6v6');
    assert.equal(SCENARIO_DURATIONS.s6_magic_half_turn, 30.0);
    assert.ok(HOLOSIM_I18N.ar.scenarios.s6_magic_half_turn.title.includes('اللمسة السحرية'));
    assert.ok(HOLOSIM_I18N.en.scenarios.s6_magic_half_turn.title.includes('Magic Half-Turn'));

    const code = encodeHoloSimShareCode({
      v: 1,
      sc: 's6_magic_half_turn',
      pf: '6v6',
      pt: 'maydan_obsidian',
      cm: 'auto',
      ar: '9:16',
      lg: 'ar',
      t: 14.5,
      sp: 1.0,
      mv: true,
      dt: true,
      vs: true,
    });
    const decoded = decodeHoloSimShareCode(code);
    assert.ok(decoded !== null);
    assert.equal(decoded.sc, 's6_magic_half_turn');
    assert.equal(decoded.pf, '6v6');
    assert.equal(decoded.ar, '9:16');
  });

  it('guarantees strict 30.0s determinism, 0.14m ball radius, grounded y=0 players, clean separation >= 0.85m, and zero circular timer across all 0..30s', () => {
    for (let sec = 0; sec <= 30; sec += 0.5) {
      const f = evaluateScenarioFrame({
        scenarioId: 's6_magic_half_turn',
        pitchFormat: '6v6',
        simTime: sec,
        multiverseEnabled: true,
        decisionTimerEnabled: true,
        customFormation: null,
      });

      assert.equal(f.duration, 30.0);
      assert.equal(f.ballRadiusOverrideM, 0.14);
      assert.equal(f.countdown, null, `Top circular timer must be hidden at t=${sec}`);
      assert.equal(f.timeScaleOverride, null, `Deterministic timeline must never stall timeScale at t=${sec}`);

      for (const p of f.players) {
        assert.equal(p.position.y, 0, `Player ${p.id} must remain strictly grounded at y=0 at t=${sec}`);
      }

      // Check clean separation between every pair of players (no clipping/overlapping!)
      for (let i = 0; i < f.players.length; i++) {
        for (let j = i + 1; j < f.players.length; j++) {
          const a = f.players[i]!;
          const b = f.players[j]!;
          const dist = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
          assert.ok(
            dist >= 0.84,
            `Players ${a.id} and ${b.id} overlap (${dist.toFixed(2)}m < 0.85m) at t=${sec}s`,
          );
        }
      }
    }
  });

  it('verifies all 5 exact narrative beats, captions, badges, frozen statue defender, 2 glowing lanes, goal net ripple, and CTA card', () => {
    const evalAt = (t: number) =>
      evaluateScenarioFrame({
        scenarioId: 's6_magic_half_turn',
        pitchFormat: '6v6',
        simTime: t,
        multiverseEnabled: true,
        decisionTimerEnabled: true,
        customFormation: null,
      });

    // Beat 1: THE HOOK (0.0s - 3.0s)
    const b1Start = evalAt(0.1);
    assert.equal(b1Start.soundCue, 'alert_hit');
    const b1 = evalAt(1.4);
    assert.ok(b1.magicOverlay && b1.magicOverlay.edgeFlashRedOpacity > 0.1, 'Beat 1 must pulse crimson edge flash');
    assert.equal(b1.magicOverlay.topBadgeTextAr, 'غلط فادح! ⚠️');
    assert.equal(b1.magicOverlay.topBadgeVariant, 'danger');

    // Beat 2: THE MISTAKE (3.0s - 8.0s)
    const b2Steal = evalAt(5.25);
    assert.equal(b2Steal.soundCue, 'error_buzzer');
    const b2 = evalAt(5.8);
    const p10b2 = b2.players.find((p) => p.number === 10 && p.team === 'user');
    assert.ok(p10b2, 'Player #10 must exist in Beat 2');
    assert.equal(p10b2.badgeKey, 'red_x', 'Glowing crimson X must stamp above #10 after steal');
    assert.equal(p10b2.dangerRing, true, 'Subtle red danger ring must glow beneath #10 after steal');
    assert.equal(b2.magicOverlay?.bottomCaptionAr, 'لا توقف بظهرك للخصم ❌');

    // Beat 3: THE SOLUTION (8.0s - 18.0s)
    const b3Rewind = evalAt(8.18);
    assert.ok(b3Rewind.magicOverlay && b3Rewind.magicOverlay.rewindFlashGoldOpacity > 0.2, 'Golden rewind flash must fire 8.0-8.4s');
    assert.equal(evalAt(8.05).soundCue, 'rewind_zip');

    const b3HalfTurn = evalAt(9.55);
    assert.equal(b3HalfTurn.soundCue, 'swoosh');
    assert.equal(b3HalfTurn.magicOverlay?.bottomCaptionAr, 'نص لفة + استلام بالمساحة الفاضية ⚡');

    const b3Statue = evalAt(14.55);
    assert.equal(b3Statue.soundCue, 'swoosh');
    const p4Statue = b3Statue.players.find((p) => p.number === 4 && p.team === 'opponent');
    assert.ok(p4Statue, 'Defender #4 must exist in Beat 3');
    assert.equal(p4Statue.speed, 0, 'Defender #4 must freeze completely like a statue');
    assert.equal(p4Statue.badgeKey, 'statue', 'Frozen defender #4 must show statue badge');
    assert.equal(
      b3Statue.telemetry.impossibleLanes?.length,
      2,
      'Two glowing emerald-gold lanes (passing lane + shooting corridor) must light up simultaneously',
    );
    assert.equal(b3Statue.magicOverlay?.bottomCaptionAr, 'المدافع صار تمثال... والمساحة مفتوحة!');

    // Beat 4: THE RESULT (18.0s - 24.0s)
    const b4Goal = evalAt(22.15);
    assert.equal(b4Goal.magicOverlay?.topBadgeTextAr, 'احترف اللعبة 👑');
    assert.equal(b4Goal.magicOverlay?.topBadgeVariant, 'gold');
    assert.ok(b4Goal.netRipple && b4Goal.netRipple.active, 'Goal impact must trigger net ripple at 22.0s');

    // Beat 5: CALL TO ACTION (24.0s - 30.0s)
    const b5Chime = evalAt(24.25);
    assert.equal(b5Chime.soundCue, 'cta_chime');
    const b5 = evalAt(27.0);
    assert.ok(b5.magicOverlay && b5.magicOverlay.vignetteDarkOpacity >= 0.50, 'Beat 5 must softly darken pitch (vignette ~0.55)');
    assert.equal(b5.magicOverlay.showCtaSaveCard, true, 'Beat 5 must display animated Bookmark/Save CTA card');
    assert.ok(b5.autoCamera.orbit, 'Beat 5 must run celebratory slow-orbit camera around #10');
  });

  it('collects complete procedural SFX timeline for Scenario #6 without stray referee whistle', async () => {
    const { collectScenarioAudioTimeline } = await import('./audioSynth');
    const { DEFAULT_SCENARIO_SCRIPTS } = await import('./scriptDirector');

    const tl = collectScenarioAudioTimeline({
      scenarioId: 's6_magic_half_turn',
      pitchFormat: '6v6',
      multiverseEnabled: true,
      decisionTimerEnabled: true,
      customFormation: null,
      activeScriptText: DEFAULT_SCENARIO_SCRIPTS.s6_magic_half_turn,
      scriptActive: true,
    });
    assert.equal(tl.durationSec, 30.0);
    const kinds = new Set(tl.events.map((e) => e.kind));
    assert.ok(kinds.has('alert_hit'), 'S6 must emit Beat 1 alert_hit');
    assert.ok(kinds.has('error_buzzer'), 'S6 must emit Beat 2 error_buzzer');
    assert.ok(kinds.has('rewind_zip'), 'S6 must emit Beat 3 rewind_zip');
    assert.ok(kinds.has('swoosh'), 'S6 must emit Beat 3 swooshes');
    assert.ok(kinds.has('strike'), 'S6 must emit Beat 4 strike');
    assert.ok(kinds.has('net'), 'S6 must emit Beat 4 net swish');
    assert.ok(kinds.has('cta_chime'), 'S6 must emit Beat 5 cta_chime');
    assert.ok(!kinds.has('whistle'), 'S6 narrative Reels timeline must not emit stray referee whistle');
  });
});
