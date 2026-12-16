import test from 'node:test';
import assert from 'node:assert/strict';
import { HQ_AGENTS, VIRAL_FORMATS } from './agents';
import {
  analyzeSentenceRhythm,
  applyMeasuredSceneAudioDurations,
  computeGrowthBrainSummary,
  convertHqProjectToFactoryIdea,
  detectMemoryDuplicate,
  enforceFadiQaGate,
  sanitizeBlueprintGeometry,
  scanBlacklistViolations,
} from './humanizerAndQa';
import {
  buildStage1PlanPrompt,
  buildStage2ScriptPrompt,
  buildStage3BlueprintPrompt,
  buildStage4FadiQaPrompt,
  buildStage5PublishPrompt,
  routeCeoOrderToAgent,
} from './agentPrompts';
import {
  buildEmptyHqState,
  deserializeHqState,
  serializeHqState,
} from './storage';
import { trimHumanRecordingFloat32 } from './audioStudioUtils';
import { callSharedGeminiJson, sanitizeAndParseGeminiJson } from '../factory/aiProvider';
import {
  AGENT_DESK_SPECS,
  CEO_APPROVAL_WALL_POS,
  computeOfficePath,
  computeResponsiveCamera,
  createInitialOfficeSimulation,
  FADI_CONFRONT_POS,
  FADI_DOOR_WAYPOINT,
  hitTestOffice,
  isoToScreen,
  screenToIso,
  stepOfficeSimulation,
} from './isometricEngine';
import {
  computeBallTrajectoryState,
  evaluateSceneAtProgress,
  projectPitchPoint3D,
} from './hq3dRenderer';
import { DEFAULT_FACTORY_SETTINGS } from '../factory/types';
import { AgentId, AgentStatus, HqVideoProject, MaydanBlueprint, Stage1PlanOutput, Stage2ScriptOutput } from './types';

function makeTestProject(): HqVideoProject {
  const blueprint: MaydanBlueprint = {
    id: 'hq-real-test-001',
    pitchType: '7v7',
    format: 'tactical_breakdown',
    durationSec: 36.4,
    freezeAtSec: 1.2,
    scenes: [
      {
        sceneId: 'scene-1',
        startSec: 0,
        endSec: 9.2,
        actualAudioDuration: 9.2,
        narrationText: 'خصمك ضاغط 2-3-1 وقافل العمق بظل التغطية؟',
        overlayText: 'فخ الضغط العالي ❌',
        cameraView: { angle: 'freeze_zoom', zoom: 1.25, focusTarget: [50, 48], pitchTilt: 0.62 },
        animationData: {
          players: [
            { id: 'CM', team: 'gold', role: 'CM', from: [50, 62], to: [48, 56] },
            { id: 'RW', team: 'gold', role: 'RW', from: [80, 46], to: [84, 24] },
            { id: 'O9', team: 'opponent', role: 'ST', from: [50, 44], to: [49, 51] },
          ],
          ball: { from: [50, 62], to: [48, 56], arc: 'ground', passType: 'dribble', isLofted: false, arcHeight: 0 },
          passType: 'dribble',
          vfx: [
            { type: 'cover_shadow', from: [50, 44], target: [50, 30], spreadDeg: 36, label: 'ظل التغطية' },
            { type: 'pressure_zone', target: [48, 54], radius: 12, label: 'ضغط عالي' },
          ],
          isRewindTransition: false,
        },
        cameraAngle: 'freeze_zoom',
        zoomTarget: [50, 48],
        players: [
          { id: 'CM', team: 'gold', role: 'CM', from: [50, 62], to: [48, 56] },
          { id: 'RW', team: 'gold', role: 'RW', from: [80, 46], to: [84, 24] },
          { id: 'O9', team: 'opponent', role: 'ST', from: [50, 44], to: [49, 51] },
        ],
        ball: { from: [50, 62], to: [48, 56], arc: 'ground', passType: 'dribble', isLofted: false, arcHeight: 0 },
        vfx: [
          { type: 'cover_shadow', from: [50, 44], target: [50, 30], spreadDeg: 36, label: 'ظل التغطية' },
        ],
        captionAR: 'فخ الضغط العالي ❌',
        captionEN: 'High Press Trap ❌',
        voiceAR: 'خصمك ضاغط 2-3-1 وقافل العمق بظل التغطية؟',
        voiceEN: 'Opponent pressing 2-3-1 and blocking center with a cover shadow?',
        deliveryCueAR: '[واثق وسريع]',
        deliveryCueEN: '[Confident & fast]',
        sfx: ['whoosh', 'freeze_hit'],
      },
      {
        sceneId: 'scene-2',
        startSec: 9.2,
        endSec: 21.8,
        actualAudioDuration: 12.6,
        narrationText: 'رجّع اللقطة! ارفع كرة طويلة مقوّسة فوق الضغط للمساحة الفارغة بالطرف.',
        overlayText: 'كرة طويلة مقوّسة ⚡',
        cameraView: { angle: 'flank_iso', zoom: 1.12, focusTarget: [68, 35], pitchTilt: 0.6 },
        animationData: {
          players: [
            { id: 'CM', team: 'gold', role: 'CM', from: [50, 62], to: [52, 54] },
            { id: 'RW', team: 'gold', role: 'RW', from: [80, 46], to: [86, 20] },
            { id: 'O9', team: 'opponent', role: 'ST', from: [50, 44], to: [50, 50] },
          ],
          ball: {
            from: [50, 62],
            to: [86, 20],
            arc: 'lob',
            passType: 'lofted_long',
            isLofted: true,
            arcHeight: 22,
            curveOffset: 7,
          },
          passType: 'lofted_long',
          vfx: [
            { type: 'space_zone', target: [86, 20], radius: 14, label: 'مساحة فارغة' },
            { type: 'curved_arrow', from: [80, 46], target: [86, 20], curveOffset: 8, label: 'انطلاقة' },
          ],
          isRewindTransition: true,
        },
        cameraAngle: 'flank_iso',
        zoomTarget: [68, 35],
        players: [
          { id: 'CM', team: 'gold', role: 'CM', from: [50, 62], to: [52, 54] },
          { id: 'RW', team: 'gold', role: 'RW', from: [80, 46], to: [86, 20] },
          { id: 'O9', team: 'opponent', role: 'ST', from: [50, 44], to: [50, 50] },
        ],
        ball: {
          from: [50, 62],
          to: [86, 20],
          arc: 'lob',
          passType: 'lofted_long',
          isLofted: true,
          arcHeight: 22,
          curveOffset: 7,
        },
        vfx: [{ type: 'space_zone', target: [86, 20], radius: 14, label: 'مساحة فارغة' }],
        captionAR: 'كرة طويلة مقوّسة ⚡',
        captionEN: 'Lofted Switch ⚡',
        voiceAR: 'رجّع اللقطة! ارفع كرة طويلة مقوّسة فوق الضغط للمساحة الفارغة بالطرف.',
        voiceEN: 'Rewind! Loft a curved long ball over the press into open flank space.',
        deliveryCueAR: '[حماسي]',
        deliveryCueEN: '[Energetic]',
        sfx: ['rewind', 'kick'],
        isRewindTransition: true,
      },
      {
        sceneId: 'scene-3',
        startSec: 21.8,
        endSec: 36.4,
        actualAudioDuration: 14.6,
        narrationText: 'استلام نظيف وانفراد صريح! ابعتها لقروب الحجز عشان تكسروا أي ضغط.',
        overlayText: 'انفراد صريح 🔥',
        cameraView: { angle: 'goal_slowmo', zoom: 1.28, focusTarget: [55, 14], pitchTilt: 0.65 },
        animationData: {
          players: [
            { id: 'RW', team: 'gold', role: 'RW', from: [86, 20], to: [64, 15] },
            { id: 'O9', team: 'opponent', role: 'ST', from: [50, 50], to: [50, 40] },
          ],
          ball: { from: [64, 15], to: [48, 5], arc: 'shot', passType: 'shot', isLofted: false, arcHeight: 3.5 },
          passType: 'shot',
          vfx: [{ type: 'highlight_ring', target: [48, 8], label: 'هدف' }],
          isRewindTransition: false,
        },
        cameraAngle: 'goal_slowmo',
        zoomTarget: [55, 14],
        players: [
          { id: 'RW', team: 'gold', role: 'RW', from: [86, 20], to: [64, 15] },
          { id: 'O9', team: 'opponent', role: 'ST', from: [50, 50], to: [50, 40] },
        ],
        ball: { from: [64, 15], to: [48, 5], arc: 'shot', passType: 'shot', isLofted: false, arcHeight: 3.5 },
        vfx: [{ type: 'highlight_ring', target: [48, 8], label: 'هدف' }],
        captionAR: 'انفراد صريح 🔥',
        captionEN: 'Clean 1v1 Finish 🔥',
        voiceAR: 'استلام نظيف وانفراد صريح! ابعتها لقروب الحجز عشان تكسروا أي ضغط.',
        voiceEN: 'Clean touch and clinical finish! Send this to your squad chat.',
        deliveryCueAR: '[مبتسم وسريع]',
        deliveryCueEN: '[Playful & crisp]',
        sfx: ['kick', 'net_goal'],
      },
    ],
  };

  return {
    id: 'hq-real-test-001',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: 'approved',
    titleAr: 'كسر ضغط 2-3-1 بالكرة الطويلة المقوّسة',
    titleEn: 'Break 2-3-1 Press With Lofted Switch',
    pitchType: '7v7',
    format: 'tactical_breakdown',
    psychologyAngleAr: 'كل فريق حجز ينحبس ضد الضغط العالي',
    psychologyAngleEn: 'Every 7v7 squad gets trapped by a high press',
    tacticalSummaryAr: 'تجاوز ظل التغطية بكرة طويلة مقوّسة نحو المساحة الفارغة',
    tacticalSummaryEn: 'Bypass the cover shadow with a lofted diagonal switch into space',
    hookCandidatesAr: ['هوك 1'],
    hookCandidatesEn: ['Hook 1'],
    selectedHookAr: 'خصمك ضاغط 2-3-1 وقافل العمق بظل التغطية؟',
    selectedHookEn: 'Opponent pressing 2-3-1 and blocking center with a cover shadow?',
    loopBridgeAr: 'عشان تكسروا أي ضغط',
    loopBridgeEn: 'to break any high press',
    qaScore: {
      skipKiller: 19,
      humanityAntiAi: 19,
      visualPacing: 14,
      tacticalAccuracy: 15,
      seamlessLoop: 14,
      shareCommentHook: 14,
      total: 95,
    },
    qaRounds: 1,
    revisions: [],
    warRoomLog: [],
    blueprint,
    sfxTimeline: [],
    publishPack: {
      coverA_AR: 'اكسر ضغط 2-3-1 بلمسة!',
      coverB_AR: 'الكرة الطويلة القاتلة',
      coverA_EN: 'Break 2-3-1 Press Instantly',
      coverB_EN: 'The Lofted Switch Hack',
      captionAR: 'سطر 1\nسطر 2',
      captionEN: 'Line 1\nLine 2',
      pinnedCommentAR: 'تفضل التمريرة الأرضية ولا المقوّسة؟',
      pinnedCommentEN: 'Ground pass or lofted switch?',
      hashtagsAR: ['#ميدان'],
      hashtagsEN: ['#MAYDAN'],
    },
    geometryChecksPassed: true,
    geometryNotes: [],
    instagramMetrics: {
      skipRatePct: 24.5,
      avgRetentionPct: 98.2,
      shares: 512,
      comments: 210,
      views: 55000,
      loggedAt: Date.now(),
    },
  };
}

test('1. Zero Mock Storage: HQ starts completely empty with zero seed videos and strips any legacy seed IDs', () => {
  const empty = buildEmptyHqState();
  assert.equal(empty.version, 2);
  assert.equal(empty.projects.length, 0);
  assert.equal(empty.memory.length, 0);
  assert.equal(empty.warRoomFeed.length, 0);
  assert.equal(empty.selectedProjectId, null);

  // Legacy seed IDs are purged on deserialize
  const poisoned = JSON.stringify({
    version: 2,
    projects: [{ ...makeTestProject(), id: 'hq-reel-seed-001' }, makeTestProject()],
    memory: [{ id: 'mem-seed-1', titleAr: 'fake', titleEn: 'fake', hookAr: '', hookEn: '', pitchType: '7v7', format: 'pitch_roast', outcome: 'produced', qaScore: 90, createdAt: 1 }],
    warRoomFeed: [{ id: 'seed-msg-1', agentId: 'tariq', stage: 'planning_tactics', tone: 'normal', textAr: 'x', textEn: 'x', timestamp: 1 }],
    selectedProjectId: 'hq-reel-seed-001',
  });
  const cleaned = deserializeHqState(poisoned);
  assert.equal(cleaned.projects.length, 1);
  assert.equal(cleaned.projects[0]!.id, 'hq-real-test-001');
  assert.equal(cleaned.memory.length, 0);
  assert.equal(cleaned.warRoomFeed.length, 0);
});

test('2. Exact 9-specialist sequential roster & JSON guard strips extra prose and trailing commas', () => {
  assert.equal(HQ_AGENTS.length, 9);
  assert.equal(VIRAL_FORMATS.length, 4);
  assert.deepEqual(
    HQ_AGENTS.filter((a) => a.stageNumber === 1).map((a) => a.id),
    ['tariq', 'samer']
  );
  assert.deepEqual(
    HQ_AGENTS.filter((a) => a.stageNumber === 2).map((a) => a.id),
    ['karim', 'zain', 'laith']
  );
  assert.deepEqual(
    HQ_AGENTS.filter((a) => a.stageNumber === 3).map((a) => a.id),
    ['omar', 'rami']
  );
  assert.deepEqual(
    HQ_AGENTS.filter((a) => a.stageNumber === 4).map((a) => a.id),
    ['fadi']
  );
  assert.deepEqual(
    HQ_AGENTS.filter((a) => a.stageNumber === 5).map((a) => a.id),
    ['bassel']
  );

  // Robust JSON sanitizer rescues valid JSON wrapped in prose + markdown fences + trailing commas
  const messy = `Here is your JSON output:\n\`\`\`json\n{"score": 92, "issues": ["a", "b",],}\n\`\`\`\nHope this helps!`;
  const parsed = sanitizeAndParseGeminiJson<{ score: number; issues: string[] }>(messy);
  assert.equal(parsed.score, 92);
  assert.deepEqual(parsed.issues, ['a', 'b']);
});

test('3. Anti-AI-Slop Blacklist & Fadi QA Gate (88/100 threshold + structured issues list)', () => {
  const arHits = scanBlacklistViolations('في عالم كرة القدم عزيزي المشاهد في الختام', 'ar');
  assert.ok(arHits.length >= 3);

  const caughtSlop = enforceFadiQaGate({
    rawRubric: { skipKiller: 19, humanityAntiAi: 19, visualPacing: 14, tacticalAccuracy: 15, seamlessLoop: 14, shareCommentHook: 14 },
    fullVoiceAr: 'في عالم كرة القدم لازم تمرر بسرعة!',
    fullVoiceEn: 'Pass fast!',
    issuesAr: [],
    issuesEn: [],
    verdictAr: 'ممتاز',
    verdictEn: 'Great',
    fixInstructionsAr: '',
    fixInstructionsEn: '',
  });
  assert.equal(caughtSlop.passed, false);
  assert.ok(caughtSlop.issuesAr.length > 0);
  assert.equal(caughtSlop.targetAgent, 'laith');

  const cleanPass = enforceFadiQaGate({
    rawRubric: { skipKiller: 18, humanityAntiAi: 18, visualPacing: 14, tacticalAccuracy: 14, seamlessLoop: 13, shareCommentHook: 14 },
    fullVoiceAr: 'ارفع كرة طويلة مقوّسة فوق الضغط مباشرة للمساحة الفارغة!',
    fullVoiceEn: 'Loft a curved switch straight over the press into open space!',
    issuesAr: [],
    issuesEn: [],
    verdictAr: 'معتمد!',
    verdictEn: 'Approved!',
    fixInstructionsAr: '',
    fixInstructionsEn: '',
  });
  assert.equal(cleanPass.passed, true);
  assert.equal(cleanPass.rubric.total, 91);
});

test('4. Dynamic Audio-Driven Duration (No 15s Lock!) & Unified Scenes Geometry Sanitizer', () => {
  const proj = makeTestProject();
  const geo = sanitizeBlueprintGeometry(proj.blueprint, 'ar');
  assert.equal(geo.passed, true);
  // Total duration is 36.4s — proves 15s and 30s locks are completely removed!
  assert.ok(geo.blueprint.durationSec > 35, `Expected dynamic duration >35s, got ${geo.blueprint.durationSec}s`);
  assert.equal(geo.blueprint.scenes[1]!.animationData.ball.isLofted, true);
  assert.equal(geo.blueprint.scenes[1]!.animationData.ball.arcHeight, 22);
  assert.equal(geo.blueprint.scenes[1]!.animationData.isRewindTransition, true);

  // Applying real measured audio durations updates startSec/endSec/actualAudioDuration/durationSec 1:1
  const audioLocked = applyMeasuredSceneAudioDurations(geo.blueprint, {
    'scene-1': 8.5,
    'scene-2': 15.25,
    'scene-3': 18.75,
  });
  assert.equal(audioLocked.durationSec, 42.5);
  assert.equal(audioLocked.scenes[0]!.startSec, 0);
  assert.equal(audioLocked.scenes[0]!.endSec, 8.5);
  assert.equal(audioLocked.scenes[0]!.actualAudioDuration, 8.5);
  assert.equal(audioLocked.scenes[1]!.startSec, 8.5);
  assert.equal(audioLocked.scenes[1]!.endSec, 23.75);
  assert.equal(audioLocked.scenes[2]!.startSec, 23.75);
  assert.equal(audioLocked.scenes[2]!.endSec, 42.5);
});

test('5. Realistic 3D Lofted Long Ball Physics (Parabolic Arc + Grounded Shadow) & Rewind Effect', () => {
  const loftedBall = {
    from: [20, 75] as [number, number],
    to: [84, 22] as [number, number],
    arc: 'lob' as const,
    passType: 'lofted_long' as const,
    isLofted: true,
    arcHeight: 24,
    curveOffset: 8,
  };

  const atStart = computeBallTrajectoryState(loftedBall, 0);
  const atPeak = computeBallTrajectoryState(loftedBall, 0.5);
  const atEnd = computeBallTrajectoryState(loftedBall, 1);

  assert.equal(atStart.elevationZ, 0);
  assert.equal(atEnd.elevationZ, 0);
  assert.ok(Math.abs(atPeak.elevationZ - 24) < 0.01, `Expected peak parabolic elevation 24, got ${atPeak.elevationZ}`);
  assert.ok(atPeak.shadowAlpha < atStart.shadowAlpha, 'Shadow should soften as ball rises');
  assert.ok(atPeak.ballRadiusFactor > atStart.ballRadiusFactor, 'Ball grows slightly closer to camera at peak');

  // Verify 3D projection elevates ball ABOVE its grounded shadow on screen Y axis
  const cam = { angle: 'flank_iso', zoom: 1.1, focusTarget: [50, 50] as [number, number], pitchTilt: 0.62 };
  const shadowScreen = projectPitchPoint3D(atPeak.groundX, atPeak.groundY, 0, 540, 960, cam);
  const ballScreen = projectPitchPoint3D(atPeak.groundX, atPeak.groundY, atPeak.elevationZ, 540, 960, cam);
  assert.ok(ballScreen.y < shadowScreen.y - 20, 'Lofted ball must project significantly above its ground shadow');

  // Verify Fast Rewind Effect triggers during early portion of mistake->fix scene
  const proj = makeTestProject();
  const s1 = proj.blueprint.scenes[0]!;
  const s2 = proj.blueprint.scenes[1]!;
  const earlyRewind = evaluateSceneAtProgress(s2, s1, 0.1);
  const forwardPlay = evaluateSceneAtProgress(s2, s1, 0.6);
  assert.equal(earlyRewind.isRewinding, true);
  assert.equal(forwardPlay.isRewinding, false);
  assert.ok(forwardPlay.ball.elevationZ > 5, 'Lofted ball should be airborne mid-pass');
});

test('6. Mandatory CEO Brief Override propagates strictly through all 5 sequential stages', () => {
  const proj = makeTestProject();
  const growth = computeGrowthBrainSummary([proj]);
  const brief = 'خطة 7v7: المشهد 1 خطأ الضغط، المشهد 2 ترجيع + كرة طويلة مقوّسة للطرف اليمين، المشهد 3 هدف';

  const s1 = buildStage1PlanPrompt({
    pitchChoice: '7v7',
    formatChoice: 'tactical_breakdown',
    memory: [],
    growthBrain: growth,
    ceoBrief: brief,
  });
  assert.ok(s1.userPrompt.includes('MANDATORY CEO BRIEF OVERRIDE'));
  assert.ok(s1.userPrompt.includes(brief));

  const mockPlan: Stage1PlanOutput = {
    titleAr: proj.titleAr,
    titleEn: proj.titleEn,
    pitchType: '7v7',
    format: 'tactical_breakdown',
    tacticalPlanAr: proj.tacticalSummaryAr,
    tacticalPlanEn: proj.tacticalSummaryEn,
    keySequenceBeatsAr: ['المشهد 1', 'المشهد 2', 'المشهد 3'],
    keySequenceBeatsEn: ['Scene 1', 'Scene 2', 'Scene 3'],
    psychologyAngleAr: proj.psychologyAngleAr,
    psychologyAngleEn: proj.psychologyAngleEn,
    hookCandidatesAr: ['هوك'],
    hookCandidatesEn: ['Hook'],
    tariqMessageAr: 'تم',
    tariqMessageEn: 'Done',
    samerMessageAr: 'تم',
    samerMessageEn: 'Done',
  };

  const mockScript: Stage2ScriptOutput = {
    estimatedTotalSec: 36,
    freezeAtSec: 1.2,
    selectedHookAr: 'هوك',
    selectedHookEn: 'Hook',
    loopBridgeAr: 'وعشان هيك',
    loopBridgeEn: 'and that is why',
    tacticalSummaryAr: 'ملخص',
    tacticalSummaryEn: 'Summary',
    scenes: [
      {
        sceneId: 'scene-1',
        estimatedDurationSec: 9,
        tacticalBeatAr: 'ضغط',
        tacticalBeatEn: 'Press',
        overlayTextAr: 'الضغط',
        overlayTextEn: 'Press',
        narrationTextAr: 'خصمك ضاغط؟',
        narrationTextEn: 'High press?',
        deliveryCueAR: '[واثق]',
        deliveryCueEN: '[Confident]',
      },
    ],
    karimMessageAr: 'تم',
    karimMessageEn: 'Done',
    zainMessageAr: 'تم',
    zainMessageEn: 'Done',
    laithMessageAr: 'تم',
    laithMessageEn: 'Done',
    laithFixSummaryAr: 'تم',
    laithFixSummaryEn: 'Done',
  };

  const s2 = buildStage2ScriptPrompt({ plan: mockPlan, roundNumber: 1, ceoBrief: brief });
  const s3 = buildStage3BlueprintPrompt({ plan: mockPlan, script: mockScript, runId: 'ceo-run', ceoBrief: brief });
  const s4 = buildStage4FadiQaPrompt({ plan: mockPlan, script: mockScript, blueprint: proj.blueprint, roundNumber: 1, ceoBrief: brief });
  const s5 = buildStage5PublishPrompt({ plan: mockPlan, blueprint: proj.blueprint, ceoBrief: brief });

  for (const [idx, stagePrompt] of [s2, s3, s4, s5].entries()) {
    assert.ok(
      stagePrompt.userPrompt.includes('MANDATORY CEO BRIEF OVERRIDE') && stagePrompt.userPrompt.includes(brief),
      `Stage ${idx + 2} missing MANDATORY CEO BRIEF OVERRIDE`
    );
  }
});

test('7. Shared Gemini JSON client auto-retries twice and surfaces full HTTP status + message', async () => {
  let calls = 0;
  let retryEvents = 0;
  const mockSuccessOnThird = (async () => {
    calls += 1;
    if (calls < 3) {
      return new Response(JSON.stringify({ ok: false, status: 503, error: 'Upstream busy' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true, jsonText: 'Sure! ```json\n{"ready":true,}\n```' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  const result = await callSharedGeminiJson<{ ready: boolean }>({
    stage: 'planning_tactics',
    prompt: 'test',
    maxRetries: 2,
    retryDelayMs: 5,
    onRetry: () => {
      retryEvents += 1;
    },
    fetchImpl: mockSuccessOnThird,
  });
  assert.equal(result.ready, true);
  assert.equal(calls, 3);
  assert.equal(retryEvents, 2);
});

test('8. Isometric Office simulation, Factory 3D bridge, duplicate guard & human silence trimmer', () => {
  const cam = computeResponsiveCamera(1200, 620, 1, 0, 0);
  const screen = isoToScreen(7.5, 4.25, 0, cam);
  const back = screenToIso(screen.x, screen.y, cam);
  assert.ok(Math.abs(back.x - 7.5) < 1e-6);
  assert.ok(Math.abs(back.y - 4.25) < 1e-6);

  const fadiPath = computeOfficePath('fadi', AGENT_DESK_SPECS.fadi.seatPos, FADI_CONFRONT_POS);
  assert.equal(fadiPath[0]!.x, FADI_DOOR_WAYPOINT.x);

  const sim = createInitialOfficeSimulation([]);
  const statuses: Record<AgentId, AgentStatus> = {
    tariq: 'debating',
    karim: 'idle',
    samer: 'debating',
    zain: 'working',
    laith: 'working',
    fadi: 'rejected',
    omar: 'idle',
    rami: 'idle',
    bassel: 'approved',
  };
  for (let i = 0; i < 80; i++) {
    stepOfficeSimulation(sim, statuses, [], 0.05, 'ar');
  }
  assert.equal(sim.fadiRoomGlow, 'reject');
  assert.ok(Math.hypot(sim.agents.bassel.targetPos.x - CEO_APPROVAL_WALL_POS.x, sim.agents.bassel.targetPos.y - CEO_APPROVAL_WALL_POS.y) < 0.01);
  const omarPt = isoToScreen(sim.agents.omar.pos.x, sim.agents.omar.pos.y, 0.55, cam);
  const hit = hitTestOffice(sim, omarPt.x, omarPt.y, cam);
  assert.ok(hit && hit.agentId === 'omar');

  const proj = makeTestProject();
  const converted = convertHqProjectToFactoryIdea(proj, [], DEFAULT_FACTORY_SETTINGS);
  assert.equal(converted.pitchFormat, '7v7');
  assert.equal(converted.production?.scenes.length, 3);

  const stateRoundTrip = deserializeHqState(serializeHqState({
    version: 2,
    projects: [proj],
    memory: [],
    warRoomFeed: [],
    selectedProjectId: proj.id,
  }));
  assert.equal(stateRoundTrip.projects.length, 1);

  assert.equal(routeCeoOrderToAgent('كرة طويلة مقوّسة بالـ 3D').targetAgent, 'omar');
  assert.equal(analyzeSentenceRhythm('جملة قصيرة سريعة.').longSentences.length, 0);
  assert.equal(detectMemoryDuplicate('كسر ضغط', 'كسر ضغط', []).isDuplicate, false);

  const sr = 16000;
  const buf = new Float32Array(sr * 3);
  for (let i = sr * 0.5; i < sr * 1.0; i++) buf[i] = 0.25 * Math.sin(i * 0.1);
  for (let i = sr * 1.8; i < sr * 2.3; i++) buf[i] = 0.25 * Math.sin(i * 0.1);
  const trimmed = trimHumanRecordingFloat32(buf, sr);
  assert.ok(trimmed.removedSec > 1.3);
});
