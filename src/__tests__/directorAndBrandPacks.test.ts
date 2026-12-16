import { describe, expect, it } from 'vitest';
import { DEFAULT_CAMERA_3D, project3D, unprojectToTurf } from '../maydan6v6/camera3d';
import {
  BUILTIN_BRAND_PACKS,
  createClientBrandPackDraft,
  resolveActiveBrandPack,
} from '../factory/brandPacks';
import { MemoryFactoryStore } from '../factory/db';
import {
  analyzeHookRetentionGate,
  autoSharpenOpeningHook,
} from '../factory/hookGate';
import { generateDeterministicIdea } from '../factory/ideaEngine';
import { buildPlayerBlueprintIdea } from '../factory/playerReelEngine';
import { getPlayerById } from '../factory/playersDb';
import { parseScriptToTacticalBeatsOffline } from '../factory/scriptDirectorEngine';
import { evaluateFactoryReelFrame } from '../factory/tacticalMoves';
import { DEFAULT_FACTORY_SETTINGS, FactoryBackupBundle } from '../factory/types';

describe('Brand Packs & Schema v3 Persistence', () => {
  it('provides Obsidian & Royal Gold default pack and custom white-label drafts', () => {
    expect(BUILTIN_BRAND_PACKS.length).toBeGreaterThanOrEqual(3);
    const active = resolveActiveBrandPack(BUILTIN_BRAND_PACKS, 'maydan-obsidian-gold');
    expect(active.accentGold).toBe('#F5C518');
    expect(active.bgCanvas).toBe('#090B0E');

    const draft = createClientBrandPackDraft({
      name: 'أكاديمية النخبة',
      clientLabel: 'Elite FC',
      handle: '@elite.fc',
    });
    expect(draft.isBuiltIn).toBe(false);
    expect(draft.handle).toBe('@elite.fc');
  });

  it('persists brandPacks in MemoryFactoryStore and restores schema v3 and legacy v1 bundles', async () => {
    const store = new MemoryFactoryStore();
    const initialPacks = await store.getBrandPacks();
    expect(initialPacks.length).toBe(BUILTIN_BRAND_PACKS.length);

    const custom = createClientBrandPackDraft({
      name: 'Client Pack Alpha',
      handle: '@alpha.tactics',
    });
    await store.saveBrandPacks([...initialPacks, custom]);

    const bundle = await store.exportFullBundle();
    expect(bundle.schemaVersion).toBe(3);
    expect(bundle.brandPacks?.some((p) => p.handle === '@alpha.tactics')).toBe(true);

    const restored = new MemoryFactoryStore();
    await restored.importFullBundle(bundle, 'replace');
    const restoredPacks = await restored.getBrandPacks();
    expect(restoredPacks.some((p) => p.handle === '@alpha.tactics')).toBe(true);

    // Legacy v1 compatibility check
    const legacyV1: FactoryBackupBundle = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      app: 'MAYDAN_FOOTBALL_REEL_ENGINE',
      ideas: [],
      performance: [],
      settings: DEFAULT_FACTORY_SETTINGS,
      checkpoint: null,
    };
    const legacyRes = await restored.importFullBundle(legacyV1, 'merge');
    expect(legacyRes.importedIdeas).toBe(0);
  });
});

describe('One-Script Director, Bilingual Beats, & 0-3s Hook Gate', () => {
  it('parses a raw Arabic tactical script into bilingual beats with fast/luxury pacing and ending modes', () => {
    const fast = parseScriptToTacticalBeatsOffline({
      rawScript:
        'أغلب لاعبي الوسط يقفون في ظل التغطية.\nاخرج خطوتين جانبياً وافتح جسدك.\nالآن عندك ممر نصف مساحة مفتوح نحو المهاجم.\nاحفظ القاعدة وشاركها مع فريقك.',
      pitchFormat: '7v7',
      pacingMode: 'fast_shock',
      endingMode: 'save_share',
    });

    expect(fast.scenes.length).toBe(4);
    expect(fast.pacingMode).toBe('fast_shock');
    expect(fast.endingMode).toBe('save_share');
    expect(fast.directorEngineUsed).toBe('offline-smart-parser');
    expect(fast.en?.fullVoiceoverScript.length).toBeGreaterThan(20);
    expect(fast.scenes.every((s) => Boolean(s.voiceLineEn && s.onScreenTextEn))).toBe(true);

    const debate = parseScriptToTacticalBeatsOffline({
      rawScript: 'ضغط عالٍ على الظهير.\nهل تمرر للعمق أم تلعب للحارس؟',
      pitchFormat: '6v6',
      pacingMode: 'luxury_calm',
      endingMode: 'debate_5050',
    });
    expect(debate.primaryGoal).toBe('تعليقات');
    expect(debate.endingMode).toBe('debate_5050');
    expect(debate.totalDurationSec).toBeGreaterThanOrEqual(4);
  });

  it('autoSharpenOpeningHook strips slow greetings and trims to <= 5 punchy words', () => {
    const sharpenedAr = autoSharpenOpeningHook(
      'أهلاً بكم في هذا الفيديو سنتحدث عن خطأ المدافع في الكرات الثابتة والمرتدات',
      'ar'
    );
    expect(sharpenedAr.split(/\s+/).length).toBeLessThanOrEqual(6);
    expect(sharpenedAr).not.toContain('أهلاً بكم');

    const sharpenedEn = autoSharpenOpeningHook(
      'Welcome back to this video today we look at midfielder cover shadow positioning errors',
      'en'
    );
    expect(sharpenedEn.split(/\s+/).length).toBeLessThanOrEqual(6);
    expect(sharpenedEn.toLowerCase()).not.toContain('welcome back');
  });

  it('analyzeHookRetentionGate flags robotic openers and passes sharp 0-3s hooks', () => {
    const pkg = parseScriptToTacticalBeatsOffline({
      rawScript:
        'لا تقف بظهرك!\nالتمركز في ظل التغطية يقتل الهجمة.\nافتح زاويتك 45 درجة.\nاحفظها لفريقك!',
      pitchFormat: '6v6',
      pacingMode: 'fast_shock',
      endingMode: 'save_share',
    });
    pkg.scenes[0] = {
      ...pkg.scenes[0]!,
      onScreenText: 'لا تقف بظهرك ❌',
      endSec: 1.9,
      onScreenTone: 'red',
    };
    const goodReport = analyzeHookRetentionGate(pkg, { language: 'ar' });
    expect(goodReport.passed).toBe(true);
    expect(goodReport.score).toBeGreaterThanOrEqual(75);

    const badPkg = {
      ...pkg,
      scenes: [
        {
          ...pkg.scenes[0]!,
          voiceLine: 'أهلاً بكم اليوم سنتحدث عن موضوع طويل جداً في تكتيك كرة القدم',
          onScreenText: 'أهلاً بكم جميعاً في تحليل طويل جداً لأخطاء التمركز',
          endSec: 4.5,
        },
        ...pkg.scenes.slice(1),
      ],
    };
    const badReport = analyzeHookRetentionGate(badPkg, { language: 'ar' });
    expect(badReport.passed).toBe(false);
    expect(badReport.issues.some((i) => i.severity === 'error')).toBe(true);
  });
});

describe('Micro-Weapon Star Mode, Viral Angle Tagging, and 3D Unprojection', () => {
  it('generates micro_weapon blueprint with minimalBroadcastIntro and evaluates cleanly', () => {
    const messi = getPlayerById('lionel-messi')!;
    const idea = buildPlayerBlueprintIdea({
      mode: 'micro_weapon',
      player: messi,
      existingIdeas: [],
      settings: DEFAULT_FACTORY_SETTINGS,
    });

    expect(idea.production?.playerOverlay?.mode).toBe('micro_weapon');
    expect(idea.production?.playerOverlay?.minimalBroadcastIntro).toBe(true);
    expect(idea.production?.scenes.length).toBe(4);

    const frame = evaluateFactoryReelFrame({
      timeSec: 1.0,
      production: idea.production!,
      pitchFormat: '7v7',
      pitchTheme: 'obsidian',
      tokenGeometry: 'cylinder',
      language: 'ar',
      brandPack: BUILTIN_BRAND_PACKS[0],
    });
    expect(frame.playerCardOverlay?.minimalBroadcastIntro).toBe(true);
    expect(frame.brandPalette?.accentGold).toBe('#F5C518');
  });

  it('assigns viralAngle automatically on generated ideas', () => {
    const idea = generateDeterministicIdea({
      cursor: 2,
      serialNumber: 1,
      existingIdeas: [],
      settings: DEFAULT_FACTORY_SETTINGS,
    });
    expect(idea.viralAngle).toBeTruthy();
  });

  it('unprojectToTurf accurately inverts project3D coordinates across the pitch', () => {
    const viewport = { width: 1080, height: 1920 };
    const samples = [
      { x: 0.25, y: 0.3 },
      { x: 0.5, y: 0.5 },
      { x: 0.78, y: 0.72 },
    ];
    for (const pt of samples) {
      const projected = project3D(pt.x, pt.y, 0, DEFAULT_CAMERA_3D, viewport);
      const recovered = unprojectToTurf(projected.sx, projected.sy, DEFAULT_CAMERA_3D, viewport, 0);
      expect(Math.abs(recovered.x - pt.x)).toBeLessThan(0.01);
      expect(Math.abs(recovered.y - pt.y)).toBeLessThan(0.01);
    }
  });
});
