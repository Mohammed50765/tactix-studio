import test from 'node:test';
import assert from 'node:assert/strict';
import { checkIdeaDuplication } from './antiRepetition';
import {
  createAIProviderAdapter,
} from './aiProvider';
import { ensureBilingualProduction } from './bilingualEngine';
import {
  exportIdeasToCsv,
  exportIdeasToMarkdown,
  MemoryFactoryStore,
} from './db';
import {
  createCustomIdeaRecord,
  generateIdeaBatch,
  generateProductionPackage18,
  getEngineTheoreticalCapacity,
  runTacticalRoulette,
} from './ideaEngine';
import {
  analyzeAccountPerformance,
  computeReelPerformanceIndex,
} from './performanceEngine';
import {
  runTacticalAccuracyGate,
  scoreHookCandidate,
  verifyPromisePayoff,
} from './scoringAndGates';
import {
  computeWordProportionalSceneBeats,
  evaluateFactoryReelFrame,
  getTacticalMoveCount,
  parseArabicScriptToStoryboard,
} from './tacticalMoves';
import {
  DEFAULT_FACTORY_SETTINGS,
  PerformanceLog,
} from './types';

test('1. Batch generation (resumable pause/resume), 2000+ theoretical capacity, and persistent store reload', async () => {
  assert.ok(
    getEngineTheoreticalCapacity() >= 2000,
    `Engine capacity must exceed 2,000 ideas (got ${getEngineTheoreticalCapacity()})`
  );

  const store = new MemoryFactoryStore();
  const settings = await store.getSettings();

  // Simulate generating a batch of 10 that pauses after 4 ideas
  let generatedSoFar = 0;
  const firstRun = await generateIdeaBatch({
    batchSize: 10,
    startCursor: 0,
    existingIdeas: [],
    settings,
    shouldStop: () => generatedSoFar >= 4,
    onIdeaGenerated: async (idea, cursor) => {
      generatedSoFar++;
      await store.putIdea(idea);
      await store.saveBatchCheckpoint({
        id: 'active-batch',
        targetTotal: 10,
        generatedCount: generatedSoFar,
        batchSize: 10,
        cursorIndex: cursor,
        paused: generatedSoFar >= 4,
        lastUpdatedAt: Date.now(),
      });
    },
  });

  assert.equal(firstRun.stoppedEarly, true);
  assert.equal(firstRun.created.length, 4);

  // Resume strictly from persisted checkpoint cursor
  const checkpoint = await store.getBatchCheckpoint();
  assert.ok(checkpoint && checkpoint.cursorIndex >= 4);
  const loadedAfterPause = await store.getAllIdeas();
  assert.equal(loadedAfterPause.length, 4);

  const resumed = await generateIdeaBatch({
    batchSize: 10,
    startCursor: checkpoint.cursorIndex,
    existingIdeas: loadedAfterPause,
    settings,
    onIdeaGenerated: async (idea) => {
      await store.putIdea(idea);
    },
  });

  assert.equal(resumed.created.length, 10);
  const allSaved = await store.getAllIdeas();
  assert.equal(allSaved.length, 14);

  // Every saved idea has 6 demand fields, 8 score criteria with text reasons, and explicit calibratable label
  for (const idea of allSaved) {
    assert.equal(idea.scoring.label, 'مؤشر جودة داخلي قابل للمعايرة');
    assert.equal(idea.scoring.criteria.length, 8);
    assert.ok(idea.scoring.criteria.every((c) => c.reason.length > 10));
    assert.ok(idea.demand.footballProblem.length > 5);
    assert.ok(idea.demand.audienceReason.length > 5);
    assert.ok(idea.demand.practicalBenefit.length > 5);
    assert.ok(idea.demand.evidenceTier.length > 5);
  }
});

test('2. Anti-Repetition Engine detects two similar ideas written with different Arabic phrasing', () => {
  const baseIdea = createCustomIdeaRecord({
    title: 'الهروب من ظل التغطية للاعب الوسط في السباعي',
    pitchFormat: '7v7',
    pillar: 'off_ball',
    cognitiveFormat: 'صدمة خطأ وحل',
    problemSummary: 'لاعب الارتكاز يقف خلف مهاجم الخصم داخل ظل التغطية ولا يفتح زاوية تمرير للمدافع',
    tacticalSolution: 'التحرك خطوتين جانبياً خارج ظل التغطية مع فتح الجسد 45 درجة لاستلام الكرة والتقدم',
    hookPreview: 'ليش المدافع ما يقدر يمررلك في وسط الملعب؟',
    existingIdeas: [],
  });

  // Rephrased Arabic wording describing the same core problem and solution
  const rephrasedCandidate = {
    topic: 'كيف يخرج لاعب المحور من ظل الرقابة والتغطية في ملعب 7v7',
    problem: 'الارتكاز مختبئ خلف جسم المهاجم في ظل التغطية فيغلق زاوية التمرير على الدفاع',
    angle: 'صدمة خطأ وحل · التحركات بدون كرة',
    hookStructure: 'غلطة لاعب الوسط عندما يطلب الكرة خلف المهاجم',
    finalPayoff: 'اخرج خطوتين جانبياً من ظل التغطية وافتح جسدك 45 درجة للاستلام للأمام',
  };

  const result = checkIdeaDuplication(rephrasedCandidate, [baseIdea]);
  assert.ok(
    result.status === 'مشابهة' || result.status === 'مكررة',
    `Expected rephrased Arabic idea to be flagged مشابهة or مكررة, got ${result.status} (${result.similarityScore})`
  );
  assert.equal(result.matchedIdeaId, baseIdea.id);
  assert.ok(result.suggestedNewAngle && result.suggestedNewAngle.length > 10);
});

test('3. Mandatory Tactical Accuracy Gate halts flawed ideas AND Promise-Payoff rejects clickbait/mismatched hooks', () => {
  // 3a. Tactical Fallacy: Offside trap in 5v5 + "100% guaranteed win"
  const flawedGate = runTacticalAccuracyGate({
    title: 'خطة مضمونة 100% للفوز بمصيدة التسلل في الخماسي',
    problemSummary: 'تريد منع المهاجمين في الخماسي عبر مصيدة التسلل في 5v5',
    tacticalSolution: 'اترك وسط الملعب فارغاً بلا تغطية واصعد بخط واحد لكشف التسلل في الخماسي',
    pitchFormat: '5v5',
  });
  assert.equal(flawedGate.passed, false);
  assert.ok(flawedGate.issues.length >= 2);

  const haltedIdea = createCustomIdeaRecord({
    title: 'تكتيك خطة 4-4-2 السحري في الخماسي فوز مضمون 100%',
    pitchFormat: '5v5',
    pillar: 'formations',
    cognitiveFormat: 'فخ تكتيكي',
    problemSummary: 'فريقك يخسر في الخماسي',
    tacticalSolution: 'العب بخطة 4-4-2 واترك وسط الملعب فارغاً بلا تغطية لتربح دائماً',
    hookPreview: 'خطة سحرية تفوز بها في كل مباراة خماسي!',
    existingIdeas: [],
  });
  assert.equal(haltedIdea.scoring.tacticalGate.passed, false);
  assert.equal(haltedIdea.status, 'يحتاج مراجعة تكتيكية');

  // 3b. Promise-Payoff Check: Strong hook promising a corner kick trick vs script about goalkeeper build-up
  const mismatchCheck = verifyPromisePayoff(
    'سر الركنية التي تسجل منها كل مباراة بلمسة واحدة!',
    'عندما يضغط الخصم عالياً، يفتح قلبا الدفاع للأطراف ويتقدم الحارس خطوتين كمحور إضافي للخروج بالكرة بهدوء.'
  );
  assert.equal(mismatchCheck.passed, false);
  assert.ok(mismatchCheck.reason.includes('رُفض الهوك'));

  // 3c. Anti-cliché check on banned robotic opener
  const clicheHook = scoreHookCandidate({
    id: 'bad-cliche',
    pattern: 'كشف غير متوقع',
    text: 'اليوم سنتحدث عن تمريرة الرجل الثالث في السباعي',
    fullScript: 'تمريرة الرجل الثالث تكسر الخطوط بلمستين عندما يتحرك اللاعب الثالث قبل وصول الكرة.',
  });
  assert.equal(clicheHook.hasCliche, true);
  assert.ok(clicheHook.totalScore <= 45);
});

test('4. Full 18-point Production Package, 7-Hook Lab, 32 Modular Tactical Moves, Text-to-Reel Parser & 3D Frame Evaluator', () => {
  assert.ok(getTacticalMoveCount() >= 30, `Must provide >= 30 modular moves (got ${getTacticalMoveCount()})`);

  const rouletteIdea = runTacticalRoulette({
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
    seedRandom: 19,
  });

  assert.ok(rouletteIdea.production !== null);
  const pkg = rouletteIdea.production!;
  assert.ok(pkg.hookLab.candidates.length >= 7, 'Hook Lab must generate at least 7 distinct hooks');
  assert.ok(pkg.scenes.length >= 5, 'Production package must have structured scenes');
  assert.ok(pkg.totalDurationSec >= 24 && pkg.totalDurationSec <= 42);
  assert.ok(pkg.finalRevealAndSaveRule.ruleLine1.length > 5);
  assert.ok(pkg.finalRevealAndSaveRule.ruleLine2.length > 5);
  assert.ok(pkg.captionAndHashtags.hashtags.length >= 4);
  assert.ok(pkg.debateQuestion5050.includes('؟'));

  // Evaluate 3D frame across all pitch formats including Dark Emerald default & geometric non-human tokens
  for (const pf of ['5v5', '6v6', '7v7', '11v11'] as const) {
    const frame = evaluateFactoryReelFrame({
      timeSec: 12.5,
      production: pkg,
      pitchFormat: pf,
      pitchTheme: 'tactical-turf',
      tokenGeometry: 'cylinder',
    });
    const expectedTotal = pf === '5v5' ? 10 : pf === '6v6' ? 12 : pf === '7v7' ? 14 : 22;
    assert.equal(frame.tokens.length, expectedTotal, `Expected ${expectedTotal} geometric tokens for ${pf}`);
    assert.equal(frame.pitchTheme, 'tactical-turf');
    assert.equal(frame.realisticSoccerBall, true);
    assert.equal(frame.reelsSafeBottom, true);
  }

  // Text-to-Reel Arabic Parser + Word-Proportional Auto-Sync
  const parsed = parseArabicScriptToStoryboard(
    'أغلب الفرق تخسر الكرة بالضغط العالي. الحل فتح قلبي الدفاع مع صعود الحارس. ثم لعب تمريرة الرجل الثالث لكسر الوسط. احفظ القاعدة وشاركها مع فريقك!',
    '7v7'
  );
  assert.equal(parsed.scenes.length, 4);
  const syncedBeats = computeWordProportionalSceneBeats(
    parsed.scenes.map((s) => s.voiceLine),
    28.5
  );
  assert.equal(syncedBeats.length, 4);
  assert.equal(syncedBeats[syncedBeats.length - 1], 28.5);
});

test('5. Lossless JSON / CSV / Markdown export and JSON re-import without data loss', async () => {
  const storeA = new MemoryFactoryStore();
  const settings = await storeA.getSettings();
  const idea = runTacticalRoulette({ existingIdeas: [], settings, seedRandom: 7 });
  await storeA.putIdea(idea);

  const bundle = await storeA.exportFullBundle();
  const csv = exportIdeasToCsv(bundle.ideas);
  const md = exportIdeasToMarkdown(bundle.ideas, bundle.performance);

  assert.ok(csv.includes(idea.title));
  assert.ok(md.includes(idea.title));
  assert.ok(md.includes(idea.production!.finalRevealAndSaveRule.ruleLine1));

  // Restore into a completely fresh database store
  const storeB = new MemoryFactoryStore();
  const res = await storeB.importFullBundle(JSON.parse(JSON.stringify(bundle)), 'replace');
  assert.equal(res.importedIdeas, 1);
  const restoredIdeas = await storeB.getAllIdeas();
  assert.equal(restoredIdeas[0]?.id, idea.id);
  assert.equal(restoredIdeas[0]?.production?.debateQuestion5050, idea.production?.debateQuestion5050);
});

test('6. Performance Memory compares strictly against account average and recalibrates Scoring Engine weights', () => {
  const logs: PerformanceLog[] = [
    {
      id: 'perf-1',
      ideaId: null,
      title: 'تحوّل 3-2-1 إلى 2-3-1',
      pitchFormat: '7v7',
      pillar: 'formations',
      hookPattern: 'خطأ شائع ومكلف',
      cognitiveFormat: 'صدمة خطأ وحل',
      durationSec: 32,
      views: 42000,
      reach: 38000,
      avgWatchTimeSec: 23,
      skipRatePct: 28,
      retentionCurveNote: 'احتفاظ ممتاز حتى الثانية 25',
      shares: 1900,
      saves: 2400,
      comments: 310,
      likes: 4100,
      newFollows: 620,
      publishedAt: '2026-12-01',
      createdAt: 1,
    },
    {
      id: 'perf-2',
      ideaId: null,
      title: 'تحرك النقطة العمياء',
      pitchFormat: '7v7',
      pillar: 'off_ball',
      hookPattern: 'كشف غير متوقع',
      cognitiveFormat: 'كشف سر بصري',
      durationSec: 30,
      views: 14000,
      reach: 12000,
      avgWatchTimeSec: 15,
      skipRatePct: 52,
      retentionCurveNote: 'هبوط مبكر عند الثانية 5',
      shares: 210,
      saves: 340,
      comments: 45,
      likes: 980,
      newFollows: 90,
      publishedAt: '2026-12-04',
      createdAt: 2,
    },
    {
      id: 'perf-3',
      ideaId: null,
      title: 'ركض التمويه في الصندوق',
      pitchFormat: '7v7',
      pillar: 'off_ball',
      hookPattern: 'سؤال وموقف يثير الفضول',
      cognitiveFormat: 'محتوى تحليلي',
      durationSec: 48,
      views: 11000,
      reach: 10000,
      avgWatchTimeSec: 18,
      skipRatePct: 58,
      retentionCurveNote: 'الفيديو طويل نسبياً',
      shares: 120,
      saves: 210,
      comments: 28,
      likes: 700,
      newFollows: 60,
      publishedAt: '2026-12-07',
      createdAt: 3,
    },
  ];

  const bench = analyzeAccountPerformance(logs);
  assert.equal(bench.totalLogs, 3);
  assert.equal(bench.bestPillars[0]?.pillar, 'formations');
  assert.ok(bench.saturatedTopics.some((t) => t.pillar === 'off_ball'));

  // Recalibrated weights MUST sum strictly to 100
  const weightSum = Object.values(bench.recommendedWeights).reduce((a, b) => a + b, 0);
  assert.equal(weightSum, 100);

  // Reel #1 strictly outperforms account average (> 1.00) while Reel #3 is below (< 1.00)
  const idx1 = computeReelPerformanceIndex(logs[0]!, bench);
  const idx3 = computeReelPerformanceIndex(logs[2]!, bench);
  assert.ok(idx1 > 1.2 && idx3 < 0.85, `Expected idx1=${idx1} > 1.2 and idx3=${idx3} < 0.85`);
});

test('7. Dual-Mode AIProviderAdapter is honest offline by default and never fakes AI connection without key', async () => {
  const offlineAdapter = createAIProviderAdapter('offline', {});
  const offStatus = await offlineAdapter.testConnection();
  assert.equal(offStatus.state, 'offline-ready');
  assert.equal(offStatus.ttsReady, false);

  const emptyOpenAi = createAIProviderAdapter('openai', { openai: '' });
  const errStatus = await emptyOpenAi.testConnection();
  assert.equal(errStatus.state, 'error');
  assert.equal(errStatus.ttsReady, false);

  // Production generation works 100% offline with zero API calls
  const idea = runTacticalRoulette({ existingIdeas: [], settings: DEFAULT_FACTORY_SETTINGS, seedRandom: 3 });
  const pkg = generateProductionPackage18(idea, DEFAULT_FACTORY_SETTINGS);
  assert.ok(pkg.fullVoiceoverScript.length > 50);
});

test('8. Dual-Channel Bilingual Mode (AR/EN): authentic EN copy, zero 3D trajectory drift, legacy hydration, and offline EN adapter', async () => {
  const idea = runTacticalRoulette({
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
    seedRandom: 11,
  });

  // 8a. Parallel AR & EN summaries and 18-point production pack
  assert.ok(idea.en && idea.en.title.length > 5, 'Idea must contain English summary');
  assert.ok(idea.production?.en, 'Production pack must contain English translation pack');
  const pkg = idea.production!;
  const en = pkg.en!;

  const hasArabic = (s: string) => /[\u0600-\u06FF]/.test(s);
  assert.equal(hasArabic(en.title), false, `EN title must not leak Arabic: ${en.title}`);
  assert.equal(hasArabic(en.selectedHook), false, `EN selectedHook must not leak Arabic: ${en.selectedHook}`);
  assert.equal(hasArabic(en.fullVoiceoverScript), false, 'EN fullVoiceoverScript must not leak Arabic');
  assert.equal(hasArabic(en.finalRevealAndSaveRule.ruleLine1), false, 'EN ruleLine1 must not leak Arabic');
  assert.equal(hasArabic(en.finalRevealAndSaveRule.ruleLine2), false, 'EN ruleLine2 must not leak Arabic');
  assert.equal(hasArabic(en.thumbnailConcept.headline), false, 'EN thumbnail headline must not leak Arabic');
  assert.equal(hasArabic(en.captionAndHashtags.caption), false, 'EN Instagram caption must not leak Arabic');
  assert.equal(hasArabic(en.debateQuestion5050), false, 'EN debate question must not leak Arabic');
  assert.ok(en.hookCandidates.length >= 7, 'EN Hook Lab must have >= 7 candidates');
  assert.ok(en.captionAndHashtags.hashtags.length >= 4, 'EN hashtags must have >= 4 tags');
  assert.ok(
    pkg.scenes.every((s) => typeof s.voiceLineEn === 'string' && s.voiceLineEn.length > 5 && !hasArabic(s.voiceLineEn)),
    'Every scene must carry clean English voiceLineEn'
  );
  assert.ok(
    pkg.scenes.every((s) => typeof s.onScreenTextEn === 'string' && s.onScreenTextEn.length > 2 && !hasArabic(s.onScreenTextEn)),
    'Every scene must carry clean English onScreenTextEn'
  );

  // 8b. Exact 3D pitch geometry, token trajectories, and ball position are 100% identical between AR & EN
  for (const t of [1.5, 9.0, 18.0, pkg.totalDurationSec - 1.0]) {
    const arFrame = evaluateFactoryReelFrame({
      timeSec: t,
      production: pkg,
      pitchFormat: idea.pitchFormat,
      pitchTheme: 'tactical-turf',
      tokenGeometry: 'cylinder',
      language: 'ar',
    });
    const enFrame = evaluateFactoryReelFrame({
      timeSec: t,
      production: pkg,
      pitchFormat: idea.pitchFormat,
      pitchTheme: 'tactical-turf',
      tokenGeometry: 'cylinder',
      language: 'en',
    });

    assert.equal(enFrame.textDirection, 'ltr');
    assert.equal(arFrame.textDirection ?? 'rtl', 'rtl');
    assert.equal(enFrame.tokens.length, arFrame.tokens.length);
    for (let i = 0; i < arFrame.tokens.length; i++) {
      assert.equal(enFrame.tokens[i]!.id, arFrame.tokens[i]!.id);
      assert.equal(enFrame.tokens[i]!.x, arFrame.tokens[i]!.x);
      assert.equal(enFrame.tokens[i]!.y, arFrame.tokens[i]!.y);
    }
    assert.equal(enFrame.ball.x, arFrame.ball.x);
    assert.equal(enFrame.ball.y, arFrame.ball.y);
    assert.equal(enFrame.ball.z, arFrame.ball.z);
    assert.equal(hasArabic(enFrame.subtitleText), false, `EN subtitle leaked Arabic at t=${t}: ${enFrame.subtitleText}`);
    if (enFrame.topCallout) {
      assert.equal(hasArabic(enFrame.topCallout), false, `EN topCallout leaked Arabic at t=${t}: ${enFrame.topCallout}`);
    }
    if (enFrame.saveCard?.ruleLines) {
      assert.equal(hasArabic(enFrame.saveCard.ruleLines.join(' ')), false, 'EN saveCard leaked Arabic');
    }
  }

  // 8c. Legacy IndexedDB record lacking `.en` hydrates cleanly without mutating Arabic fields
  const legacyPack = {
    ...pkg,
    en: undefined,
    scenes: pkg.scenes.map((s) => ({ ...s, voiceLineEn: undefined, onScreenTextEn: undefined })),
  };
  const hydrated = ensureBilingualProduction(idea, legacyPack);
  assert.ok(hydrated.en && hydrated.en.fullVoiceoverScript.length > 30);
  assert.equal(hydrated.fullVoiceoverScript, pkg.fullVoiceoverScript);
  assert.equal(hydrated.selectedHook, pkg.selectedHook);

  // 8d. Offline AIProviderAdapter supports EN language cleanly
  const offlineAdapter = createAIProviderAdapter('offline', {});
  const enTwist = await offlineAdapter.generateSemanticIdeaTwist(idea, 'en');
  assert.equal(enTwist.source, 'offline');
  assert.equal(hasArabic(enTwist.enhancedHook), false);
});
