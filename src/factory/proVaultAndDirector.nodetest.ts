import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeScriptForAiVoiceAndPacing, sanitizeArabicScriptForAiVoice } from './hookGate';
import { createCustomIdeaRecord, generateDeterministicIdea } from './ideaEngine';
import {
  buildVaultIdeaRecord,
  isLegacyRoboticIdea,
  PRO_VAULT_30S,
  PRO_VAULT_CATEGORIES,
} from './proVault30s';
import { parseScriptToTacticalBeatsOffline } from './scriptDirectorEngine';
import { evaluateFactoryReelFrame } from './tacticalMoves';
import { DEFAULT_FACTORY_SETTINGS, VaultCategoryId } from './types';

test('PRO_VAULT_30S contains exactly 42 unique ~30s bilingual reels (7 per each of the 6 categories)', () => {
  assert.equal(PRO_VAULT_30S.length, 42);
  assert.equal(PRO_VAULT_CATEGORIES.length, 6);

  const ids = new Set<string>();
  const counts: Record<string, number> = {};

  for (const entry of PRO_VAULT_30S) {
    assert.ok(!ids.has(entry.id), `Duplicate vault id: ${entry.id}`);
    ids.add(entry.id);
    counts[entry.category] = (counts[entry.category] ?? 0) + 1;

    assert.ok(entry.titleAr.trim().length > 8);
    assert.ok(entry.titleEn.trim().length > 8);
    assert.ok(entry.seriesTagAr.trim().length > 3);
    assert.ok(entry.seriesTagEn.trim().length > 3);
    assert.equal(entry.scenes.length, 5, `Entry ${entry.id} should have 5 structured beats`);

    const lastEnd = entry.scenes[entry.scenes.length - 1]!.endSec;
    assert.ok(lastEnd >= 28 && lastEnd <= 32, `Entry ${entry.id} duration ${lastEnd}s should be ~30s`);

    // Spoken Arabic must be AI-voice-safe (no raw 5v5/6v6/7v7, %, or Latin POV inside voiceAr)
    for (const sc of entry.scenes) {
      assert.ok(sc.voiceAr.trim().length > 8);
      assert.ok(sc.voiceEn.trim().length > 8);
      assert.ok(
        !/\b\d+v\d+\b|\b\d+\s*%|\bPOV\b/i.test(sc.voiceAr),
        `AI-voice stumble token detected in ${entry.id} beat ${sc.phaseLabelAr}: "${sc.voiceAr}"`
      );
      assert.ok(sc.actorTracks && sc.actorTracks.length >= 1, `${entry.id} beat missing actorTracks`);
      assert.ok(sc.spotlightIds && sc.spotlightIds.length >= 1, `${entry.id} beat missing spotlightIds`);
    }

    if (entry.category === 'pov_freeze') {
      const povBeats = entry.scenes.filter((s) => s.povChoices && s.povChoices.length === 3);
      assert.ok(povBeats.length >= 1, `POV freeze episode ${entry.id} must have 3 turf choices (A/B/C)`);
      for (const pb of povBeats) {
        const keys = pb.povChoices!.map((c) => c.key).sort();
        assert.deepEqual(keys, ['A', 'B', 'C']);
        const correctCount = pb.povChoices!.filter((c) => c.correct).length;
        assert.equal(correctCount, 1, `POV freeze ${entry.id} must have exactly 1 correct answer`);
      }
    }
  }

  const expectedCategories: VaultCategoryId[] = [
    'tournaments',
    'pov_freeze',
    'blame_shift',
    'myth_busting',
    'sunday_league',
    'star_micro',
  ];
  for (const cat of expectedCategories) {
    assert.equal(counts[cat], 7, `Category ${cat} should have 7 episodes, got ${counts[cat]}`);
  }
});

test('buildVaultIdeaRecord builds valid 30s IdeaRecord and renders POV A/B/C badges + spotlight isolation + player separation', () => {
  const povEntry = PRO_VAULT_30S.find((e) => e.category === 'pov_freeze')!;
  const built = buildVaultIdeaRecord(povEntry, [], DEFAULT_FACTORY_SETTINGS);

  assert.equal(built.isProVault, true);
  assert.equal(built.vaultCategory, 'pov_freeze');
  assert.ok(built.production);
  assert.equal(built.production.totalDurationSec, 30);

  // Check mid-freeze frame (around t = 8s where POV choices appear)
  const povScene = built.production.scenes.find((s) => s.povChoices && s.povChoices.length === 3)!;
  const freezeTime = (povScene.startSec + povScene.endSec) / 2;
  const frame = evaluateFactoryReelFrame({
    timeSec: freezeTime,
    production: built.production,
    pitchFormat: built.pitchFormat,
    pitchTheme: 'obsidian',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });

  assert.ok(frame.spotlightConeStrength > 0.2, 'Spotlight cone should illuminate active player');
  assert.ok(frame.turfBadges && frame.turfBadges.length >= 3, 'POV freeze frame should emit A/B/C turfBadges');
  const badgeLabels = frame.turfBadges.map((b) => b.text);
  assert.ok(badgeLabels.some((l) => l.startsWith('A')));
  assert.ok(badgeLabels.some((l) => l.startsWith('B')));
  assert.ok(badgeLabels.some((l) => l.startsWith('C')));

  // Verify minimum player separation guardrail across all tokens on pitch
  for (let i = 0; i < frame.tokens.length; i++) {
    for (let j = i + 1; j < frame.tokens.length; j++) {
      const a = frame.tokens[i]!;
      const b = frame.tokens[j]!;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(dist >= 0.055, `Players ${a.id} and ${b.id} overlapped (dist=${dist.toFixed(3)})`);
    }
  }
});

test('isLegacyRoboticIdea flags old Mad-Libs generated ideas while preserving Pro Vault and user custom ideas', () => {
  const legacyIdea = generateDeterministicIdea({
    cursor: 3,
    serialNumber: 1,
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  assert.equal(isLegacyRoboticIdea(legacyIdea), true);

  const vaultIdea = buildVaultIdeaRecord(PRO_VAULT_30S[0]!, [], DEFAULT_FACTORY_SETTINGS);
  assert.equal(isLegacyRoboticIdea(vaultIdea), false);

  const customIdea = createCustomIdeaRecord({
    title: 'فكرة خاصة من المستخدم',
    pitchFormat: '6v6',
    pillar: 'off_ball',
    cognitiveFormat: 'صدمة خطأ وحل',
    problemSummary: 'الوسط يغلق زاوية الاستلام',
    tacticalSolution: 'خطوة خارج ظل التغطية',
    hookPreview: 'لا تقف خلف المدافع',
    evidenceTier: 'موضوع دائم الاهتمام (Evergreen)',
    existingIdeas: [],
    weights: DEFAULT_FACTORY_SETTINGS.scoringWeights,
  });
  assert.equal(isLegacyRoboticIdea(customIdea), false);
});

test('AI Voice 30s Word Ruler and 1-Click Arabic Sanitizer clean numbers, pitch codes, acronyms, emojis, and parentheses', () => {
  const dirtyScript =
    'في ملعب 5v5 (صوت صفارة) 90% من اللاعبين يخطئون في لقطة POV على مركز RW! 🔥\nالعب A/B/C بذكاء في 1v1.';
  const before = analyzeScriptForAiVoiceAndPacing(dirtyScript, 'ar');
  assert.equal(before.isAiVoiceClean, false);
  assert.ok(before.stumbleTokens.length >= 3);

  const cleaned = sanitizeArabicScriptForAiVoice(dirtyScript);
  assert.ok(cleaned.includes('الخماسي'));
  assert.ok(cleaned.includes('تسعين بالمئة'));
  assert.ok(cleaned.includes('زاوية اللاعب'));
  assert.ok(cleaned.includes('الجناح الأيمن'));
  assert.ok(cleaned.includes('واحد ضد واحد'));
  assert.ok(!cleaned.includes('5v5'));
  assert.ok(!cleaned.includes('90%'));
  assert.ok(!cleaned.includes('POV'));
  assert.ok(!cleaned.includes('(صوت صفارة)'));
  assert.ok(!cleaned.includes('🔥'));

  const after = analyzeScriptForAiVoiceAndPacing(cleaned, 'ar');
  assert.equal(after.isAiVoiceClean, true);
  assert.equal(after.stumbleTokens.length, 0);
});

test('One-Script Offline Director detects Messi (RW #10, never RB) and POV quiz A/B/C choreography', () => {
  const prod = parseScriptToTacticalBeatsOffline({
    rawScript:
      'لماذا يمشي ميسي على الجناح الأيمن قبل أن يقتل دفاعك؟\nتجميد القرار: أنت مكان ميسي الآن وعندك خيارات A و B و C.\nالمدافع يراقب الخط، لكن ميسي ينفجر للداخل ويطلق تسديدة مقوسة في الشباك.\nاحفظ القاعدة وشاركها مع فريقك.',
    pitchFormat: '7v7',
    pacingMode: 'fast_shock',
    endingMode: 'save_share',
  });

  assert.ok(prod.scenes.length >= 4, `Expected >= 4 beats, got ${prod.scenes.length}`);
  const firstTrack = prod.scenes[0]!.actorTracks?.[0];
  assert.ok(firstTrack, 'Offline director must emit actorTrack for detected star Messi');
  assert.equal(firstTrack.tokenId, 'RW');
  assert.equal(firstTrack.label, '10');
  assert.notEqual(firstTrack.tokenId, 'RB');
  assert.ok(prod.scenes[1]!.povChoices && prod.scenes[1]!.povChoices.length === 3);
  assert.ok(prod.scenes.some((s) => Boolean(s.ballTrajectory)));
});

test('AMBUSH_PLAN_FLAGSHIP_EPISODE executes 8 tight high-action 3D beats with Hook Gate >= 95, red/emerald zones, roll tilt, net ripple, and persistent 3-step save card', async () => {
  const { AMBUSH_PLAN_FLAGSHIP_EPISODE } = await import('./proVault30s');
  const { analyzeHookRetentionGate } = await import('./hookGate');
  const { project3D, unprojectToTurf } = await import('../maydan6v6/camera3d');

  // 1) Verify Camera3D rollDeg is mathematically invertible via unprojectToTurf
  const rolledCam = { pitchDeg: 49, yawDeg: 11.5, rollDeg: 5.2, zoom: 1.06, panX: 0.34, panY: 0.42 };
  const vp = { width: 1080, height: 1920 };
  const p = project3D(0.28, 0.34, 0, rolledCam, vp);
  const inv = unprojectToTurf(p.sx, p.sy, rolledCam, vp, 0);
  assert.ok(Math.abs(inv.x - 0.28) < 0.005, `Roll unproject X drift: ${inv.x}`);
  assert.ok(Math.abs(inv.y - 0.34) < 0.005, `Roll unproject Y drift: ${inv.y}`);

  // 2) Verify AI-voice-safe Arabic and Hook Gate >= 95/100 across all 8 beats of Ambush Plan
  const idea = buildVaultIdeaRecord(AMBUSH_PLAN_FLAGSHIP_EPISODE, [], DEFAULT_FACTORY_SETTINGS);
  assert.equal(idea.production!.totalDurationSec, 28);
  assert.equal(idea.production!.scenes.length, 8);
  for (const sc of idea.production!.scenes) {
    assert.ok(!/\b\d+v\d+\b|\b\d+\s*%|\bPOV\b/i.test(sc.voiceLine), `AI voice stumble in Ambush Plan: ${sc.voiceLine}`);
  }
  const gate = analyzeHookRetentionGate(idea.production!, { language: 'ar' });
  assert.ok(gate.score >= 95, `Ambush Plan Hook Gate expected >= 95, got ${gate.score}`);
  assert.ok(gate.maxBeatGapSec <= 4.5, `Max beat gap must be <= 4.5s, got ${gate.maxBeatGapSec}`);

  // 3) Evaluate frames across the key cinematic beats
  const fHook = evaluateFactoryReelFrame({
    timeSec: 1.4,
    production: idea.production!,
    pitchFormat: '7v7',
    pitchTheme: 'obsidian',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const fWide = evaluateFactoryReelFrame({
    timeSec: 4.2,
    production: idea.production!,
    pitchFormat: '7v7',
    pitchTheme: 'obsidian',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const fTrapSplit = evaluateFactoryReelFrame({
    timeSec: 7.8,
    production: idea.production!,
    pitchFormat: '7v7',
    pitchTheme: 'obsidian',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const fRoll = evaluateFactoryReelFrame({
    timeSec: 15.2,
    production: idea.production!,
    pitchFormat: '7v7',
    pitchTheme: 'obsidian',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const fGoal = evaluateFactoryReelFrame({
    timeSec: 23.0,
    production: idea.production!,
    pitchFormat: '7v7',
    pitchTheme: 'obsidian',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const fSaveEnd = evaluateFactoryReelFrame({
    timeSec: 28.0,
    production: idea.production!,
    pitchFormat: '7v7',
    pitchTheme: 'obsidian',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });

  // Hook zooms in tight + displays 3v1 trap badge
  assert.ok(fHook.camera.zoom > 1.08, `Hook zoom expected > 1.08, got ${fHook.camera.zoom}`);
  assert.ok(fHook.turfBadges.some((b) => b.text.includes('3 ضد 1')), 'Beat 1 must render 3v1 trap badge');

  // Wide pulls out to show full pitch + glowing red trap & emerald empty space boxes on Beat 3
  assert.ok(fWide.camera.zoom < 0.92, `Wide pull-back zoom expected < 0.92, got ${fWide.camera.zoom}`);
  assert.ok(fWide.camera.pitchDeg > 60, `Wide pull-back pitch expected > 60, got ${fWide.camera.pitchDeg}`);
  assert.equal(fTrapSplit.zoneBoxes?.length, 2, 'Beat 3 must show both red trap box and emerald empty half box');
  assert.ok(fWide.tokens.every((tk) => tk.opacity >= 0.70), 'All tokens must stay brightly illuminated (>= 0.70 opacity)');

  // Beat 5 dramatic pitch tilt/roll banking
  assert.ok((fRoll.camera.rollDeg ?? 0) > 3.0, `Banking beat rollDeg expected > 3.0, got ${fRoll.camera.rollDeg}`);
  assert.ok(fRoll.camera.yawDeg > 7, `Banking beat yawDeg expected > 7, got ${fRoll.camera.yawDeg}`);

  // Beat 7 finishing dive triggers shot & net ripple
  assert.equal(fGoal.ball.isShot, true);
  assert.ok(fGoal.netRippleStrength > 0.5, 'Goal beat should trigger net ripple');

  // Beat 8 final frame (28.0s) keeps 3-step Golden Save Card 100% visible, hides stray ball, and loops camera cleanly
  assert.ok(fSaveEnd.saveCard && fSaveEnd.saveCard.items.length === 3, 'Beat 8 must render 3-step Save Card');
  assert.ok(fSaveEnd.saveCard.opacity >= 0.99, `Save Card must NOT fade out at final frame, got ${fSaveEnd.saveCard.opacity}`);
  assert.equal(fSaveEnd.ball.opacity, 0, 'Final Save Card frame must hide stray ball cleanly');
  assert.ok(fSaveEnd.debatePillText && fSaveEnd.debatePillText.length > 10);
});

test('autoFixHookGateProduction repairs wordy hook, cliché opener, slow Beat 1 (4.5s), and 12.0s static beat to 100/100 while preserving exact total audio duration', async () => {
  const { AMBUSH_PLAN_FLAGSHIP_EPISODE } = await import('./proVault30s');
  const { analyzeHookRetentionGate, autoFixHookGateProduction } = await import('./hookGate');

  const idea = buildVaultIdeaRecord(AMBUSH_PLAN_FLAGSHIP_EPISODE, [], DEFAULT_FACTORY_SETTINGS);
  const broken = {
    ...idea.production!,
    totalDurationSec: 38.1,
    scenes: [
      {
        ...idea.production!.scenes[0]!,
        startSec: 0,
        endSec: 4.5,
        onScreenText: 'اليوم سنتحدث عن كيف تهزم خصمك القوي بسرعة كبيرة جداً',
        voiceLine: 'السلام عليكم في هذا الفيديو سنتحدث عن خطة الكمين ضد الخصم الأقوى.',
      },
      {
        ...idea.production!.scenes[1]!,
        startSec: 4.5,
        endSec: 16.5, // 12.0s static beat
      },
      {
        ...idea.production!.scenes[7]!,
        startSec: 16.5,
        endSec: 38.1, // 21.6s static beat
      },
    ],
  };

  const before = analyzeHookRetentionGate(broken, { language: 'ar' });
  assert.ok(before.score < 50, `Expected broken production score < 50, got ${before.score}`);

  const { production: fixed, fixedLabelsAr } = autoFixHookGateProduction(broken, { language: 'ar' });
  assert.ok(fixedLabelsAr.length >= 3, 'Should record multiple automatic repairs');
  assert.equal(fixed.totalDurationSec, 38.1, 'Total duration must stay locked to audio duration');
  assert.equal(fixed.scenes[fixed.scenes.length - 1]!.endSec, 38.1);

  const after = analyzeHookRetentionGate(fixed, { language: 'ar' });
  assert.equal(after.score, 100, `Expected 100/100 after auto-fix, got ${after.score}: ${JSON.stringify(after.issues)}`);
  assert.ok(after.maxBeatGapSec <= 4.4, `Max beat gap after auto-fix must be <= 4.4s, got ${after.maxBeatGapSec}`);
});
