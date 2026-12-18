import type { BrandPack, IdeaRecord, ReelLanguage } from './types';

export interface PublishingScene {
  id: string;
  index: number;
  phase: string;
  startSec: number;
  endSec: number;
  narration: string;
  onScreenText: string;
}

export interface PublishingAuditCheck {
  id: string;
  ready: boolean;
  labelAr: string;
  labelEn: string;
}

export interface PublishingAudit {
  score: number;
  readyCount: number;
  totalCount: number;
  complete: boolean;
  checks: PublishingAuditCheck[];
}

export interface PublishingKit {
  language: ReelLanguage;
  title: string;
  pitchFormat: IdeaRecord['pitchFormat'];
  durationSec: number | null;
  sceneCount: number;
  hook: string;
  coverTitle: string;
  audiencePitch: string;
  voiceoverScript: string;
  caption: string;
  hashtags: string[];
  pinnedComment: string;
  finalRule: string;
  brandHandle: string;
  brandTagline: string;
  scenes: PublishingScene[];
  audit: PublishingAudit;
}

const DEFAULT_TAGS: Record<ReelLanguage, Record<IdeaRecord['pitchFormat'], string[]>> = {
  ar: {
    '5v5': ['#كرة_خماسية', '#تكتيك_خماسي', '#كرة_القدم'],
    '6v6': ['#كرة_سداسية', '#تكتيك_السداسي', '#كرة_القدم'],
    '7v7': ['#كرة_سباعية', '#تكتيك_سباعي', '#كرة_القدم'],
    '11v11': ['#تحليل_تكتيكي', '#تكتيك_كرة_القدم', '#كرة_القدم'],
  },
  en: {
    '5v5': ['#5v5', '#FootballTactics', '#Soccer'],
    '6v6': ['#6v6', '#FootballTactics', '#Soccer'],
    '7v7': ['#7v7', '#FootballTactics', '#Soccer'],
    '11v11': ['#FootballTactics', '#TacticalAnalysis', '#Soccer'],
  },
};

function clean(value: string | undefined, fallback = ''): string {
  const normalized = value?.trim();
  return normalized ? normalized : fallback;
}

function isFiniteTime(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizeHashtags(tags: string[], language: ReelLanguage, format: IdeaRecord['pitchFormat']): string[] {
  const source = tags.length > 0 ? tags : DEFAULT_TAGS[language][format];
  const unique = new Set<string>();
  for (const raw of source) {
    const tag = raw.trim().replace(/^#+/, '');
    if (tag) unique.add(`#${tag.replace(/\s+/g, '')}`);
  }
  return [...unique].slice(0, 12);
}

/** Builds a copy-ready publishing kit from the existing idea and production package. */
export function buildPublishingKit(
  idea: IdeaRecord,
  language: ReelLanguage,
  brand: BrandPack
): PublishingKit {
  const production = idea.production;
  const english = language === 'en' ? production?.en : undefined;
  const title = language === 'en'
    ? clean(english?.title, clean(idea.en?.title, 'MAYDAN Tactical Breakdown'))
    : clean(production?.title, idea.title);
  const hook = language === 'en'
    ? clean(english?.selectedHook, clean(idea.en?.hookPreview))
    : clean(production?.selectedHook, idea.hookPreview);
  const fallbackScript = language === 'en'
    ? [
        clean(idea.en?.hookPreview),
        clean(idea.en?.problemSummary),
        clean(idea.en?.tacticalSolution),
      ].filter(Boolean).join('\n')
    : [idea.hookPreview, idea.problemSummary, idea.tacticalSolution].filter(Boolean).join('\n');
  const productionScript = language === 'en'
    ? english?.fullVoiceoverScript
    : production?.fullVoiceoverScript;
  const voiceoverScript = clean(productionScript, fallbackScript);
  const languageHashtags = language === 'en'
    ? english?.captionAndHashtags?.hashtags
    : production?.captionAndHashtags?.hashtags;
  const hashtagList = normalizeHashtags(languageHashtags ?? [], language, idea.pitchFormat);
  const debateQuestion = clean(
    language === 'en' ? english?.debateQuestion5050 : production?.debateQuestion5050,
    language === 'en'
      ? 'Which decision would you choose? Explain your reasoning below.'
      : 'أي قرار كنت ستختار؟ اكتب السبب بالتعليقات.'
  );
  const fallbackCaptionBody = language === 'en'
    ? [
        hook,
        clean(idea.en?.problemSummary),
        clean(idea.en?.tacticalSolution),
      ].filter(Boolean).join('\n\n')
    : [hook, idea.problemSummary, idea.tacticalSolution].filter(Boolean).join('\n\n');
  const productionCaption = language === 'en'
    ? english?.captionAndHashtags?.caption
    : production?.captionAndHashtags?.caption;
  const captionBody = clean(productionCaption, fallbackCaptionBody);
  const caption = [captionBody, debateQuestion, hashtagList.join(' ')].filter(Boolean).join('\n\n');
  const selectedSaveRule = language === 'en'
    ? english?.finalRevealAndSaveRule
    : production?.finalRevealAndSaveRule;
  const finalRule = selectedSaveRule
    ? [selectedSaveRule.ruleLine1, selectedSaveRule.ruleLine2].filter(Boolean).join('\n')
    : language === 'en'
      ? clean(idea.en?.tacticalSolution)
      : clean(idea.tacticalSolution);

  const sourceScenes = production?.scenes ?? [];
  const scenes: PublishingScene[] = sourceScenes.map((scene, index) => {
    const previousScene = sourceScenes[index - 1];
    // English timing follows its own beat ends, not the Arabic startSec values.
    const startSec = language === 'en'
      ? index === 0
        ? 0
        : previousScene && isFiniteTime(previousScene.endSecEn)
          ? previousScene.endSecEn
          : previousScene?.endSec ?? 0
      : scene.startSec;
    const endSec = language === 'en' && isFiniteTime(scene.endSecEn)
      ? scene.endSecEn
      : scene.endSec;

    return {
      id: scene.id,
      index: index + 1,
      phase: language === 'en' ? clean(scene.phaseLabelEn) : scene.phaseLabel,
      startSec,
      endSec,
      narration: language === 'en' ? clean(scene.voiceLineEn) : scene.voiceLine,
      onScreenText: language === 'en' ? clean(scene.onScreenTextEn) : scene.onScreenText,
    };
  });

  const hasContinuousTimeline = scenes.length > 0 &&
    Math.abs(scenes[0]!.startSec) <= 0.15 &&
    scenes.every((scene, index) =>
      isFiniteTime(scene.startSec) &&
      isFiniteTime(scene.endSec) &&
      scene.startSec >= -0.05 &&
      scene.endSec > scene.startSec &&
      (index === 0 || Math.abs(scene.startSec - scenes[index - 1]!.endSec) <= 0.15)
    );
  const everySceneHas = (value: (scene: PublishingScene) => string) =>
    scenes.length > 0 && scenes.every((scene) => Boolean(clean(value(scene))));

  const englishTimelineEnd = scenes.length > 0 ? scenes[scenes.length - 1]!.endSec : undefined;
  const durationSec = language === 'en' && isFiniteTime(englishTimelineEnd)
    ? englishTimelineEnd
    : production?.totalDurationSec ?? null;
  const coverTitle = clean(
    language === 'en' ? english?.thumbnailConcept?.headline : production?.thumbnailConcept?.headline,
    title
  );
  const auditChecks: PublishingAuditCheck[] = [
    { id: 'hook', ready: Boolean(hook), labelAr: 'الافتتاحية جاهزة', labelEn: 'Opening hook is ready' },
    { id: 'cover', ready: Boolean(coverTitle), labelAr: 'عنوان الغلاف موجود', labelEn: 'Cover title is present' },
    { id: 'voiceover', ready: Boolean(voiceoverScript), labelAr: 'نص التعليق الصوتي موجود', labelEn: 'Voiceover script is present' },
    { id: 'caption', ready: Boolean(captionBody), labelAr: 'وصف المنشور موجود', labelEn: 'Post caption is present' },
    { id: 'hashtags', ready: hashtagList.length > 0, labelAr: 'وسوم النشر موجودة', labelEn: 'Publishing hashtags are present' },
    { id: 'discussion', ready: Boolean(debateQuestion), labelAr: 'سؤال التفاعل موجود', labelEn: 'Engagement prompt is present' },
    { id: 'save-rule', ready: Boolean(finalRule), labelAr: 'قاعدة ختامية للحفظ موجودة', labelEn: 'Final save rule is present' },
    { id: 'scenes', ready: scenes.length > 0, labelAr: 'خطة المشاهد موجودة', labelEn: 'Scene rundown is present' },
    { id: 'scene-labels', ready: everySceneHas((scene) => scene.phase), labelAr: 'عنوان لكل مشهد', labelEn: 'Every scene has a label' },
    { id: 'scene-narration', ready: everySceneHas((scene) => scene.narration), labelAr: 'تعليق صوتي لكل مشهد', labelEn: 'Narration is present for every scene' },
    { id: 'scene-captions', ready: everySceneHas((scene) => scene.onScreenText), labelAr: 'نص ظاهر لكل مشهد', labelEn: 'On-screen text is present for every scene' },
    { id: 'timeline', ready: hasContinuousTimeline, labelAr: 'توقيت المشاهد متصل وصالح', labelEn: 'Scene timings are valid and continuous' },
    { id: 'timing', ready: durationSec !== null && Number.isFinite(durationSec) && durationSec > 0, labelAr: 'مدة الفيديو محددة', labelEn: 'Video duration is set' },
  ];
  const readyCount = auditChecks.filter((check) => check.ready).length;
  const audit: PublishingAudit = {
    score: Math.round((readyCount / auditChecks.length) * 100),
    readyCount,
    totalCount: auditChecks.length,
    complete: readyCount === auditChecks.length,
    checks: auditChecks,
  };

  return {
    language,
    title,
    pitchFormat: idea.pitchFormat,
    durationSec,
    sceneCount: scenes.length,
    hook,
    coverTitle,
    audiencePitch: language === 'en'
      ? clean(english?.targetAudienceAndPitch)
      : production?.targetAudienceAndPitch ?? '',
    voiceoverScript,
    caption,
    hashtags: hashtagList,
    pinnedComment: debateQuestion,
    finalRule,
    brandHandle: brand.handle,
    brandTagline: language === 'en' ? brand.taglineEn : brand.taglineAr,
    scenes,
    audit,
  };
}

/** Formats the publishing kit as portable Markdown without modifying the saved idea. */
export function formatPublishingKitMarkdown(kit: PublishingKit): string {
  const direction = kit.language === 'ar' ? 'RTL · العربية' : 'LTR · English';
  const lines = [
    '# MAYDAN — Publishing Kit',
    '',
    `- Language: ${direction}`,
    `- Format: ${kit.pitchFormat}`,
    `- Duration: ${kit.durationSec === null ? 'Not set' : `${kit.durationSec.toFixed(1)}s`}`,
    `- Scenes: ${kit.sceneCount}`,
    `- Brand: ${kit.brandHandle}`,
    '',
    '## Cover / Opening Hook',
    kit.coverTitle,
    '',
    '## Voiceover Script',
    kit.voiceoverScript,
    '',
    '## Instagram Caption',
    kit.caption,
    '',
    '## Pinned Comment',
    kit.pinnedComment,
    '',
    '## Final Save Rule',
    kit.finalRule || 'Not provided',
    '',
    '## Production Rundown',
    ...(kit.scenes.length > 0
      ? kit.scenes.flatMap((scene) => [
          `### ${scene.index}. ${scene.phase} (${scene.startSec.toFixed(1)}–${scene.endSec.toFixed(1)}s)`,
          scene.narration,
          scene.onScreenText ? `On screen: ${scene.onScreenText}` : '',
          '',
        ]).filter((line) => line !== '')
      : ['No scene breakdown generated yet.', '']),
    '## Publishing Completeness',
    `- ${kit.audit.score}% complete (${kit.audit.readyCount}/${kit.audit.totalCount})`,
    ...kit.audit.checks.map((check) => {
      const label = kit.language === 'ar' ? check.labelAr : check.labelEn;
      return `- [${check.ready ? 'x' : ' '}] ${label}`;
    }),
    '',
    '## Publishing Checklist',
    '- [ ] Review the final 9:16 render and safe areas.',
    '- [ ] Listen to the complete voiceover and effects mix.',
    '- [ ] Check Arabic/English spelling and subtitle timing.',
    '- [ ] Add the cover, caption, hashtags, and pinned comment.',
    '- [ ] Preview the post before publishing.',
    '',
  ];
  return lines.join('\n');
}
