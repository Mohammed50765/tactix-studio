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
  const title = clean(english?.title, clean(idea.en?.title, production?.title ?? idea.title));
  const hook = clean(english?.selectedHook, clean(idea.en?.hookPreview, production?.selectedHook ?? idea.hookPreview));
  const fallbackScript = language === 'en'
    ? [
        clean(idea.en?.hookPreview, idea.hookPreview),
        clean(idea.en?.problemSummary, idea.problemSummary),
        clean(idea.en?.tacticalSolution, idea.tacticalSolution),
      ].filter(Boolean).join('\n')
    : [idea.hookPreview, idea.problemSummary, idea.tacticalSolution].filter(Boolean).join('\n');
  const productionScript = language === 'en'
    ? english?.fullVoiceoverScript
    : production?.fullVoiceoverScript;
  const voiceoverScript = clean(productionScript, fallbackScript);
  const languageHashtags = language === 'en'
    ? english?.captionAndHashtags.hashtags
    : production?.captionAndHashtags.hashtags;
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
        clean(idea.en?.problemSummary, idea.problemSummary),
        clean(idea.en?.tacticalSolution, idea.tacticalSolution),
      ].filter(Boolean).join('\n\n')
    : [hook, idea.problemSummary, idea.tacticalSolution].filter(Boolean).join('\n\n');
  const productionCaption = language === 'en'
    ? english?.captionAndHashtags.caption
    : production?.captionAndHashtags.caption;
  const captionBody = clean(productionCaption, fallbackCaptionBody);
  const caption = [captionBody, debateQuestion, hashtagList.join(' ')].filter(Boolean).join('\n\n');
  const finalRule = english?.finalRevealAndSaveRule
    ? [english.finalRevealAndSaveRule.ruleLine1, english.finalRevealAndSaveRule.ruleLine2].filter(Boolean).join('\n')
    : production?.finalRevealAndSaveRule
      ? [production.finalRevealAndSaveRule.ruleLine1, production.finalRevealAndSaveRule.ruleLine2].filter(Boolean).join('\n')
      : '';

  const scenes: PublishingScene[] = (production?.scenes ?? []).map((scene, index) => ({
    id: scene.id,
    index: index + 1,
    phase: language === 'en' ? clean(scene.phaseLabelEn, scene.phaseLabel) : scene.phaseLabel,
    startSec: scene.startSec,
    endSec: language === 'en' ? scene.endSecEn ?? scene.endSec : scene.endSec,
    narration: language === 'en' ? clean(scene.voiceLineEn, scene.voiceLine) : scene.voiceLine,
    onScreenText: language === 'en' ? clean(scene.onScreenTextEn, scene.onScreenText) : scene.onScreenText,
  }));

  return {
    language,
    title,
    pitchFormat: idea.pitchFormat,
    durationSec: production?.totalDurationSec ?? null,
    sceneCount: scenes.length,
    hook,
    coverTitle: clean(language === 'en' ? english?.thumbnailConcept?.headline : production?.thumbnailConcept.headline, title),
    audiencePitch: language === 'en'
      ? clean(english?.targetAudienceAndPitch, production?.targetAudienceAndPitch ?? '')
      : production?.targetAudienceAndPitch ?? '',
    voiceoverScript,
    caption,
    hashtags: hashtagList,
    pinnedComment: debateQuestion,
    finalRule,
    brandHandle: brand.handle,
    brandTagline: language === 'en' ? brand.taglineEn : brand.taglineAr,
    scenes,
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
