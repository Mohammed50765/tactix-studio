import assert from 'node:assert/strict';
import test from 'node:test';
import type { BrandPack, IdeaRecord, ProductionPackage18 } from './types';
import { buildPublishingKit, formatPublishingKitMarkdown } from './publishingKit';

const brand = {
  handle: '@maydan.tactics',
  taglineAr: 'تحليل تكتيكي واضح',
  taglineEn: 'Clear tactical breakdowns',
} as BrandPack;

function createIdea(withProduction = true): IdeaRecord {
  const production = withProduction
    ? ({
        title: 'الرجل الثالث',
        selectedHook: 'مو كل تمريرة للأمام هي الحل',
        fullVoiceoverScript: ['راقب تحرك اللاعب الثالث.', 'هو من يفتح خط التمرير.'].join(String.fromCharCode(10)),
        totalDurationSec: 8,
        targetAudienceAndPitch: 'للاعبين الذين يريدون قراءة الملعب أسرع.',
        thumbnailConcept: { headline: 'سر الرجل الثالث', visualComposition: 'لقطة ملعب' },
        captionAndHashtags: {
          caption: 'راقب اللاعب الثالث قبل وصول الكرة.',
          hashtags: ['#تكتيك', '#تكتيك', ' #كرة_قدم '],
        },
        debateQuestion5050: 'هل كنت ستلعبها من لمسة؟',
        finalRevealAndSaveRule: { ruleLine1: 'امسح الملعب قبل الاستلام.', ruleLine2: 'ثم تحرك خلف كتف المدافع.' },
        scenes: [
          {
            id: 'scene-1',
            phaseLabel: 'الافتتاح',
            phaseLabelEn: 'Opening',
            startSec: 0,
            endSec: 3,
            endSecEn: 3,
            voiceLine: 'راقب تحرك اللاعب الثالث.',
            voiceLineEn: 'Watch the third-man movement.',
            onScreenText: 'الرجل الثالث',
            onScreenTextEn: 'Third man',
          },
          {
            id: 'scene-2',
            phaseLabel: 'الحل',
            phaseLabelEn: 'Solution',
            startSec: 3,
            endSec: 8,
            endSecEn: 8,
            voiceLine: 'تحرك خلف كتف المدافع.',
            voiceLineEn: 'Move behind the defender.',
            onScreenText: 'تحرك بالتوقيت الصحيح',
            onScreenTextEn: 'Time the run',
          },
        ],
        en: {
          title: 'The Third-Man Run',
          selectedHook: 'The best pass is not always forward.',
          fullVoiceoverScript: ['Watch the third man.', 'He opens the passing lane.'].join(String.fromCharCode(10)),
          targetAudienceAndPitch: 'For players learning to scan before receiving.',
          captionAndHashtags: {
            caption: 'Watch the third player before the ball arrives.',
            hashtags: ['#7v7', '7v7', '#FootballTactics'],
          },
          debateQuestion5050: 'Would you play this first-time?',
          finalRevealAndSaveRule: { ruleLine1: 'Scan before receiving.', ruleLine2: 'Then attack the defender’s blind side.' },
        },
      } as unknown as ProductionPackage18)
    : null;

  return {
    id: 'idea-1',
    serialNumber: 1,
    title: 'الرجل الثالث',
    pitchFormat: '7v7',
    hookPreview: 'راقب اللاعب الثالث.',
    problemSummary: 'اللاعب يراقب الكرة فقط.',
    tacticalSolution: 'امسح الملعب وتحرك خلف كتف المدافع.',
    production,
  } as unknown as IdeaRecord;
}

test('Arabic publishing kit preserves the production script, scene order, and unique hashtags', () => {
  const kit = buildPublishingKit(createIdea(), 'ar', brand);

  assert.equal(kit.language, 'ar');
  assert.equal(kit.hook, 'مو كل تمريرة للأمام هي الحل');
  assert.equal(kit.sceneCount, 2);
  assert.deepEqual(kit.scenes.map((scene) => scene.id), ['scene-1', 'scene-2']);
  assert.deepEqual(kit.hashtags, ['#تكتيك', '#كرة_قدم']);
  assert.ok(kit.caption.includes('هل كنت ستلعبها من لمسة؟'));
  assert.ok(kit.voiceoverScript.includes('هو من يفتح خط التمرير.'));
  assert.equal(kit.audit.score, 100);
  assert.equal(kit.audit.complete, true);
});

test('English publishing kit uses the English production channel and normalizes tags', () => {
  const kit = buildPublishingKit(createIdea(), 'en', brand);

  assert.equal(kit.title, 'The Third-Man Run');
  assert.equal(kit.coverTitle, 'The Third-Man Run');
  assert.equal(kit.hook, 'The best pass is not always forward.');
  assert.equal(kit.voiceoverScript, ['Watch the third man.', 'He opens the passing lane.'].join(String.fromCharCode(10)));
  assert.deepEqual(kit.hashtags, ['#7v7', '#FootballTactics']);
  assert.equal(kit.pinnedComment, 'Would you play this first-time?');
  assert.ok(kit.finalRule.includes('Scan before receiving.'));
  assert.equal(kit.audit.score, 100);
  assert.equal(kit.audit.complete, true);
});

test('idea without a production package still produces a safe draft kit', () => {
  const kit = buildPublishingKit(createIdea(false), 'ar', brand);

  assert.equal(kit.durationSec, null);
  assert.equal(kit.sceneCount, 0);
  assert.ok(kit.voiceoverScript.includes('اللاعب يراقب الكرة فقط.'));
  assert.deepEqual(kit.hashtags, ['#كرة_سباعية', '#تكتيك_سباعي', '#كرة_القدم']);
  assert.ok(kit.caption.includes('أي قرار كنت ستختار؟'));
  assert.equal(kit.audit.complete, false);
  assert.ok(kit.audit.checks.some((check) => check.id === 'scenes' && !check.ready));
});

test('English draft without an English production pack does not leak Arabic captions or hashtags', () => {
  const idea = createIdea(false);
  idea.en = {
    title: 'The Third-Man Run',
    hookPreview: 'Watch the third man.',
    problemSummary: 'The player watches only the ball.',
    tacticalSolution: 'Scan and move behind the defender.',
  } as IdeaRecord['en'];

  const kit = buildPublishingKit(idea, 'en', brand);

  assert.equal(kit.title, 'The Third-Man Run');
  assert.equal(kit.voiceoverScript, [
    'Watch the third man.',
    'The player watches only the ball.',
    'Scan and move behind the defender.',
  ].join(String.fromCharCode(10)));
  assert.ok(kit.caption.includes('The player watches only the ball.'));
  assert.ok(!kit.caption.includes('اللاعب'));
  assert.ok(kit.hashtags.every((tag) => /^[#a-zA-Z0-9_]+$/.test(tag)));
  assert.equal(kit.finalRule, 'Scan and move behind the defender.');
  assert.equal(kit.audit.complete, false);
});

test('Arabic publishing kit keeps Arabic title and hook when English idea metadata is also present', () => {
  const idea = createIdea(true);
  idea.en = {
    title: 'The Third-Man Run',
    hookPreview: 'Watch the third man.',
    problemSummary: 'The player watches only the ball.',
    tacticalSolution: 'Scan and move behind the defender.',
  } as IdeaRecord['en'];

  const kit = buildPublishingKit(idea, 'ar', brand);

  assert.equal(kit.title, 'الرجل الثالث');
  assert.equal(kit.hook, 'مو كل تمريرة للأمام هي الحل');
  assert.ok(!kit.caption.includes('Watch the third man.'));
});

test('English draft does not fill missing English fields with Arabic summary values', () => {
  const idea = createIdea(false);
  idea.en = {
    title: 'The Third-Man Run',
    hookPreview: 'Watch the third man.',
  } as IdeaRecord['en'];

  const kit = buildPublishingKit(idea, 'en', brand);

  assert.equal(kit.title, 'The Third-Man Run');
  assert.equal(kit.hook, 'Watch the third man.');
  assert.equal(kit.voiceoverScript, 'Watch the third man.');
  assert.equal(kit.audiencePitch, '');
  assert.ok(!kit.caption.includes('اللاعب'));
  assert.ok(!kit.caption.includes('امسح الملعب'));
});

test('English scene rundown uses English beat boundaries instead of Arabic scene starts', () => {
  const idea = createIdea(true);
  idea.production!.scenes[0]!.endSecEn = 2.5;
  idea.production!.scenes[1]!.endSecEn = 5;

  const kit = buildPublishingKit(idea, 'en', brand);

  assert.equal(kit.scenes[0]!.startSec, 0);
  assert.equal(kit.scenes[0]!.endSec, 2.5);
  assert.equal(kit.scenes[1]!.startSec, 2.5);
  assert.equal(kit.scenes[1]!.endSec, 5);
  assert.equal(kit.durationSec, 5);
  assert.equal(kit.audit.checks.find((check) => check.id === 'timeline')?.ready, true);
});

test('English scene rundown omits untranslated Arabic fields and fails its localized audit', () => {
  const idea = createIdea(true);
  const scene = idea.production!.scenes[0]!;
  scene.phaseLabelEn = '';
  scene.voiceLineEn = '';
  scene.onScreenTextEn = '';

  const kit = buildPublishingKit(idea, 'en', brand);

  assert.equal(kit.scenes[0]!.phase, '');
  assert.equal(kit.scenes[0]!.narration, '');
  assert.equal(kit.scenes[0]!.onScreenText, '');
  assert.equal(kit.audit.checks.find((check) => check.id === 'scene-labels')?.ready, false);
  assert.equal(kit.audit.checks.find((check) => check.id === 'scene-narration')?.ready, false);
  assert.equal(kit.audit.checks.find((check) => check.id === 'scene-captions')?.ready, false);
  assert.equal(kit.audit.complete, false);
});

test('publishing audit rejects invalid or non-contiguous scene timings', () => {
  const idea = createIdea(true);
  idea.production!.scenes[1]!.endSec = 2;

  const kit = buildPublishingKit(idea, 'ar', brand);

  assert.equal(kit.audit.checks.find((check) => check.id === 'timeline')?.ready, false);
  assert.equal(kit.audit.complete, false);
});

test('publishing audit requires the opening scene to start at zero', () => {
  const idea = createIdea(true);
  idea.production!.scenes[0]!.startSec = 0.5;

  const kit = buildPublishingKit(idea, 'ar', brand);

  assert.equal(kit.audit.checks.find((check) => check.id === 'timeline')?.ready, false);
  assert.equal(kit.audit.complete, false);
});

test('Arabic draft fallback joins short idea fields with actual line breaks', () => {
  const kit = buildPublishingKit(createIdea(false), 'ar', brand);

  assert.equal(kit.voiceoverScript, [
    'راقب اللاعب الثالث.',
    'اللاعب يراقب الكرة فقط.',
    'امسح الملعب وتحرك خلف كتف المدافع.',
  ].join(String.fromCharCode(10)));
});

test('Markdown download contains the publishing copy and a manual pre-publish checklist', () => {
  const markdown = formatPublishingKitMarkdown(buildPublishingKit(createIdea(), 'ar', brand));

  assert.ok(markdown.includes('# MAYDAN — Publishing Kit'));
  assert.ok(markdown.includes('## Instagram Caption'));
  assert.ok(markdown.includes('## Production Rundown'));
  assert.ok(markdown.includes('## Publishing Completeness'));
  assert.ok(markdown.includes('- 100% complete (13/13)'));
  assert.ok(markdown.includes('- [x] الافتتاحية جاهزة'));
  assert.ok(markdown.includes('- [ ] Review the final 9:16 render'));
  assert.ok(markdown.includes('### 1. الافتتاح (0.0–3.0s)'));
});
