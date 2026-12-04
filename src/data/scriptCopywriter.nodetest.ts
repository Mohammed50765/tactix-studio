import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEMES,
  applyDualThemeBrandDefaults,
  isMaydanGoldTheme,
  resolveDualThemeMode,
} from '../engine/themes';
import { stripTemplateBrackets } from '../engine/textLayout';
import { computeKineticWordTimings } from '../engine/vfx/kineticCaptions';
import {
  FORBIDDEN_AI_CLICHES,
  IDEA_VAULT_BLUEPRINTS,
  PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT,
  buildProjectFromIdeaBlueprint,
  countArabicWords,
  enforceShortHeadline,
  ensureBroadcastNarrationLength,
  sanitizeDocumentaryCopy,
} from './ideaVault';

test('pro-copywriting system prompt and cliché sanitizer remove all robotic AI intros and {{}} brackets', () => {
  assert.ok(PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT.includes('بين الخطوط'));
  assert.ok(PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT.includes('النقطة العمياء'));
  const cleaned = sanitizeDocumentaryCopy('أهلاً بكم في ميدان، اليوم سنتحدث عن {{سحب الرقيب}} في النقطة العمياء');
  assert.ok(!cleaned.includes('أهلاً بكم في ميدان'));
  assert.ok(!cleaned.includes('اليوم سنتحدث عن'));
  assert.ok(!cleaned.includes('{{') && !cleaned.includes('}}'));
  assert.equal(
    enforceShortHeadline('خدعة الجسد لصانع الألعاب قبل الاستلام في الزحام', 'فخ المراقبة', 4),
    'خدعة الجسد لصانع'
  );
  const narration = ensureBroadcastNarrationLength('سحب الرقيب يفتح الممر.', 'استلم بالوقفة النصف مفتوحة بين الخطوط.');
  const wordCount = countArabicWords(narration);
  assert.ok(wordCount >= 10 && wordCount <= 22);
});

test('all 60 Idea Vault blueprints generate strict 4-beat (25s-35s, 55-75w) reels with coupled storyTeaser and zero {{}} artifacts', () => {
  assert.equal(IDEA_VAULT_BLUEPRINTS.length, 60);
  for (const idea of IDEA_VAULT_BLUEPRINTS) {
    const project = buildProjectFromIdeaBlueprint(idea);
    assert.equal(project.scenes.length, 4, `Expected 4 beats for ${idea.id}`);
    assert.deepEqual(
      project.scenes.map((s) => s.beatRole),
      ['hook', 'mistake', 'fix', 'cta']
    );
    assert.equal(project.themeId, 'maydan-gold');
    assert.equal(project.brand.brandNameAr, 'ميدان');
    assert.equal(project.brand.brandNameEn, 'MAYDAN • 6v6');
    assert.equal(project.brand.igHandle, '@maydan.6v6');

    const totalMs = project.scenes.reduce((acc, s) => acc + s.durationMs, 0);
    assert.ok(totalMs >= 25000 && totalMs <= 35000, `Expected 25s-35s, got ${totalMs}ms for ${idea.id}`);

    const totalWords = project.scenes.reduce((acc, s) => acc + countArabicWords(s.narrationText), 0);
    assert.ok(
      totalWords >= 55 && totalWords <= 75,
      `Expected 55-75 total words, got ${totalWords} for ${idea.id}`
    );

    for (const sc of project.scenes) {
      assert.ok(!sc.title.includes('{{') && !sc.title.includes('}}'), `Scene title "${sc.title}" must not contain {{ or }}`);
      assert.ok(!sc.narrationText.includes('{{') && !sc.narrationText.includes('}}'));
      const titleWords = sc.title.trim().split(/\s+/).filter(Boolean);
      assert.ok(titleWords.length >= 2 && titleWords.length <= 5, `Title "${sc.title}" must be 2-5 words`);
      for (const cliche of FORBIDDEN_AI_CLICHES) {
        assert.ok(!sc.narrationText.includes(cliche));
      }
    }

    assert.ok(project.launchPack?.storyTeaser, `Missing storyTeaser for ${idea.id}`);
    assert.ok(countArabicWords(project.launchPack.storyTeaser.storyHookTitle) <= 5);
    assert.ok(project.launchPack.storyTeaser.pollQuestion.length > 5);
    assert.ok(project.launchPack.storyTeaser.viralCommentCTA.length > 5);
  }
});

test('dual-theme specification for maydan-gold vs tactix-classic and brand defaults', () => {
  const maydan = THEMES['maydan-gold'];
  assert.equal(maydan.stageBg, '#090B10');
  assert.equal(maydan.accent, '#FACC15');
  assert.equal(maydan.accentSecondary, '#EAB308');
  assert.equal(maydan.pitchLine2D, 'rgba(250, 204, 21, 0.18)');
  assert.equal(maydan.opponentFill, '#11151C');
  assert.equal(maydan.opponentStroke, '#94A3B8');
  assert.equal(maydan.danger, '#F43F5E');
  assert.equal(maydan.success, '#10B981');

  const classic = THEMES['tactix-classic'];
  assert.equal(classic.stageBg, '#0B0D0C');
  assert.equal(classic.accent, '#C9F73A');

  assert.equal(isMaydanGoldTheme('maydan-gold'), true);
  assert.equal(isMaydanGoldTheme('obsidian_gold'), true);
  assert.equal(isMaydanGoldTheme('tactix-classic'), false);
  assert.equal(isMaydanGoldTheme('volt'), false);
  assert.equal(resolveDualThemeMode('maydan-gold'), 'maydan-gold');
  assert.equal(resolveDualThemeMode('tactix-classic'), 'tactix-classic');

  const maydanBrand = applyDualThemeBrandDefaults(
    {
      brandNameAr: 'خُطّة',
      brandNameEn: 'TACTIX',
      igHandle: '@tactix.football',
      promoCtaText: 'احفظ البوست وشاركه مع فريقك',
      showPromoOutro: true,
    },
    'maydan-gold'
  );
  assert.equal(maydanBrand.brandNameAr, 'ميدان');
  assert.equal(maydanBrand.brandNameEn, 'MAYDAN • 6v6');
  assert.equal(maydanBrand.igHandle, '@maydan.6v6');
  assert.equal(maydanBrand.showMaydanPlug, false);
  assert.equal(maydanBrand.promoCtaText, 'احفظ البوست وشاركه مع فريقك');

  const maydanBrandWithPlug = applyDualThemeBrandDefaults(
    { ...maydanBrand, showMaydanPlug: true },
    'maydan-gold'
  );
  assert.equal(maydanBrandWithPlug.showMaydanPlug, true);

  const classicBrand = applyDualThemeBrandDefaults(maydanBrand, 'tactix-classic');
  assert.equal(classicBrand.brandNameAr, 'خُطّة');
  assert.equal(classicBrand.brandNameEn, 'TACTIX');
  assert.equal(classicBrand.igHandle, '@tactix.football');

  // Strip template brackets in textLayout and kineticCaptions
  assert.equal(stripTemplateBrackets('{{خطأ صانع الألعاب}}'), 'خطأ صانع الألعاب');
  const timings = computeKineticWordTimings('{{سحب}} الرقيب {{بين}} الخطوط');
  assert.deepEqual(
    timings.map((t) => t.word),
    ['سحب', 'الرقيب', 'بين', 'الخطوط']
  );
});
