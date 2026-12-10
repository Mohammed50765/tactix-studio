import test from 'node:test';
import assert from 'node:assert/strict';
import { ReelProjectSchema } from '../schema/projectSchema';
import { IDEA_VAULT_BLUEPRINTS } from './ideaVault';
import {
  ALGORITHMIC_ROLE_META,
  DAILY_PUBLISH_TIME_AR,
  MASTER_SERIES_100,
  SEASONS_META,
  buildEpisodeScriptPack,
  buildMasterSeriesReelProject,
  createDefaultMasterSeriesState,
  extractTacticalSubheadline,
  getAlgorithmicRole,
  getEpisodeStatus,
  markEpisodePublished,
  polishMasterSeriesEpisode,
  rewriteLegacyIdeasBatch,
  sanitizeMasterSeriesProjectOverlays,
  toBroadcastTacticalArabic,
} from './masterSeries100';
import { FORBIDDEN_AI_CLICHES, countArabicWords } from './scriptCopywriter';
import {
  INTERNAL_ALGORITHMIC_ROLE_LABELS,
  deduplicateConsecutiveWords,
  formatRtlCanvasText,
  sanitizeCanvasSubtitle,
  sanitizeSeriesBadgeForCanvas,
} from '../engine/textLayout';
import {
  computeKineticWordTimings,
  groupWordsIntoKineticChunks,
  isDanglingCaptionEndWord,
  layoutKineticChunkLines,
} from '../engine/vfx/kineticCaptions';

const BANNED_REGIONAL_SLANG = [
  /(^|[\s،,:.\-—؟!])مو(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])دايم(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])ليش(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])شلون(?=$|[\s،,:.\-—؟!])/,
  /حجز السداسي|حجزكم|حجزك/,
  /(^|[\s،,:.\-—؟!])بيخسر(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])وين(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])إنت(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])وش(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])مين(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])شو(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])ساوى(?=$|[\s،,:.\-—؟!])/,
  /(^|[\s،,:.\-—؟!])اللي(?=$|[\s،,:.\-—؟!])/,
  /فيفا|fifa/i,
];

test('100-Episode Master Encyclopedia has exact 100 episodes across 4 seasons of 25 and exact default status', () => {
  assert.equal(MASTER_SERIES_100.length, 100);
  assert.equal(SEASONS_META.length, 4);

  for (const season of SEASONS_META) {
    const eps = MASTER_SERIES_100.filter((e) => e.season === season.id);
    assert.equal(eps.length, 25, `Season ${season.id} must have 25 episodes`);
  }

  // Spot-check boundary & verbatim titles
  assert.equal(MASTER_SERIES_100[0]!.code, '01/100');
  assert.equal(MASTER_SERIES_100[0]!.title, 'الأساس التكتيكي والتشكيلة المثالية للسداسي');
  assert.equal(MASTER_SERIES_100[1]!.code, '02/100');
  assert.equal(MASTER_SERIES_100[1]!.title, 'فخ الضغط المزدوج: كيف تمنح خصمك هدفاً مجانياً؟');
  assert.equal(MASTER_SERIES_100[24]!.title, 'التفوق العددي الوهمي: كيف تلعب 6 ضد 6 وتبدو كأنك 8؟');
  assert.equal(MASTER_SERIES_100[25]!.title, 'صدمة الهدف المبكر: خطة الدقيقتين لامتصاص اندفاع الخصم');
  assert.equal(MASTER_SERIES_100[50]!.title, 'إدارة آخر 5 دقائق: كيف تُغلق المباراة وتحافظ على تقدمك؟');
  assert.equal(MASTER_SERIES_100[75]!.title, 'خطة الريمونتادا: كيف تعود للمباراة بعد التأخر بثلاثة أهداف؟');
  assert.equal(
    MASTER_SERIES_100[99]!.title,
    'شفرة الفريق الذي لا يُهزم: القواعد الخمس الذهبية لموسوعة ميدان'
  );
  assert.equal(MASTER_SERIES_100[99]!.code, '100/100');
  assert.equal(MASTER_SERIES_100[99]!.scheduleTimeLabel, DAILY_PUBLISH_TIME_AR);

  // Default state: Episode 01 published, Episode 02 active, 03..100 locked
  const state = createDefaultMasterSeriesState();
  assert.equal(getEpisodeStatus(state, 1), 'published');
  assert.equal(getEpisodeStatus(state, 2), 'active');
  assert.equal(getEpisodeStatus(state, 3), 'locked');
  assert.equal(getEpisodeStatus(state, 100), 'locked');
});

test('deterministic algorithmic role assignment matches specification across all 100 episodes', () => {
  for (const ep of MASTER_SERIES_100) {
    const n = ep.number;
    if (n === 1) {
      assert.equal(ep.role, 'foundation');
      assert.equal(ALGORITHMIC_ROLE_META[ep.role].labelAr, 'التأسيس');
    } else if (n === 100) {
      assert.equal(ep.role, 'finale');
      assert.equal(ALGORITHMIC_ROLE_META[ep.role].labelAr, 'ختام الموسوعة');
    } else if (n % 5 === 2) {
      assert.equal(ep.role, 'shares');
      assert.equal(ALGORITHMIC_ROLE_META[ep.role].labelAr, 'مشاركات');
    } else if (n % 5 === 3) {
      assert.equal(ep.role, 'saves');
      assert.equal(ALGORITHMIC_ROLE_META[ep.role].labelAr, 'حفظ');
    } else if (n % 5 === 4) {
      assert.equal(ep.role, 'debate');
      assert.equal(ALGORITHMIC_ROLE_META[ep.role].labelAr, 'تعليقات وجدل');
    } else if (n % 5 === 0) {
      assert.equal(ep.role, 'authority');
      assert.equal(ALGORITHMIC_ROLE_META[ep.role].labelAr, 'هيبة واحتفاظ');
    } else {
      assert.equal(ep.role, 'crisis_fix');
      assert.equal(ALGORITHMIC_ROLE_META[ep.role].labelAr, 'حل أزمة + تحويل');
    }
    assert.equal(getAlgorithmicRole(n), ep.role);
  }

  // Maydan organizer cue must be active on crisis_fix episodes and specifically 21, 51, 81, 96, 100
  for (const num of [6, 11, 21, 51, 81, 96, 100]) {
    const ep = MASTER_SERIES_100[num - 1]!;
    assert.equal(ep.hasMaydanOrganizerCue, true, `Episode ${num} must include Maydan organizer cue`);
  }
});

test('all 100 episodes generate valid 4-beat 25s-35s ReelProjects with 55-75 Broadcast Arabic words, 4-part captions, and zero slang/FIFA', () => {
  for (const ep of MASTER_SERIES_100) {
    const project = buildMasterSeriesReelProject(ep);
    const parsed = ReelProjectSchema.safeParse(project);
    assert.equal(parsed.success, true, `Schema failed for episode ${ep.number}`);

    assert.equal(project.scenes.length, 4);
    assert.deepEqual(
      project.scenes.map((s) => s.beatRole),
      ['hook', 'mistake', 'fix', 'cta']
    );
    assert.equal(project.brand.seriesTag, ep.badgeLabel);

    const totalMs = project.scenes.reduce((acc, s) => acc + s.durationMs, 0);
    assert.ok(totalMs >= 25000 && totalMs <= 35000, `Duration ${totalMs}ms out of bounds for ep ${ep.number}`);

    const totalWords = project.scenes.reduce((acc, s) => acc + countArabicWords(s.narrationText), 0);
    assert.ok(
      totalWords >= 55 && totalWords <= 75,
      `Word count ${totalWords} out of bounds [55..75] for ep ${ep.number}`
    );

    // Frame-0 motion on Beat 1
    assert.ok(project.scenes[0]!.events.some((ev) => ev.startRatio === 0));

    // Check 4-part Arabic caption
    const caption = project.launchPack?.seoCaption ?? '';
    assert.ok(caption.includes(ep.badgeLabel), `Caption missing series badge for ep ${ep.number}`);
    assert.ok(
      caption.includes('أرسلها لزملائك قبل المباراة القادمة'),
      `Caption missing share cue for ep ${ep.number}`
    );
    const hashtags = caption.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    assert.ok(
      hashtags.length >= 5 && hashtags.length <= 7,
      `Expected 5-7 hashtags, got ${hashtags.length} for ep ${ep.number}`
    );

    // Subtle Maydan organizer cue for crisis_fix and key episodes
    if (ep.hasMaydanOrganizerCue) {
      assert.ok(
        caption.includes('ميدان') && project.brand.showMaydanPlug === true,
        `Missing Maydan organizer cue on ep ${ep.number}`
      );
    }

    // Coupled StoryTeaser
    const st = project.launchPack?.storyTeaser;
    assert.ok(st, `Missing storyTeaser on ep ${ep.number}`);
    assert.ok(countArabicWords(st.storyHookTitle) <= 5);
    assert.ok(st.pollQuestion.length > 5);
    assert.ok(st.pollOption1.length > 2);
    assert.ok(st.pollOption2.length > 2);
    assert.ok(st.viralCommentCTA.length > 5);

    // Broadcast Arabic purity: zero banned clichés, zero regional slang, zero FIFA
    const combinedText = [
      project.name,
      caption,
      st.storyHookTitle,
      st.pollQuestion,
      st.viralCommentCTA,
      ...project.scenes.map((s) => `${s.title} ${s.narrationText}`),
    ].join(' ');

    for (const cliche of FORBIDDEN_AI_CLICHES) {
      assert.ok(!combinedText.includes(cliche), `Forbidden cliche "${cliche}" found in ep ${ep.number}`);
    }
    for (const slangRegex of BANNED_REGIONAL_SLANG) {
      assert.ok(
        !slangRegex.test(combinedText),
        `Regional slang / forbidden term ${slangRegex} found in ep ${ep.number}`
      );
    }
  }
});

test('markEpisodePublished unlocks next episode sequentially and polish regenerates distinct Broadcast Arabic angle', async () => {
  const initial = createDefaultMasterSeriesState();
  const afterEp2 = markEpisodePublished(initial, 2);
  assert.deepEqual(afterEp2.publishedNumbers, [1, 2]);
  assert.equal(afterEp2.activeEpisodeNumber, 3);
  assert.equal(getEpisodeStatus(afterEp2, 2), 'published');
  assert.equal(getEpisodeStatus(afterEp2, 3), 'active');
  assert.equal(getEpisodeStatus(afterEp2, 4), 'locked');

  const ep2 = MASTER_SERIES_100[1]!;
  const basePack = buildEpisodeScriptPack(ep2, 0);
  const { pack: polishedPack, usedAi } = await polishMasterSeriesEpisode(ep2, 1, '');
  assert.equal(usedAi, false);
  assert.notEqual(polishedPack.hookNarration, basePack.hookNarration);
  assert.notEqual(polishedPack.angleLabel, basePack.angleLabel);
});

test('Batch Pro Tactical Rewriter strips regional slang and enriches legacy ideas with 4-signal hooks, captions, and Story polls', () => {
  const cleaned = toBroadcastTacticalArabic(
    'أهلاً بكم في ميدان، ليش صاحبك اللي دايم بيخسر الكرة في حجز السداسي مو فاهم التمركز؟ وش قرارك؟'
  );
  assert.ok(!cleaned.includes('أهلاً بكم'));
  assert.ok(!cleaned.includes('ليش'));
  assert.ok(!cleaned.includes('اللي'));
  assert.ok(!cleaned.includes('بيخسر'));
  assert.ok(!cleaned.includes('حجز السداسي'));
  assert.ok(!cleaned.includes('وش'));
  assert.ok(cleaned.includes('لماذا'));
  assert.ok(cleaned.includes('مباراة السداسي'));

  const legacyCustom = [
    {
      ...IDEA_VAULT_BLUEPRINTS[0]!,
      id: 'legacy-slang-1',
      title: 'ليش فريقك بيخسر في حجز السداسي؟',
      promptSeed: 'صاحبك اللي دايم يركض عشوائي مو عارف وين يوقف',
      hookOptions: {
        shock: 'شلون تخسر الكرة قبل ما تستلمها بحجزكم؟',
        curiosity: 'مين اللاعب اللي يدمر الهجمة؟',
        challenge: 'شو ساوى رقم 10 هنا؟',
      },
      pinnedComment: 'وش قرارك لو كنت مكانه؟',
      storyTeaser: undefined,
    },
  ];

  const batchResult = rewriteLegacyIdeasBatch(legacyCustom, IDEA_VAULT_BLUEPRINTS);
  assert.equal(batchResult.customUpgradedCount, 1);
  assert.equal(batchResult.legacyVaultUpgradedCount, 60);
  assert.equal(batchResult.totalUpgradedCount, 61);

  const upgraded = batchResult.upgradedCustomIdeas[0]!;
  assert.ok(!upgraded.title.includes('ليش'));
  assert.ok(!upgraded.title.includes('حجز السداسي'));
  assert.ok(!upgraded.hookOptions.shock.includes('شلون'));
  assert.ok(upgraded.seoCaption.includes('أرسلها لزملائك قبل المباراة القادمة'));
  assert.ok(upgraded.storyTeaser?.storyHookTitle);
  assert.ok(upgraded.storyTeaser?.pollQuestion);
  assert.ok(upgraded.storyTeaser?.pollOption1);
  assert.ok(upgraded.storyTeaser?.pollOption2);
  assert.ok(upgraded.storyTeaser?.viralCommentCTA);
});

test('Canvas text fixes: zero internal algorithmic role tags, zero duplicate first words, and zero mid-sentence pitch caption cutoffs across Episode 02 & all 100 episodes', () => {
  // 1. Episode 02 explicit checks across all 3 polish variants
  const ep2 = MASTER_SERIES_100[1]!;
  for (const variant of [0, 1, 2]) {
    const project = buildMasterSeriesReelProject(ep2, { variantIndex: variant });
    const scene1 = project.scenes[0]!;

    // Must never duplicate first word ("فخ فخ الضغط المزدوج" -> "فخ الضغط المزدوج")
    assert.equal(scene1.title, variant === 2 ? 'كسر فخ الضغط المزدوج' : 'فخ الضغط المزدوج');
    assert.ok(!scene1.title.includes('فخ فخ'), `Duplicate prefix found in Ep 02 variant ${variant}`);

    // Top-corner series badge is strictly "الحلقة 02 / 100"
    assert.equal(project.brand.seriesTag, 'الحلقة 02 / 100');
    assert.equal(sanitizeSeriesBadgeForCanvas('الحلقة 02 / 100 • مشاركات'), 'الحلقة 02 / 100');

    // Scene 1 subtitle must be strictly tactical (real tactical sub-headline) — zero internal role tags
    assert.equal(scene1.subtitle, 'كيف تمنح خصمك هدفاً مجانياً؟');
    assert.ok(!scene1.subtitle?.includes('مشاركات'));
    assert.ok(!scene1.subtitle?.includes('الحلقة 02 / 100'));

    // Kinetic caption chunks must NEVER cut off mid-sentence like "هل تفقد السيطرة بسبب"
    const timings = computeKineticWordTimings(scene1.narrationText);
    const chunks = groupWordsIntoKineticChunks(timings, 7);
    assert.ok(chunks.length >= 1);
    for (const chunk of chunks) {
      const chunkText = chunk.words.map((w) => w.word).join(' ');
      assert.notEqual(chunkText, 'هل تفقد السيطرة بسبب');
      const lastWord = chunk.words[chunk.words.length - 1]!.word;
      assert.equal(
        isDanglingCaptionEndWord(lastWord),
        false,
        `Caption chunk ended on dangling word "${lastWord}" in "${chunkText}"`
      );
    }
  }

  // Variant 1 question stays 100% complete in Chunk 0 and wraps into 2 balanced centered lines
  const ep2Variant1 = buildMasterSeriesReelProject(ep2, { variantIndex: 1 });
  const v1Chunks = groupWordsIntoKineticChunks(
    computeKineticWordTimings(ep2Variant1.scenes[0]!.narrationText),
    7
  );
  assert.equal(
    v1Chunks[0]!.words.map((w) => w.word).join(' '),
    'هل تفقد السيطرة بسبب فخ الضغط المزدوج؟'
  );
  const twoLineSplit = layoutKineticChunkLines([90, 120, 140, 110, 75, 135, 155], 540, 15);
  assert.equal(twoLineSplit.length, 2);
  assert.equal(twoLineSplit[0]!.length + twoLineSplit[1]!.length, 7);

  // 2. Deduplication & sanitization helpers heal stale saved Episode 02 projects
  assert.equal(deduplicateConsecutiveWords('فخ فخ الضغط المزدوج'), 'فخ الضغط المزدوج');
  assert.equal(deduplicateConsecutiveWords('سرّ سرّ اللمسة الأولى'), 'سرّ اللمسة الأولى');
  assert.equal(formatRtlCanvasText('فخ فخ الضغط المزدوج'), 'فخ الضغط المزدوج');
  assert.equal(sanitizeCanvasSubtitle('الحلقة 02 / 100 • مشاركات'), '');
  assert.equal(sanitizeCanvasSubtitle('الحلقة 06 / 100 • حل أزمة + تحويل'), '');
  assert.equal(sanitizeCanvasSubtitle('كيف تمنح خصمك هدفاً مجانياً؟'), 'كيف تمنح خصمك هدفاً مجانياً؟');

  const staleEp2 = buildMasterSeriesReelProject(ep2, { variantIndex: 1 });
  staleEp2.scenes[0]!.title = 'فخ فخ الضغط المزدوج';
  staleEp2.scenes[0]!.subtitle = 'الحلقة 02 / 100 • مشاركات';
  staleEp2.brand.seriesTag = 'الحلقة 02 / 100 • مشاركات';
  const healed = sanitizeMasterSeriesProjectOverlays(staleEp2);
  assert.equal(healed.scenes[0]!.title, 'فخ الضغط المزدوج');
  assert.equal(healed.scenes[0]!.subtitle, 'كيف تمنح خصمك هدفاً مجانياً؟');
  assert.equal(healed.brand.seriesTag, 'الحلقة 02 / 100');

  // 3. Verify across ALL 100 episodes and all 3 variants: zero consecutive duplicate words & zero role tags on Canvas
  const consecutiveDupRe = /(?:^|\s)([\u0600-\u06FF]+)\s+\1(?=\s|$)/;
  for (const ep of MASTER_SERIES_100) {
    assert.ok(extractTacticalSubheadline(ep.title).length >= 6);
    for (const variant of [0, 1, 2]) {
      const proj = buildMasterSeriesReelProject(ep, { variantIndex: variant });
      assert.equal(proj.brand.seriesTag, ep.badgeLabel);
      for (const scene of proj.scenes) {
        assert.ok(
          !consecutiveDupRe.test(scene.title.replace(/[\u064B-\u065F\u0670]/g, '')),
          `Consecutive duplicate word in ep ${ep.number} v${variant} title: "${scene.title}"`
        );
        const sub = scene.subtitle ?? '';
        for (const roleLabel of INTERNAL_ALGORITHMIC_ROLE_LABELS) {
          assert.ok(
            !sub.includes(`• ${roleLabel}`) && sub.trim() !== roleLabel,
            `Internal role tag "${roleLabel}" leaked into ep ${ep.number} subtitle: "${sub}"`
          );
        }
      }
    }
  }
});
