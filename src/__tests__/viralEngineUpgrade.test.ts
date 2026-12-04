import { describe, expect, it, vi } from 'vitest';
import {
  audioBufferToWavBlob,
  createAudioBufferFromChannels,
  decodeAudioBlobToBuffer,
  sliceAudioBufferWithDiagnostics,
} from '../audio/silenceSlicer';
import {
  DEFAULT_TTS_CONFIG,
  FULL_REEL_PAUSE_DELIMITER,
  GEMINI_DIRECT_TTS_BASE_URL,
  GEMINI_TTS_MODELS,
  QUOTA_EXHAUSTED_ARABIC_MESSAGE,
  generateAllScenes,
  parseGeminiApiKeys,
} from '../audio/ttsEngine';
import {
  FORBIDDEN_AI_CLICHES,
  IDEA_VAULT_BLUEPRINTS,
  PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT,
  applyAiScriptDeckToProject,
  buildProjectFromIdeaBlueprint,
  countArabicWords,
  enforceShortHeadline,
  ensureBroadcastNarrationLength,
  sanitizeDocumentaryCopy,
} from '../data/ideaVault';
import {
  computeCinematicCameraRig,
  computeImpactShakeAndFlash,
  computeSlowMoProgress,
} from '../engine/cameraRig';
import { computeTetherTension } from '../engine/vfx/elasticTether';
import {
  detectBlindspotAttackers,
  isPointInVisionCone,
  resolveDefenderVisionSectors,
} from '../engine/vfx/fogOfWar';
import { computeGhostSilhouettes } from '../engine/vfx/ghostTrail';
import {
  computeKineticWordTimings,
  groupWordsIntoKineticChunks,
} from '../engine/vfx/kineticCaptions';
import { computeLaserLaneState } from '../engine/vfx/laserLanes';
import {
  computePolygonCentroid,
  interpolatePolygonVertices,
} from '../engine/vfx/openSpaceZone';
import { computePitchMorphState } from '../engine/vfx/pitchMorph';
import { computeScanRadarState } from '../engine/vfx/scanRadar';
import { computeSplitScreenBoxes } from '../engine/vfx/splitScreenRenderer';
import { evaluateThreatMeter } from '../engine/vfx/threatMeter';
import { DEFAULT_CAMERA_2D } from '../engine/projection3d';
import { ReelProjectSchema } from '../schema/projectSchema';
import {
  buildSeoMp4Filename,
  evaluateViralAudit,
  resolveProjectLaunchPack,
} from '../utils/viralAudit';

describe('Silence Slicer & Single-Request Full-Reel TTS + Multi-Key Rotation', () => {
  it('slices a combined AudioBuffer accurately via RMS silence valleys and falls back proportionally when silence count differs', async () => {
    const sampleRate = 24000;
    // Construct a 3-scene buffer: 1.5s speech + 0.4s silence + 1.5s speech + 0.4s silence + 1.5s speech
    const segSamples = Math.round(sampleRate * 1.5);
    const gapSamples = Math.round(sampleRate * 0.4);
    const totalSamples = segSamples * 3 + gapSamples * 2;
    const ch = new Float32Array(totalSamples);

    const fillTone = (start: number, length: number): void => {
      for (let i = 0; i < length; i++) {
        ch[start + i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.35;
      }
    };

    fillTone(0, segSamples);
    fillTone(segSamples + gapSamples, segSamples);
    fillTone(segSamples * 2 + gapSamples * 2, segSamples);

    const masterBuffer = createAudioBufferFromChannels([ch], sampleRate);
    const texts = ['مشهد البداية التكتيكي.', 'مشهد كسر خط الدفاع.', 'مشهد الإنهاء في المرمى.'];

    const res = sliceAudioBufferWithDiagnostics(masterBuffer, texts);
    expect(res.diagnostics.usedFallback).toBe(false);
    expect(res.diagnostics.detectedValleysCount).toBe(2);
    expect(res.slices.length).toBe(3);

    for (const slice of res.slices) {
      expect(slice.duration).toBeGreaterThan(1.3);
      expect(slice.duration).toBeLessThan(2.1);
    }

    // Encode to WAV Blob and decode back
    const wavBlob = audioBufferToWavBlob(res.slices[0]!);
    expect(wavBlob.type).toBe('audio/wav');
    const decoded = await decodeAudioBlobToBuffer(wavBlob, 1);
    expect(decoded.duration).toBeCloseTo(res.slices[0]!.duration, 2);

    // Proportional fallback when there are zero silence gaps in continuous audio
    const continuous = new Float32Array(sampleRate * 6);
    for (let i = 0; i < continuous.length; i++) {
      continuous[i] = 0.25;
    }
    const contBuffer = createAudioBufferFromChannels([continuous], sampleRate);
    const fallbackRes = sliceAudioBufferWithDiagnostics(contBuffer, [
      'نص قصير.',
      'نص أطول بضعف الطول تماماً لاختبار التقسيم النسبي.',
      'نص ثالث متوسط الطول.',
    ]);
    expect(fallbackRes.diagnostics.usedFallback).toBe(true);
    expect(fallbackRes.slices.length).toBe(3);
    expect(fallbackRes.slices[1]!.duration).toBeGreaterThan(fallbackRes.slices[0]!.duration);
  });

  it('calls Gemini REST directly from the browser, rotates across user apiKeys & models on HTTP 429, and includes masked suffixes (...Ab12, ...Xy99)', async () => {
    const keys = parseGeminiApiKeys('key_alpha_Ab12\nkey_beta_Xy99');
    expect(keys).toEqual(['key_alpha_Ab12', 'key_beta_Xy99']);

    const calledUrls: string[] = [];
    const sentBodies: string[] = [];

    // Build a valid WAV blob and encode it as base64 for the Gemini REST JSON inlineData payload
    const dummyAudioBuffer = createAudioBufferFromChannels([new Float32Array(24000)], 24000);
    const validWavBlob = audioBufferToWavBlob(dummyAudioBuffer);
    const validWavBase64 = Buffer.from(await validWavBlob.arrayBuffer()).toString('base64');

    const fakeFetch = vi.fn(async (url: string, init?: RequestInit) => {
      calledUrls.push(url);
      sentBodies.push(String(init?.body ?? ''));
      // Fail first two attempts (both models on key_alpha_Ab12) with 429 -> rotate to key_beta_Xy99
      if (calledUrls.length <= 2) {
        return new Response(
          JSON.stringify({
            error: { message: 'Resource has been exhausted', status: 'RESOURCE_EXHAUSTED' },
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/wav',
                      data: validWavBase64,
                    },
                  },
                ],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    });

    vi.stubGlobal('fetch', fakeFetch);
    try {
      const project = buildProjectFromIdeaBlueprint(IDEA_VAULT_BLUEPRINTS[0]!);
      // Use unique narration text so IndexedDB cache isn't hit
      const uniqueProject = {
        ...project,
        scenes: project.scenes.slice(0, 3).map((s, idx) => ({
          ...s,
          narrationText: `جملة اختبار التوليد الموحد رقم ${idx + 1} بتوقيت ${Date.now()}`,
        })),
      };

      const readyScenes: string[] = [];
      await generateAllScenes(
        uniqueProject,
        {
          ...DEFAULT_TTS_CONFIG,
          geminiApiKey: 'key_alpha_Ab12\nkey_beta_Xy99',
        },
        () => undefined,
        undefined,
        {
          retryBackoffMs: 1,
          onSceneReady: (id) => {
            readyScenes.push(id);
          },
        }
      );

      // Should call Google Generative Language REST directly (zero /api/tts/gemini calls) and rotate key+model:
      expect(calledUrls.length).toBe(3);
      expect(calledUrls[0]).toBe(
        `${GEMINI_DIRECT_TTS_BASE_URL}/${GEMINI_TTS_MODELS[0]}:generateContent?key=key_alpha_Ab12`
      );
      expect(calledUrls[1]).toBe(
        `${GEMINI_DIRECT_TTS_BASE_URL}/${GEMINI_TTS_MODELS[1]}:generateContent?key=key_alpha_Ab12`
      );
      expect(calledUrls[2]).toBe(
        `${GEMINI_DIRECT_TTS_BASE_URL}/${GEMINI_TTS_MODELS[0]}:generateContent?key=key_beta_Xy99`
      );
      for (const u of calledUrls) {
        expect(u).not.toContain('/api/tts/gemini');
      }

      // Sent body contains the combined pause delimiter
      expect(sentBodies[2]).toContain(JSON.stringify(FULL_REEL_PAUSE_DELIMITER).slice(1, -1));
      expect(readyScenes.length).toBe(3);

      // When ALL keys & models return 429, throws the Arabic quota exhausted message including masked key suffixes (...Ab12, ...Xy99)
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          new Response(
            JSON.stringify({
              error: { message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' },
            }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          )
        )
      );

      const exhaustedProject = {
        ...uniqueProject,
        scenes: [
          {
            ...uniqueProject.scenes[0]!,
            narrationText: `نص فريد لاختبار نفاد الحصة بالكامل ${Date.now()}`,
          },
        ],
      };

      let caughtMessage = '';
      try {
        await generateAllScenes(
          exhaustedProject,
          { ...DEFAULT_TTS_CONFIG, geminiApiKey: 'key_alpha_Ab12, key_beta_Xy99' },
          () => undefined,
          undefined,
          { retryBackoffMs: 1 }
        );
      } catch (err) {
        caughtMessage = err instanceof Error ? err.message : String(err);
      }

      expect(caughtMessage).toContain(QUOTA_EXHAUSTED_ARABIC_MESSAGE);
      expect(caughtMessage).toContain('...Ab12');
      expect(caughtMessage).toContain('...Xy99');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Viral Idea Vault (60 Arabic Blueprints) & Viral Audit Score', () => {
  it('contains all 60 complete Arabic blueprints (10 per category) and builds valid ReelProjects', () => {
    expect(IDEA_VAULT_BLUEPRINTS.length).toBe(60);

    const categories = [
      'cam_mastery',
      'tactics_6v6',
      'smart_vs_average',
      'pro_to_6v6',
      'comedy_characters',
      'debate_and_maydan',
    ] as const;

    for (const cat of categories) {
      const inCat = IDEA_VAULT_BLUEPRINTS.filter((i) => i.category === cat);
      expect(inCat.length).toBe(10);
    }

    const ids = new Set<string>();
    for (const idea of IDEA_VAULT_BLUEPRINTS) {
      expect(ids.has(idea.id)).toBe(false);
      ids.add(idea.id);
      expect(idea.title.length).toBeGreaterThan(5);
      expect(idea.hookOptions.shock.length).toBeGreaterThan(5);
      expect(idea.hookOptions.curiosity.length).toBeGreaterThan(5);
      expect(idea.hookOptions.challenge.length).toBeGreaterThan(5);
      expect(idea.loopBridge.openingLine.length).toBeGreaterThan(5);
      expect(idea.loopBridge.closingLine.length).toBeGreaterThan(5);
      expect(idea.seoCaption).toContain('#');
      expect(idea.pinnedComment.length).toBeGreaterThan(5);
      expect(idea.altText.length).toBeGreaterThan(5);
      expect(idea.instagramTopics.length).toBe(3);
      expect(idea.seoFilename.endsWith('.mp4')).toBe(true);
    }

    // Verify ALL 60 blueprints build complete strict 4-beat reels (25s-35s, 55-75 words)
    for (const idea of IDEA_VAULT_BLUEPRINTS) {
      const built = buildProjectFromIdeaBlueprint(idea);
      const parsed = ReelProjectSchema.safeParse(built);
      expect(parsed.success).toBe(true);

      // Must be exact 4 viral beats: hook, mistake, fix, cta
      expect(built.scenes.length).toBe(4);
      expect(built.scenes.map((s) => s.beatRole)).toEqual(['hook', 'mistake', 'fix', 'cta']);

      // Total duration must be strictly 25s to 35s (25000ms - 35000ms)
      const totalMs = built.scenes.reduce((acc, s) => acc + s.durationMs, 0);
      expect(totalMs).toBeGreaterThanOrEqual(25000);
      expect(totalMs).toBeLessThanOrEqual(35000);

      // Total episode voiceover strictly capped at 55 to 75 Arabic words
      const totalWords = built.scenes.reduce((acc, s) => acc + countArabicWords(s.narrationText), 0);
      expect(totalWords).toBeGreaterThanOrEqual(55);
      expect(totalWords).toBeLessThanOrEqual(75);

      for (const sc of built.scenes) {
        // Ultra-short on-screen headlines: 2 to 5 words max
        const cleanTitleWords = sc.title
          .replace(/\{\{|\}\}/g, '')
          .trim()
          .split(/\s+/)
          .filter(Boolean);
        expect(cleanTitleWords.length).toBeGreaterThanOrEqual(2);
        expect(cleanTitleWords.length).toBeLessThanOrEqual(5);

        // Zero forbidden AI clichés or slow greetings
        for (const cliche of FORBIDDEN_AI_CLICHES) {
          expect(sc.narrationText).not.toContain(cliche);
          expect(sc.title).not.toContain(cliche);
        }
      }

      // Tightly coupled Story Teaser & Viral CTA must be populated
      expect(built.launchPack?.storyTeaser?.storyHookTitle).toBeTruthy();
      expect(built.launchPack?.storyTeaser?.pollQuestion).toBeTruthy();
      expect(built.launchPack?.storyTeaser?.pollOption1).toBeTruthy();
      expect(built.launchPack?.storyTeaser?.pollOption2).toBeTruthy();
      expect(built.launchPack?.storyTeaser?.viralCommentCTA).toBeTruthy();

      // Recommended VFX must be wired into the generated scenes
      if (idea.recommendedVfx.includes('split-screen') || idea.category === 'smart_vs_average') {
        expect(built.scenes.some((s) => s.kind === 'split_screen' && s.splitScreenConfig?.enabled)).toBe(true);
      }
      if (idea.recommendedVfx.includes('fog-of-war')) {
        expect(built.scenes.some((s) => s.vfx?.fogOfWar?.enabled)).toBe(true);
      }
      if (idea.recommendedVfx.includes('laser-lane')) {
        expect(built.scenes.some((s) => (s.vfx?.laserLanes?.length ?? 0) > 0)).toBe(true);
      }
      if (idea.recommendedVfx.includes('ghost-trail')) {
        expect(built.scenes.some((s) => (s.vfx?.ghostTrails?.length ?? 0) > 0)).toBe(true);
      }
      if (idea.recommendedVfx.includes('threat-meter')) {
        expect(built.scenes.some((s) => s.vfx?.threatMeter?.enabled)).toBe(true);
      }
    }

    // Verify Pro-Copywriting helpers & AI scene merger
    expect(PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT).toContain('بين الخطوط');
    expect(PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT).toContain('النقطة العمياء');
    expect(sanitizeDocumentaryCopy('في عالم كرة القدم اليوم سنتحدث عن سحب الرقيب')).toBe('سحب الرقيب');
    expect(enforceShortHeadline('خدعة الجسد لصانع الألعاب قبل الاستلام في الملعب', 'فخ المراقبة', 4)).toBe(
      'خدعة الجسد لصانع'
    );
    const padded = ensureBroadcastNarrationLength('سحب الرقيب يفتح الزاوية.', 'استلم بالوقفة النصف مفتوحة بين الخطوط.');
    expect(padded.split(/\s+/).length).toBeGreaterThanOrEqual(10);

    // Build a full ReelProject from each of the 6 categories and validate Viral Audit & AI beat merger
    for (const cat of categories) {
      const sample = IDEA_VAULT_BLUEPRINTS.find((i) => i.category === cat)!;
      const built = buildProjectFromIdeaBlueprint(sample);
      const merged = applyAiScriptDeckToProject(built, [
        { title: 'فخ المراقبة', narrationText: 'أهلاً بكم في ميدان، سحب الرقيب يفتح زاوية التمرير فوراً.' },
        { title: 'خطأ الاستلام', narrationText: 'طلب الكرة في القدم والظهر للمرمى يغلق زاوية الدوران ويكشف ظهرك.' },
        { title: 'الحل التكتيكي', narrationText: 'مسح خلف الكتف وتمويه جسد يكسر خط الوسط ويفتح ممر التسديد الذهبي.' },
        { title: 'منشن صاحبك', narrationText: 'منشن زميلك اللي دايم يوقف بظهره للخصم في السداسي وجربها الليلة.' },
      ]);
      expect(merged.scenes[0]!.narrationText).not.toContain('في عالم كرة القدم');

      const audit = evaluateViralAudit(built);
      expect(audit.score).toBeGreaterThanOrEqual(85);
      expect(audit.checks.length).toBe(5);

      const pack = resolveProjectLaunchPack(built);
      expect(pack.seoFilename).toBe(sample.seoFilename);
      expect(buildSeoMp4Filename(built, 'hook-A')).toContain('-hook-A.mp4');
      expect(buildSeoMp4Filename(built, 'hook-B')).toContain('-hook-B.mp4');
    }
  });
});

describe('11 Magnetic VFX Layers & Cinematic Camera Rig Pure Math', () => {
  it('computes Split-Screen boxes, Kinetic Captions, Open-Space Polygons, and Fog of War blindspots', () => {
    const boxes = computeSplitScreenBoxes();
    expect(boxes.top.height).toBeGreaterThan(400);
    expect(boxes.bottom.y).toBeGreaterThan(boxes.top.y + boxes.top.height);

    const timings = computeKineticWordTimings('الرقم 10 يسرق المساحة في النقطة العمياء بذكاء.');
    expect(timings.length).toBe(8);
    expect(timings[0]!.startRatio).toBe(0);
    expect(timings[timings.length - 1]!.endRatio).toBeCloseTo(1, 3);
    const chunks = groupWordsIntoKineticChunks(timings, 4);
    expect(chunks.length).toBe(2);

    const polyA = [
      { x: 0.2, y: 0.2 },
      { x: 0.6, y: 0.2 },
      { x: 0.6, y: 0.6 },
    ];
    const polyB = [
      { x: 0.4, y: 0.4 },
      { x: 0.8, y: 0.4 },
      { x: 0.8, y: 0.8 },
    ];
    const morphed = interpolatePolygonVertices(polyA, polyB, 0.5);
    expect(morphed[0]!.x).toBeCloseTo(0.3, 2);
    const centroid = computePolygonCentroid(polyA);
    expect(centroid.x).toBeCloseTo(1.4 / 3, 2);

    // Fog of war vision cone test
    expect(
      isPointInVisionCone({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.4 }, 90, 60, 0.35)
    ).toBe(true);
    expect(
      isPointInVisionCone({ x: 0.5, y: 0.2 }, { x: 0.5, y: 0.4 }, 90, 60, 0.35)
    ).toBe(false);

    const players = [
      { id: 'a6', number: 6, team: 'away' as const, x: 0.5, y: 0.45, facingDeg: 90 },
      { id: 'h10', number: 10, team: 'home' as const, x: 0.5, y: 0.32, highlight: true },
    ];
    const sectors = resolveDefenderVisionSectors(players, {
      enabled: true,
      defenderIds: ['a6'],
      coneSpreadDeg: 65,
      coneLengthNorm: 0.34,
      darknessOpacity: 0.72,
      blindspotLabel: 'نقطة عمياء 👁️',
    });
    const blindAttackers = detectBlindspotAttackers(players, sectors);
    expect(blindAttackers.map((p) => p.id)).toContain('h10');
  });

  it('evaluates Laser Lanes, Ghost Trails, Scan Radars, Elastic Tethers, Camera Rig, Threat Meter, and Pitch Morph', () => {
    const lane = {
      id: 'l1',
      fromDefenderId: 'a4',
      toDefenderId: 'a5',
      breakAtSec: 1.5,
      corridorWidthNorm: 0.09,
    };
    expect(computeLaserLaneState(lane, 1.0).phase).toBe('barrier');
    const shatterState = computeLaserLaneState(lane, 1.65);
    expect(shatterState.phase).toBe('shattering');
    expect(shatterState.sparks.length).toBeGreaterThan(0);
    expect(computeLaserLaneState(lane, 2.2).phase).toBe('corridor');

    const ghost = computeGhostSilhouettes(
      { x: 0.5, y: 0.5 },
      {
        id: 'g1',
        playerId: 'h10',
        feintAtRatio: 0.2,
        endRatio: 0.8,
        fakeDirection: { x: 0.3, y: 0.5 },
        burstDirection: { x: 0.7, y: 0.35 },
      },
      0.5
    );
    expect(ghost.active).toBe(true);
    expect(ghost.silhouettes.length).toBe(3);
    expect(ghost.silhouettes[0]!.opacity).toBeGreaterThan(ghost.silhouettes[2]!.opacity);

    const radar = computeScanRadarState(
      {
        id: 'r1',
        playerId: 'h10',
        triggerRatio: 0.1,
        durationSec: 0.6,
        tags: ['خصم 1.5م', 'جناح فاضي ✅'],
      },
      0.18,
      4000
    );
    expect(radar.active).toBe(true);
    expect(radar.visibleTagCount).toBeGreaterThanOrEqual(1);

    const tether = computeTetherTension({ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.5 });
    expect(tether.isStressed).toBe(true);

    // Camera Rig: Slow-Mo + Impact Shake + POV Drop
    const slow = computeSlowMoProgress(0.45, {
      mode: 'ball-tracking',
      zoomLevel: 1.3,
      slowMoStartRatio: 0.35,
      slowMoEndRatio: 0.65,
      slowMoFactor: 0.25,
      enableImpactShake: true,
    });
    expect(slow.isSlowMoActive).toBe(true);
    expect(slow.remappedProgress).toBeLessThan(0.45);

    const shake = computeImpactShakeAndFlash(
      [
        {
          id: 'sh1',
          type: 'shot',
          startRatio: 0.2,
          endRatio: 0.8,
          from: { x: 0.5, y: 0.3 },
          to: { x: 0.5, y: 0.02 },
          curveOffset: 0.1,
        },
      ],
      820, // right after startRatio (0.2 * 4000 = 800ms)
      4000,
      true
    );
    expect(Math.hypot(shake.shakeOffsetPx.x, shake.shakeOffsetPx.y)).toBeGreaterThan(0);

    const rig = computeCinematicCameraRig(
      DEFAULT_CAMERA_2D,
      {
        mode: 'pov-drop',
        povTargetPlayerId: 'h10',
        povStartRatio: 0.15,
        povEndRatio: 0.75,
        zoomLevel: 1.32,
        enableImpactShake: true,
      },
      [{ id: 'h10', number: 10, team: 'home', x: 0.5, y: 0.5, highlight: true }],
      [],
      1500,
      4000
    );
    expect(rig.camera.rotateXDeg).toBeGreaterThan(30);
    expect(rig.extrusionBoost).toBeGreaterThan(0.5);

    // Threat Meter HUD interpolation
    const threatLow = evaluateThreatMeter(
      [
        { atRatio: 0, percent: 14 },
        { atRatio: 0.8, percent: 84 },
      ],
      0.05
    );
    const threatHigh = evaluateThreatMeter(
      [
        { atRatio: 0, percent: 14 },
        { atRatio: 0.8, percent: 84 },
      ],
      0.85
    );
    expect(threatHigh.percent).toBe(84);
    expect(threatHigh.colorHex).toBe('#10B981');
    expect(threatLow.percent).toBeLessThan(30);

    // Pitch Morph 11v11 -> 6v6
    const morph = computePitchMorphState(
      {
        enabled: true,
        fromFormat: '11v11',
        toFormat: '6v6',
        startRatio: 0.1,
        endRatio: 0.6,
      },
      0.55
    );
    expect(morph.active).toBe(true);
    expect(morph.morphT).toBeGreaterThan(0.8);
  });
});
