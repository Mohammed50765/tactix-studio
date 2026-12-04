import { parseGeminiApiKeys } from '../audio/ttsEngine';
import { DEFAULT_BRAND_CONFIG } from '../schema/defaults';
import type { BrandConfig, ReelProject, StoryTeaser } from '../schema/projectSchema';
import { IDEA_VAULT_PACK_A } from './ideaVaultPacksA';
import { IDEA_VAULT_PACK_B } from './ideaVaultPacksB';
import {
  type AiSceneBeat,
  FORBIDDEN_AI_CLICHES,
  MAX_EPISODE_DURATION_MS,
  MAX_EPISODE_WORDS,
  MIN_EPISODE_DURATION_MS,
  MIN_EPISODE_WORDS,
  PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT,
  applyAiScriptDeckToProject,
  buildBroadcastProjectFromIdea,
  buildCoupledStoryTeaser,
  countArabicWords,
  enforceEpisodeWordBudget,
  enforceShortHeadline,
  ensureBroadcastNarrationLength,
  normalizeVfxTags,
  sanitizeDocumentaryCopy,
} from './scriptCopywriter';

export {
  type AiSceneBeat,
  FORBIDDEN_AI_CLICHES,
  MAX_EPISODE_DURATION_MS,
  MAX_EPISODE_WORDS,
  MIN_EPISODE_DURATION_MS,
  MIN_EPISODE_WORDS,
  PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT,
  applyAiScriptDeckToProject,
  buildCoupledStoryTeaser,
  countArabicWords,
  enforceEpisodeWordBudget,
  enforceShortHeadline,
  ensureBroadcastNarrationLength,
  normalizeVfxTags,
  sanitizeDocumentaryCopy,
};

export type IdeaCategory =
  | 'cam_mastery'
  | 'tactics_6v6'
  | 'smart_vs_average'
  | 'pro_to_6v6'
  | 'comedy_characters'
  | 'debate_and_maydan';

export type IdeaAlgorithmGoal = 'saves' | 'shares' | 'comments' | 'watch_time';
export type IdeaPublishStatus = 'new' | 'in_progress' | 'published';

export interface IdeaBlueprint {
  id: string;
  category: IdeaCategory;
  seriesTag: string;           // e.g. "سلسلة ذكاء السداسي • حـ 04"
  title: string;
  algorithmGoal: IdeaAlgorithmGoal;
  hookOptions: {
    shock: string;             // صدمة / نفي
    curiosity: string;         // سر / فضول
    challenge: string;         // تحدي بصري
  };
  loopBridge: {
    openingLine: string;
    closingLine: string;
  };
  recommendedVfx: string[];    // e.g. ['split-screen', 'fog-of-war', 'laser-lane', 'threat-meter']
  seoCaption: string;          // Ready-to-post Arabic caption + 5 focused hashtags
  pinnedComment: string;       // Controversial question to pin as first comment
  altText: string;             // Arabic Instagram Alt-Text for computer-vision SEO
  instagramTopics: [string, string, string];
  seoFilename: string;         // e.g. "football-6v6-cam-blindspot-tactics.mp4"
  promptSeed: string;          // Full tactical prompt to auto-generate the scene deck
  storyTeaser?: StoryTeaser;   // Tightly coupled Story teaser + Poll + Viral Comment CTA
}

export const IDEA_CATEGORY_LABELS: Record<IdeaCategory, string> = {
  cam_mastery: 'أسرار صانع الألعاب #10 (CAM)',
  tactics_6v6: 'تكتيكات السداسي والخماسي (6v6)',
  smart_vs_average: 'اللاعب الذكي vs اللاعب العادي',
  pro_to_6v6: 'تكتيكات المحترفين للسداسي',
  comedy_characters: 'كوميديا وشخصيات حجز السداسي',
  debate_and_maydan: 'تحديات الذكاء الكروي وميدان',
};

export const IDEA_GOAL_LABELS: Record<IdeaAlgorithmGoal, string> = {
  saves: 'حفظ عالي (Saves 🔖)',
  shares: 'مشاركات ومنشن (Shares 🚀)',
  comments: 'جدل وتعليقات (Comments 💬)',
  watch_time: 'إعادة مشاهدة (Watch Time 🔁)',
};

export const IDEA_STATUS_LABELS: Record<IdeaPublishStatus, string> = {
  new: 'جديد',
  in_progress: 'قيد العمل',
  published: 'تم النشر ✅',
};

export const IDEA_VAULT_BLUEPRINTS: IdeaBlueprint[] = [
  ...IDEA_VAULT_PACK_A,
  ...IDEA_VAULT_PACK_B,
];

const STORAGE_KEY_IDEA_STATUS = 'tactix_idea_vault_status_v1';
const STORAGE_KEY_CUSTOM_IDEAS = 'tactix_idea_vault_custom_v1';

export function loadIdeaStatusMap(): Record<string, IdeaPublishStatus> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_IDEA_STATUS);
    return raw ? (JSON.parse(raw) as Record<string, IdeaPublishStatus>) : {};
  } catch {
    return {};
  }
}

export function saveIdeaStatus(ideaId: string, status: IdeaPublishStatus): Record<string, IdeaPublishStatus> {
  const current = loadIdeaStatusMap();
  const next = { ...current, [ideaId]: status };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY_IDEA_STATUS, JSON.stringify(next));
  }
  return next;
}

export function loadCustomIdeas(): IdeaBlueprint[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_CUSTOM_IDEAS);
    return raw ? (JSON.parse(raw) as IdeaBlueprint[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomIdeas(ideas: IdeaBlueprint[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY_CUSTOM_IDEAS, JSON.stringify(ideas));
}

/**
 * Deterministically builds a complete, 7-scene (31.2s — within 26s-38s) broadcast-documentary
 * ReelProject from any IdeaBlueprint.
 */
export function buildProjectFromIdeaBlueprint(
  idea: IdeaBlueprint,
  baseBrand: BrandConfig = DEFAULT_BRAND_CONFIG
): ReelProject {
  return buildBroadcastProjectFromIdea(idea, baseBrand);
}

/**
 * Generates 10 fresh trending Arabic tactical ideas using the server-side Gemini API endpoint (/api/ai/generate-json)
 * obeying the Strict Pro-Copywriting System Prompt, forwarding user-configured apiKeys to server.ts.
 */
export async function generateTrendingIdeasViaAi(
  category: IdeaCategory,
  existingCount: number,
  customApiKey?: string
): Promise<IdeaBlueprint[]> {
  const catLabel = IDEA_CATEGORY_LABELS[category];
  const apiKeys = parseGeminiApiKeys(customApiKey ?? '');
  const prompt = `${PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT}

ولّد 10 أفكار ريلز فيرال جديدة ومبتكرة باللغة العربية للسداسي 6v6 ضمن تصنيف: "${catLabel}".
أعد النتيجة بصيغة JSON Array فقط، كل عنصر يحتوي الحقول التالية (ويجب أن تتطابق حقول الستوري والتصويت منطقياً مع الفكرة):
id, title, algorithmGoal ("saves"|"shares"|"comments"|"watch_time"), shockHook, curiosityHook, challengeHook, openingLine, closingLine, pinnedComment, seoFilename, promptSeed, storyHookTitle (بحد أقصى 5 كلمات), pollQuestion, pollOption1 (2-4 كلمات), pollOption2 (2-4 كلمات), viralCommentCTA.`;

  try {
    let rawJsonText = '';
    const res = await fetch('/api/ai/generate-json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, apiKeys }),
    });
    if (res.ok) {
      const data = (await res.json()) as { jsonText?: string };
      rawJsonText = data.jsonText ?? '';
    }

    if (rawJsonText) {
      const parsed = JSON.parse(rawJsonText) as Array<Record<string, string>>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, 10).map((item, idx) => {
          const epNum = existingCount + idx + 1;
          const title = sanitizeDocumentaryCopy(item.title || `كسر خط الوسط #${epNum}`);
          const shock = sanitizeDocumentaryCopy(
            item.shockHook || `90% من اللاعبين يخسرون الكرة قبل الدوران في ${title}!`
          );
          return {
            id: `ai-${category}-${Date.now()}-${idx}`,
            category,
            seriesTag: `${catLabel} • حـ ${epNum}`,
            title,
            algorithmGoal: (item.algorithmGoal as IdeaAlgorithmGoal) || 'saves',
            hookOptions: {
              shock,
              curiosity: sanitizeDocumentaryCopy(
                item.curiosityHook || `تفصيلة النقطة العمياء التي تفتح زاوية التمرير في ${title}`
              ),
              challenge: sanitizeDocumentaryCopy(
                item.challengeHook || `راقب سحب الرقيب من اللاعب رقم 10 قبل استلام الكرة!`
              ),
            },
            loopBridge: {
              openingLine: sanitizeDocumentaryCopy(
                item.openingLine || 'تتحكم بإيقاع الملعب وتكسر الضغط من اللمسة الأولى.'
              ),
              closingLine: sanitizeDocumentaryCopy(
                item.closingLine || 'وهذه الوقفة النصف مفتوحة بين الخطوط هي التي تجعلك دائماً...'
              ),
            },
            recommendedVfx: ['open-space', 'laser-lane', 'threat-meter', 'scan-radar'],
            seoCaption: `${shock}\n\nأرسلها لزملائك قبل المباراة القادمة 🔁\n💬 ${item.pinnedComment || 'هل تعتمد على سحب الرقيب أم التمرير المباشر؟ شاركنا بالتعليقات'}\n\n#تكتيك_السداسي #كرة_القدم_السداسية #صانع_الألعاب #ذكاء_كروي #تحليل_تكتيكي #موسوعة_ميدان`,
            pinnedComment:
              item.pinnedComment || 'هل تعتمد على سحب الرقيب أم التمرير المباشر؟ شاركنا بالتعليقات 👇',
            altText: `تحليل تكتيكي يشرح ${title} في كرة القدم السداسي`,
            instagramTopics: ['كرة القدم', 'تكتيكات كرة القدم', 'كرة قدم سداسي'],
            seoFilename: `${(item.seoFilename || `football-tactic-${epNum}`).replace(/\.mp4$/i, '')}.mp4`,
            promptSeed: sanitizeDocumentaryCopy(
              item.promptSeed ||
                'سحب الرقيب في النقطة العمياء ثم الاستلام بالوقفة النصف مفتوحة لكسر الخطوط بالتوقيت القاتل.'
            ),
            storyTeaser: buildCoupledStoryTeaser(
              {
                category,
                title,
                pinnedComment:
                  item.viralCommentCTA ||
                  item.pinnedComment ||
                  'هل تعتمد على سحب الرقيب أم التمرير المباشر؟ شاركنا بالتعليقات 👇',
              },
              {
                storyHookTitle: item.storyHookTitle,
                pollQuestion: item.pollQuestion,
                pollOption1: item.pollOption1,
                pollOption2: item.pollOption2,
                viralCommentCTA: item.viralCommentCTA,
              }
            ),
          };
        });
      }
    }
  } catch {
    // Fall through to deterministic tactical generator
  }

  // Deterministic instant fallback generating 10 fresh broadcast-documentary tactical blueprints
  const angles = [
    'كسر الضغط بالوقفة النصف مفتوحة',
    'تحرك الظل في النقطة العمياء',
    'سحب الرقيب وفتح زاوية التسديد المقوّسة',
    'خدعة التمرير للطرف والاختراق بين الخطوط',
    'بناء الهجمة تحت الضغط بتشكيل الماسة',
    'استغلال النقطة العمياء في الركنيات القصيرة',
    'التوقيت القاتل للانطلاق خلف خط الدفاع',
    'الضغط الموجه نحو خط التماس لقطع الكرة',
    'تحول هجومي خاطف من الحارس للمهاجم بلمستين',
    'تدوير المراكز الثلاثي لفك التكتل الدفاعي',
  ];

  return angles.map((angle, idx) => {
    const epNum = existingCount + idx + 1;
    const title = `${angle} (#${epNum})`;
    const shock = `الخطأ الخفي في ${angle} يقتل هجمات فريقك قبل أن تبدأ!`;
    const debateQ = `هل طبّق فريقك ${angle} في المباريات السابقة؟ اكتب رأيك بالتعليقات`;
    return {
      id: `gen-${category}-${Date.now()}-${idx}`,
      category,
      seriesTag: `${catLabel} • حـ ${epNum}`,
      title,
      algorithmGoal: idx % 2 === 0 ? 'saves' : 'shares',
      hookOptions: {
        shock,
        curiosity: `كيف تستغل النقطة العمياء لتطبيق ${angle} بلمسة واحدة؟`,
        challenge: `راقب سحب الرقيب وكيف انفتحت زاوية التمرير في الثانية الثالثة!`,
      },
      loopBridge: {
        openingLine: 'تتفوق بخطوة كاملة بين الخطوط على دفاع الخصم في كل هجمة.',
        closingLine: 'وعندما تطبق الوقفة النصف مفتوحة مع فريقك في السداسي سوف...',
      },
      recommendedVfx: ['open-space', 'laser-lane', 'threat-meter', 'scan-radar'],
      seoCaption: `${shock}\n\nأرسلها لزملائك قبل المباراة القادمة 🔁\n💬 ${debateQ}\n\n#تكتيك_السداسي #كرة_القدم_السداسية #صانع_الألعاب #ذكاء_كروي #تحليل_تكتيكي #موسوعة_ميدان`,
      pinnedComment: debateQ,
      altText: `فيديو تكتيكي يشرح ${angle} في ملاعب السداسي`,
      instagramTopics: ['كرة القدم', 'تكتيكات كرة القدم', 'كرة قدم سداسي'],
      seoFilename: `football-trending-tactic-${epNum}.mp4`,
      promptSeed: `تطبيق ${angle} عبر سحب الرقيب في النقطة العمياء وفتح زاوية التمرير بالتوقيت القاتل نحو المرمى.`,
      storyTeaser: buildCoupledStoryTeaser({
        category,
        title: angle,
        pinnedComment: debateQ,
      }),
    };
  });
}
