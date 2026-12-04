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
  getAlgorithmicRole,
  getEpisodeStatus,
  markEpisodePublished,
  polishMasterSeriesEpisode,
  rewriteLegacyIdeasBatch,
  toBroadcastTacticalArabic,
} from './masterSeries100';
import { FORBIDDEN_AI_CLICHES, countArabicWords } from './scriptCopywriter';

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
