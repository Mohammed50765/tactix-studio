import { parseGeminiApiKeys } from '../audio/ttsEngine';
import { DEFAULT_BRAND_CONFIG } from '../schema/defaults';
import { applyDualThemeBrandDefaults, loadPersistedDualTheme } from '../engine/themes';
import {
  deduplicateConsecutiveWords,
  formatRtlCanvasText,
  sanitizeCanvasSubtitle,
  sanitizeSeriesBadgeForCanvas,
} from '../engine/textLayout';
import type {
  BrandConfig,
  PlayerToken,
  ReelProject,
  ReelScene,
  StoryTeaser,
} from '../schema/projectSchema';
import {
  type IdeaBlueprint,
  IDEA_VAULT_BLUEPRINTS,
  loadCustomIdeas,
  saveCustomIdeas,
} from './ideaVault';
import {
  DEFAULT_VIRAL_BEAT_PADDING_MS,
  buildCoupledStoryTeaser,
  buildSceneVfxForStage,
  buildStandard6v6Players,
  enforceEpisodeWordBudget,
  enforceShortHeadline,
  enforceShortPollOption,
  sanitizeDocumentaryCopy,
} from './scriptCopywriter';

export type AlgorithmicRole =
  | 'foundation'
  | 'shares'
  | 'saves'
  | 'debate'
  | 'authority'
  | 'crisis_fix'
  | 'finale';

export type EpisodeStatus = 'published' | 'active' | 'locked';
export type SeasonId = 1 | 2 | 3 | 4;

export interface AlgorithmicRoleMeta {
  id: AlgorithmicRole;
  labelAr: string;
  signalFocusAr: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

export interface SeasonMeta {
  id: SeasonId;
  tabLabel: string;
  titleAr: string;
  subtitleAr: string;
  startEpisode: number;
  endEpisode: number;
}

export interface MasterSeriesEpisode {
  number: number;
  code: string;
  badgeLabel: string;
  season: SeasonId;
  title: string;
  role: AlgorithmicRole;
  scheduleTimeLabel: string;
  hasMaydanOrganizerCue: boolean;
}

export interface MasterEpisodePolishOverride {
  hookHeadline: string;
  hookNarration: string;
  mistakeHeadline: string;
  mistakeNarration: string;
  fixHeadline: string;
  fixNarration: string;
  ctaHeadline: string;
  ctaNarration: string;
  viralCommentCTA: string;
  storyHookTitle: string;
  pollQuestion: string;
  pollOption1: string;
  pollOption2: string;
  seoCaption: string;
  angleLabel: string;
  updatedAt: number;
}

export interface MasterSeriesProgressState {
  publishedNumbers: number[];
  activeEpisodeNumber: number;
  polishVariantByEpisode: Record<number, number>;
  customPolishByEpisode: Record<number, MasterEpisodePolishOverride>;
  dailyTimeSlot: string;
}

export const MASTER_SERIES_STORAGE_KEY = 'maydan_master_series_100_v1';
export const PRO_VAULT_OVERRIDES_STORAGE_KEY = 'maydan_vault_pro_overrides_v1';
export const DAILY_PUBLISH_TIME_24H = '20:30';
export const DAILY_PUBLISH_TIME_AR = '8:30 مساءً';

const MAYDAN_ORGANIZER_EPISODES = new Set<number>([21, 51, 81, 96, 100]);

export const ALGORITHMIC_ROLE_META: Record<AlgorithmicRole, AlgorithmicRoleMeta> = {
  foundation: {
    id: 'foundation',
    labelAr: 'التأسيس',
    signalFocusAr: 'بناء الهوية المرجعية',
    badgeBg: 'rgba(250, 204, 21, 0.16)',
    badgeBorder: 'rgba(250, 204, 21, 0.45)',
    badgeText: '#FACC15',
  },
  shares: {
    id: 'shares',
    labelAr: 'مشاركات',
    signalFocusAr: 'إرسال مباشر لمجموعة الفريق',
    badgeBg: 'rgba(250, 204, 21, 0.14)',
    badgeBorder: 'rgba(250, 204, 21, 0.38)',
    badgeText: '#FDE047',
  },
  saves: {
    id: 'saves',
    labelAr: 'حفظ',
    signalFocusAr: 'قاعدة تكتيكية تُحفظ للمباراة',
    badgeBg: 'rgba(234, 179, 8, 0.16)',
    badgeBorder: 'rgba(234, 179, 8, 0.44)',
    badgeText: '#FACC15',
  },
  debate: {
    id: 'debate',
    labelAr: 'تعليقات وجدل',
    signalFocusAr: 'سؤال جدلي يشعل النقاش',
    badgeBg: 'rgba(248, 250, 252, 0.10)',
    badgeBorder: 'rgba(226, 232, 240, 0.30)',
    badgeText: '#F8FAFC',
  },
  authority: {
    id: 'authority',
    labelAr: 'هيبة واحتفاظ',
    signalFocusAr: 'تحليل نخبوي يرفع وقت المشاهدة',
    badgeBg: 'rgba(202, 138, 4, 0.18)',
    badgeBorder: 'rgba(250, 204, 21, 0.48)',
    badgeText: '#FEF08A',
  },
  crisis_fix: {
    id: 'crisis_fix',
    labelAr: 'حل أزمة + تحويل',
    signalFocusAr: 'إنقاذ فوري للمباراة + إشارة لميدان',
    badgeBg: 'rgba(244, 63, 94, 0.14)',
    badgeBorder: 'rgba(244, 63, 94, 0.42)',
    badgeText: '#FDA4AF',
  },
  finale: {
    id: 'finale',
    labelAr: 'ختام الموسوعة',
    signalFocusAr: 'خلاصة المنهج الذهبي الكامل',
    badgeBg: 'rgba(250, 204, 21, 0.22)',
    badgeBorder: 'rgba(250, 204, 21, 0.65)',
    badgeText: '#FEF08A',
  },
};

export const SEASONS_META: readonly SeasonMeta[] = [
  {
    id: 1,
    tabLabel: 'الموسم 1: 01–25',
    titleAr: 'الموسم الأول: تأسيس العقلية السداسية',
    subtitleAr: 'الهندسة الأساسية، المساحات، وكسر الأخطاء المتكررة',
    startEpisode: 1,
    endEpisode: 25,
  },
  {
    id: 2,
    tabLabel: 'الموسم 2: 26–50',
    titleAr: 'الموسم الثاني: السيطرة وصناعة اللعب',
    subtitleAr: 'بناء الهجمة تحت الضغط، أنصاف المساحات، والإنهاء الحاسم',
    startEpisode: 26,
    endEpisode: 50,
  },
  {
    id: 3,
    tabLabel: 'الموسم 3: 51–75',
    titleAr: 'الموسم الثالث: الصلابة الدفاعية والتحول',
    subtitleAr: 'إغلاق زوايا التمرير، حراسة المرمى، ومصائد الضغط الموجه',
    startEpisode: 51,
    endEpisode: 75,
  },
  {
    id: 4,
    tabLabel: 'الموسم 4: 76–100',
    titleAr: 'الموسم الرابع: إدارة المباريات الكبرى والهيمنة',
    subtitleAr: 'الريمونتادا، الإيقاع الذكي، وشفرة الفريق الذي لا يُهزم',
    startEpisode: 76,
    endEpisode: 100,
  },
];

export const MASTER_SERIES_100_TITLES: readonly string[] = [
  // Season 1 (01-25)
  'الأساس التكتيكي والتشكيلة المثالية للسداسي',
  'فخ الضغط المزدوج: كيف تمنح خصمك هدفاً مجانياً؟',
  'خدعة ركلة البداية: كيف تسجّل في أول 5 ثوانٍ؟',
  'أكبر وهم في السداسي: الهدّاف ليس أهم لاعب!',
  'مثلث غوارديولا المصغّر: كيف تحتكر الكرة بلا مجهود؟',
  'أزمة الدقيقة 15: كيف تُدير الملعب حين تنهار لياقتك؟',
  'الاستحواذ الأعمى: كيف يُدمّر لاعبٌ واحد إيقاع فريق كامل؟',
  'التمويه بالجسد: كيف تتجاوز المدافع قبل لمس الكرة؟',
  'الحارس السادس: مخاطرة قاتلة أم سرّ الفوز في السداسي؟',
  'أنصاف المساحات: المنطقة العمياء التي يعجز الدفاع عن رؤيتها',
  'قاعدة الثواني الثلاث: كيف تُوقف المرتدات قبل أن تولد؟',
  'لعنة الركض العشوائي: لماذا يتعب فريقك ولا يسجّل؟',
  'هندسة رمية التماس: حركة خاطفة تضعك أمام المرمى فوراً',
  'اللمسة الواحدة أم المراوغة؟ الحسم التكتيكي للجدل الأبدي',
  'اللاعب الثالث: سرّ برشلونة لفكّ أي تكتل دفاعي مغلق',
  'تكتيك الظل: كيف تفكّ الرقابة اللصيقة بحركتين فقط؟',
  'الفريق الصامت: لماذا تخسر المباريات بسبب غياب التوجيه؟',
  'تمريرة الجدار العكسية: السلاح الأسرع لضرب الدفاع المتقدم',
  'خطة 2-1-2 أم 1-2-2؟ أيهما يستحيل اختراقه في السداسي؟',
  'المهاجم الوهمي: كيف تسحب المدافع وتفتح الطريق لزميلك؟',
  'انهيار الشوط الثاني: خريطة التبديلات الذكية في السداسي',
  'ثغرة القائم البعيد: الهدف الذي يتكرر كل أسبوع ولا تنتبهون له',
  'خدعة الركلة الركنية: تشتيت الحارس والتسجيل من اللمسة الأولى',
  'دفاع المنطقة أم رجل لرجل؟ القرار الذي يحسم المباريات الكبرى',
  'التفوق العددي الوهمي: كيف تلعب 6 ضد 6 وتبدو كأنك 8؟',
  // Season 2 (26-50)
  'صدمة الهدف المبكر: خطة الدقيقتين لامتصاص اندفاع الخصم',
  'فخ التسديد العشوائي: كيف تُهدي الخصم السيطرة بقدميك؟',
  'زاوية التسديد الذهبية: أين تضع الكرة ليقف الحارس عاجزاً؟',
  'صانع الألعاب الحر: ترفٌ تكتيكي أم ضرورة للفوز؟',
  'الدوران الرباعي: كيف تُصيب دفاع الخصم بالدوار الحركي؟',
  'شلل بناء اللعب: كيف تخرج بالكرة تحت الضغط العالي؟',
  'التمرير إلى المجهول: الخطأ الذي يحرق طاقة المهاجمين',
  'قاعدة المسح البصري: سرّ بيدري ودي بروين قبل استلام الكرة',
  'المهاجم الثابت أم المتحرك؟ أيهما أخطر في الملاعب الصغيرة؟',
  'مبدأ التثبيت ثم التفريغ: كيف تخلق انفراداً من لا شيء؟',
  'الدفاع المتكتل: 3 مفاتيح لاختراق 5 لاعبين داخل المنطقة',
  'المهاجم الذي ينسى الدفاع: كيف تتحول المباراة إلى 5 ضد 6؟',
  'التسديدة المقوّسة في الزاوية البعيدة: متى ولماذا لا تُصدّ؟',
  'التمرير للخلف: جبنٌ كروي أم أذكى قرار في السداسي؟',
  'التبادل القطري السريع: كيف تفتح عمق الملعب بتمريرتين فقط؟',
  'أزمة التسرّع أمام المرمى: قاعدة النصف ثانية لإنهاء الهجمات',
  'خطيئة الوقوف على خط واحد: كيف تنهار دفاعياً بتمريرة أرضية؟',
  'حيلة الاستلام بالقدم البعيدة: كيف تختصر ثانيتين من كل هجمة؟',
  'القوة البدنية أم الذكاء التكتيكي؟ من ينتصر في السداسي؟',
  'التموضع بين الخطوط: أخطر مترين مربعين في ملعب السداسي',
  'تكتيك التجميد: كيف تقتل إيقاع خصم أسرع وأقوى بدنياً؟',
  'الظهير المندفع بلا غطاء: الطريق المختصر للخسارة الكبيرة',
  'خدعة الركلة الحرة غير المباشرة: تمريرة الجدار الصامتة',
  'هل يحتاج فريق السداسي إلى قائد واحد أم قيادة جماعية؟',
  'هندسة التحول العكسي: كيف تسجّل خلال 4 ثوانٍ من قطع الكرة؟',
  // Season 3 (51-75)
  'إدارة آخر 5 دقائق: كيف تُغلق المباراة وتحافظ على تقدمك؟',
  'خطأ الحارس القاتل: التمركز الخاطئ في الزاوية القريبة',
  'تقنية إغلاق ظل التمرير: كيف تدافع عن لاعبين بمفردك؟',
  'هل الحارس الممتاز يعادل نصف قوة الفريق في السداسي؟',
  'استخدام خط المرمى: كيف تُجبر المهاجم على زاوية مستحيلة؟',
  'خطة إيقاف أخطر مراوغ في الخصم دون ارتكاب أخطاء',
  'كارثة التشتيت الأعمى: لماذا تعود الكرة إلى مرماك فوراً؟',
  'توقيت التدخل المثالي: اللحظة الوحيدة لانتزاع الكرة بنظافة',
  'الضغط العالي طوال المباراة أم الدفاع المتوسط؟ أيهما أذكى؟',
  'مصيدة الخط الجانبي: كيف تحوّل حدود الملعب إلى مدافع سابع؟',
  'مأزق 2 ضد 1: القرار الأقل ضرراً للمدافع الأخير',
  'الانتظار الخاطئ للكرة: لماذا يسبقك الخصم إلى كل تمريرة؟',
  'حيلة التمريرة القطرية من الحارس لضرب خط الضغط الأول',
  'أيهما أهم في السداسي: قلب الدفاع الصلب أم صانع الألعاب؟',
  'مثلث الحماية الخلفي: كيف تُغلق العمق وتُجبر الخصم على الأطراف؟',
  'إيقاف النزيف: كيف تتصرف بعد تلقي هدفين متتاليين بسرعة؟',
  'لعنة المراوغة أمام مرماك: مخاطرة لا يغفرها السداسي',
  'زاوية الجسد الدفاعية: كيف تُجبر المهاجم على قدمه الضعيفة؟',
  'إتقان القدم الضعيفة: ضرورة حتمية أم يُغني عنها التمركز؟',
  'مبدأ التغطية المتدرجة: سرّ الفرق التي لا تستقبل أهدافاً سهلة',
  'التكافل التكتيكي: كيف تُغطي وجود لاعب أقل خبرة في فريقك؟',
  'الصراع على نفس المساحة: كيف يُفسد اللاعبان هجمتهما بأنفسهما؟',
  'تقنية حماية الكرة بالجسد: الاستحواذ الكامل في أضيق مساحة',
  'التبديل السريع كل 7 دقائق أم اللعب المستمر؟ الحسم الفني',
  'مصيدة الضغط الموجه: كيف تصطاد الكرة في المكان الذي تختاره؟',
  // Season 4 (76-100)
  'خطة الريمونتادا: كيف تعود للمباراة بعد التأخر بثلاثة أهداف؟',
  'فخ الفردية بعد التقدم: لماذا تضيع الانتصارات المضمونة؟',
  'خدعة تغيير الإيقاع المفاجئ: من البطء الخادع إلى الانفجار',
  'فريق متجانس بلا نجوم أم فريق نجوم بلا انسجام؟',
  'التيكي تاكا السداسية: كيف تتحكم بساعة المباراة بالتمريرات؟',
  'فوضى توزيع المراكز: كيف تبني تشكيلاً متوازناً قبل الصافرة؟',
  'الاحتجاج والانفعال: كيف يسرق الغضب قرارك التكتيكي؟',
  'سرّ اللمسة الأولى الموجهة: الهروب من الرقابة قبل أن تبدأ',
  'التسديد بالقوة أم بالدقة الهادئة؟ أيهما يُسجّل أكثر؟',
  'الجاذبية التكتيكية: كيف تصنع الأهداف بحركتك دون كرة؟',
  'الخطة المضادة لفريق يعتمد كلياً على التسديد البعيد',
  'التمريرات الاستعراضية الفارغة: متى تصبح المهارة عبئاً؟',
  'تقنية التمرير الخفي: متى تنجح ومتى تتحول إلى مرتدة عليك؟',
  'هل الإحماء قبل السداسي ضرورة فنية أم مضيعة للوقت؟',
  'الكرة الشاملة السداسية: التناوب المرن الذي يُربك أي دفاع',
  'أزمة إهدار الفرص السهلة: كيف تُعيد ضبط الهدوء الذهني؟',
  'التراخي بعد التسجيل: أخطر 60 ثانية في أي مباراة سداسي',
  'المرتدة بلمستين: من يد الحارس إلى الشباك في 4 ثوانٍ',
  'أيهما يحسم السداسي أكثر: الكرات الثابتة أم اللعب المفتوح؟',
  'لغة العيون والإشارات الصامتة: تواصل المحترفين قبل التمريرة',
  'كيف تبني فريق سداسي أسبوعي ثابت ومنظّم لا يُهزم؟',
  'خطيئة اللعب على وتيرة واحدة: لماذا يقرأ الخصم أسلوبك؟',
  'القطع القطري خلف الظهر: أخطر تحرك هجومي في الملاعب الصغيرة',
  'السؤال الأكبر: ما التشكيلة الأفضل في تاريخ كرة القدم السداسية؟',
  'شفرة الفريق الذي لا يُهزم: القواعد الخمس الذهبية لموسوعة ميدان',
];

export function padEpisodeNumber(ep: number): string {
  const safe = Math.max(1, Math.min(100, Math.round(ep)));
  return safe < 10 ? `0${safe}` : String(safe);
}

/**
 * Deterministically assigns each episode (1..100) its primary algorithmic role.
 */
export function getAlgorithmicRole(ep: number): AlgorithmicRole {
  if (ep === 1) return 'foundation';
  if (ep === 100) return 'finale';
  const mod = ep % 5;
  if (mod === 2) return 'shares';
  if (mod === 3) return 'saves';
  if (mod === 4) return 'debate';
  if (mod === 0) return 'authority';
  return 'crisis_fix';
}

export function getSeasonForEpisode(ep: number): SeasonId {
  if (ep <= 25) return 1;
  if (ep <= 50) return 2;
  if (ep <= 75) return 3;
  return 4;
}

export const MASTER_SERIES_100: readonly MasterSeriesEpisode[] = MASTER_SERIES_100_TITLES.map(
  (title, index) => {
    const number = index + 1;
    const role = getAlgorithmicRole(number);
    const padded = padEpisodeNumber(number);
    return {
      number,
      code: `${padded}/100`,
      badgeLabel: `الحلقة ${padded} / 100`,
      season: getSeasonForEpisode(number),
      title,
      role,
      scheduleTimeLabel: DAILY_PUBLISH_TIME_AR,
      hasMaydanOrganizerCue: role === 'crisis_fix' || MAYDAN_ORGANIZER_EPISODES.has(number),
    };
  }
);

export function createDefaultMasterSeriesState(): MasterSeriesProgressState {
  return {
    publishedNumbers: [1],
    activeEpisodeNumber: 2,
    polishVariantByEpisode: {},
    customPolishByEpisode: {},
    dailyTimeSlot: DAILY_PUBLISH_TIME_24H,
  };
}

export function loadMasterSeriesState(): MasterSeriesProgressState {
  const fallback = createDefaultMasterSeriesState();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(MASTER_SERIES_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MasterSeriesProgressState>;
    const publishedSet = new Set<number>(
      Array.isArray(parsed.publishedNumbers)
        ? parsed.publishedNumbers.filter((n): n is number => typeof n === 'number' && n >= 1 && n <= 100)
        : [1]
    );
    if (publishedSet.size === 0) publishedSet.add(1);
    const publishedNumbers = Array.from(publishedSet).sort((a, b) => a - b);

    let activeEpisodeNumber =
      typeof parsed.activeEpisodeNumber === 'number' &&
      parsed.activeEpisodeNumber >= 1 &&
      parsed.activeEpisodeNumber <= 100
        ? Math.round(parsed.activeEpisodeNumber)
        : Math.min(100, Math.max(...publishedNumbers) + 1);

    if (publishedSet.has(activeEpisodeNumber) && publishedSet.size < 100) {
      for (let i = 1; i <= 100; i++) {
        if (!publishedSet.has(i)) {
          activeEpisodeNumber = i;
          break;
        }
      }
    }

    const sanitizedCustomPolish: Record<number, MasterEpisodePolishOverride> = {};
    if (parsed.customPolishByEpisode && typeof parsed.customPolishByEpisode === 'object') {
      for (const [k, v] of Object.entries(parsed.customPolishByEpisode)) {
        const epNum = Number(k);
        if (!Number.isFinite(epNum) || !v || typeof v !== 'object') continue;
        sanitizedCustomPolish[epNum] = {
          ...v,
          hookHeadline: deduplicateConsecutiveWords(v.hookHeadline ?? ''),
          mistakeHeadline: deduplicateConsecutiveWords(v.mistakeHeadline ?? ''),
          fixHeadline: deduplicateConsecutiveWords(v.fixHeadline ?? ''),
          ctaHeadline: deduplicateConsecutiveWords(v.ctaHeadline ?? ''),
          storyHookTitle: deduplicateConsecutiveWords(v.storyHookTitle ?? ''),
        };
      }
    }

    return {
      publishedNumbers,
      activeEpisodeNumber,
      polishVariantByEpisode:
        parsed.polishVariantByEpisode && typeof parsed.polishVariantByEpisode === 'object'
          ? parsed.polishVariantByEpisode
          : {},
      customPolishByEpisode: sanitizedCustomPolish,
      dailyTimeSlot:
        typeof parsed.dailyTimeSlot === 'string' && parsed.dailyTimeSlot.trim()
          ? parsed.dailyTimeSlot
          : DAILY_PUBLISH_TIME_24H,
    };
  } catch {
    return fallback;
  }
}

export function saveMasterSeriesState(state: MasterSeriesProgressState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MASTER_SERIES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getEpisodeStatus(
  state: MasterSeriesProgressState,
  episodeNumber: number
): EpisodeStatus {
  if (state.publishedNumbers.includes(episodeNumber)) return 'published';
  if (state.activeEpisodeNumber === episodeNumber) return 'active';
  return 'locked';
}

export function markEpisodePublished(
  state: MasterSeriesProgressState,
  episodeNumber: number
): MasterSeriesProgressState {
  const publishedSet = new Set<number>(state.publishedNumbers);
  publishedSet.add(Math.max(1, Math.min(100, Math.round(episodeNumber))));
  const publishedNumbers = Array.from(publishedSet).sort((a, b) => a - b);

  let nextActive = Math.min(100, episodeNumber + 1);
  if (publishedSet.has(nextActive)) {
    const firstUnpublished = MASTER_SERIES_100.find((ep) => !publishedSet.has(ep.number));
    nextActive = firstUnpublished ? firstUnpublished.number : 100;
  }

  return {
    ...state,
    publishedNumbers,
    activeEpisodeNumber: nextActive,
  };
}

/**
 * Modern Broadcast Tactical Arabic normalizer ("الفصحى التحليلية العصرية"):
 * Strips regional slang, colloquialisms, vague textbook phrasing, and any FIFA references.
 */
const REGIONAL_SLANG_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bفيفا\b|fifa/gi, 'كرة القدم الحديثة'],
  [/حجز السداسي|حجزكم|حجزك|الحجز الأسبوعي|الحجز/g, 'مباراة السداسي'],
  [/(^|[\s،,:.\-—؟!])اللي دايم(?=$|[\s،,:.\-—؟!])/g, '$1الذي دائماً'],
  [/(^|[\s،,:.\-—؟!])دايم(?=$|[\s،,:.\-—؟!])/g, '$1دائماً'],
  [/(^|[\s،,:.\-—؟!])ليش(?=$|[\s،,:.\-—؟!])/g, '$1لماذا'],
  [/(^|[\s،,:.\-—؟!])شلون(?=$|[\s،,:.\-—؟!])/g, '$1كيف'],
  [/(^|[\s،,:.\-—؟!])وش قرارك(?=$|[\s،,:.\-—؟!])/g, '$1ما قرارك'],
  [/(^|[\s،,:.\-—؟!])وش(?=$|[\s،,:.\-—؟!])/g, '$1ما'],
  [/(^|[\s،,:.\-—؟!])مين(?=$|[\s،,:.\-—؟!])/g, '$1من'],
  [/(^|[\s،,:.\-—؟!])شو ساوى(?=$|[\s،,:.\-—؟!])/g, '$1ماذا فعل'],
  [/(^|[\s،,:.\-—؟!])شو(?=$|[\s،,:.\-—؟!])/g, '$1ماذا'],
  [/(^|[\s،,:.\-—؟!])ساوى(?=$|[\s،,:.\-—؟!])/g, '$1فعل'],
  [/(^|[\s،,:.\-—؟!])بيخسر(?=$|[\s،,:.\-—؟!])/g, '$1يخسر'],
  [/(^|[\s،,:.\-—؟!])بيوقف(?=$|[\s،,:.\-—؟!])/g, '$1يقف'],
  [/(^|[\s،,:.\-—؟!])بيركض(?=$|[\s،,:.\-—؟!])/g, '$1يركض'],
  [/(^|[\s،,:.\-—؟!])بيمرر(?=$|[\s،,:.\-—؟!])/g, '$1يمرر'],
  [/(^|[\s،,:.\-—؟!])بيسدد(?=$|[\s،,:.\-—؟!])/g, '$1يسدد'],
  [/(^|[\s،,:.\-—؟!])ما يرجع(?=$|[\s،,:.\-—؟!])/g, '$1لا يعود'],
  [/(^|[\s،,:.\-—؟!])ما يدافع(?=$|[\s،,:.\-—؟!])/g, '$1لا يدافع'],
  [/(^|[\s،,:.\-—؟!])ما ينتبه(?=$|[\s،,:.\-—؟!])/g, '$1لا ينتبه'],
  [/(^|[\s،,:.\-—؟!])اللي(?=$|[\s،,:.\-—؟!])/g, '$1الذي'],
  [/(^|[\s،,:.\-—؟!])(?:إنت|انت)(?=$|[\s،,:.\-—؟!])/g, '$1أنت'],
  [/(^|[\s،,:.\-—؟!])وين(?=$|[\s،,:.\-—؟!])/g, '$1أين'],
  [/(^|[\s،,:.\-—؟!])صاحبك(?=$|[\s،,:.\-—؟!])/g, '$1زميلك'],
  [/(^|[\s،,:.\-—؟!])فاضي(?=$|[\s،,:.\-—؟!])/g, '$1خالي من الرقابة'],
  [/بسرعة رهيبة/g, 'بتوقيت حاسم'],
  [/أهلاً بكم في ميدان/g, ''],
  [/اليوم سنتحدث عن/g, ''],
  [/(^|[\s،,:.\-—؟!])مو(?=$|[\s،,:.\-—؟!])/g, '$1ليس'],
  [/😂/g, ''],
];

export function toBroadcastTacticalArabic(raw: string): string {
  let text = sanitizeDocumentaryCopy(raw);
  for (const [pattern, replacement] of REGIONAL_SLANG_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  return text
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([،.؟!:])/g, '$1')
    .replace(/^[\s،,:.\-—]+/, '')
    .trim();
}

export const PRO_BROADCAST_4_SIGNAL_SYSTEM_PROMPT = `أنت محلل تكتيكي نخبوي ومخرج ريلز كرة القدم السداسية (ميدان 6v6 — 1080x1920).
التزم بالقواعد الصارمة التالية حرفياً:
1. الفصحى التحليلية العصرية فقط: لغة تحريرية حادة، واثقة، ومباشرة تليق بأرقى الاستوديوهات التحليلية. يُمنع منعاً باتاً أي لهجة محلية عامية (مثل: مو، دايم، ليش، شلون، حجز، بيخسر، وين، إنت، مين، وش، شو، اللي) كما تُمنع المقدمات البطيئة وأي إشارة إلى FIFA.
2. سقف صارم للمدة والكلمات: مدة الحلقة بين 25 و35 ثانية فقط، وإجمالي كلمات التعليق الصوتي بين 55 و75 كلمة عربية فقط.
3. هندسة الإشارات الخوارزمية الأربع في كل حلقة:
   - النبضة 1 (0–3 ثوانٍ | الاحتفاظ): حركة فورية على الملعب من الإطار 0 + عنوان تحليلي صادم (بحد أقصى 5 كلمات).
   - النبضة 2 (3–12 ثانية | المشاركات): فضح خطأ تكتيكي أسبوعي مألوف في السداسي باللون الأحمر القرمزي يدفع المشاهد لإرسال الفيديو لمجموعة فريقه فوراً.
   - النبضة 3 (12–25 ثانية | الحفظ): قاعدة هندسية أو تكتيكية واحدة واضحة باللون الذهبي الهادئ قابلة للتطبيق في المباراة القادمة فيحفظها المشاهد.
   - النبضة 4 (25–31 ثانية | التعليقات والتسلسل): سؤال جدلي حاد (viralCommentCTA) + شارة السلسلة (الحلقة XX / 100).
4. كابشن عربي جاهز للنسخ من 4 عناصر إلزامية:
   - سطر خلاصة تكتيكية حادة،
   - دعوة مشاركة: "أرسلها لزملائك قبل المباراة القادمة"،
   - سؤال نقاشي للتعليقات،
   - من 5 إلى 7 وسوم عربية مستهدفة لكرة القدم السداسية.`;

type TacticalDomain =
  | 'pressing'
  | 'set_piece'
  | 'goalkeeper'
  | 'spacing'
  | 'finishing'
  | 'defense'
  | 'stamina_management'
  | 'playmaking';

function detectEpisodeDomain(title: string): TacticalDomain {
  if (/الحارس|القائم|مرماك|شباك|خط المرمى/.test(title)) return 'goalkeeper';
  if (/ركلة|الركنية|رمية التماس|ثابتة|حرة/.test(title)) return 'set_piece';
  if (/تسديد|التسديدة|الإنهاء|إنهاء|الفرص|الهدّاف|الزاوية البعيدة|الزاوية الذهبية/.test(title)) {
    return 'finishing';
  }
  if (/الدقيقة 15|الشوط الثاني|آخر 5 دقائق|التبديل|التبديلات|الإحماء|الريمونتادا|الانفعال|التراخي|أسبوعي|مراكز|لياق|إيقاف النزيف|قائد/.test(title)) {
    return 'stamina_management';
  }
  if (/دفاع|المدافع|التدخل|التغطية|مأزق 2 ضد 1|التشتيت|الظهير|المتكتل|الخط الجانبي|الحماية/.test(title)) {
    return 'defense';
  }
  if (/الضغط|المرتد|التحول|الثواني الثلاث|بناء اللعب|الضغط العالي/.test(title)) return 'pressing';
  if (/مساح|مثلث|اللاعب الثالث|الخطوط|التشكيلة|خطة|الدوران|القطري|المهاجم الوهمي|تيكي|الشاملة/.test(title)) {
    return 'spacing';
  }
  return 'playmaking';
}

function extractCoreTopicClause(title: string): string {
  const beforeColon = title.split(':')[0] ?? title;
  const cleaned = deduplicateConsecutiveWords(
    toBroadcastTacticalArabic(beforeColon.replace(/[؟!]/g, '').trim())
  );
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && words.length <= 5) return words.join(' ');
  return words.slice(0, Math.min(4, Math.max(2, words.length))).join(' ');
}

const DOMAIN_TACTICAL_SUBTITLES: Record<TacticalDomain, string> = {
  pressing: 'قراءة زاوية الضغط وإغلاق العمق في السداسي',
  set_piece: 'هندسة الكرات الثابتة وحسم اللمسة الأولى',
  goalkeeper: 'توازن المرمى وإغلاق الزوايا القاتلة',
  spacing: 'هندسة المثلثات وفتح أنصاف المساحات',
  finishing: 'دقة القرار والهدوء أمام المرمى',
  defense: 'زاوية الجسد والتغطية المتدرجة في 6v6',
  stamina_management: 'تنظيم الإيقاع وتوزيع المراكز بذكاء',
  playmaking: 'المسح البصري والوقفة النصف مفتوحة',
};

/**
 * Extracts a genuine tactical Arabic sub-headline from an episode title
 * (never exposing internal organizer algorithmic roles on the video Canvas).
 */
export function extractTacticalSubheadline(title: string, domainOverride?: TacticalDomain): string {
  const domain = domainOverride ?? detectEpisodeDomain(title);
  const colonIdx = title.indexOf(':');
  if (colonIdx !== -1) {
    const afterColon = deduplicateConsecutiveWords(
      toBroadcastTacticalArabic(title.slice(colonIdx + 1).trim())
    );
    if (afterColon.split(/\s+/).filter(Boolean).length >= 2) {
      return afterColon;
    }
  }
  const qIdx = title.indexOf('؟');
  if (qIdx !== -1 && qIdx < title.length - 4) {
    const afterQ = deduplicateConsecutiveWords(
      toBroadcastTacticalArabic(title.slice(qIdx + 1).trim())
    );
    if (afterQ.split(/\s+/).filter(Boolean).length >= 2) {
      return afterQ;
    }
  }
  return DOMAIN_TACTICAL_SUBTITLES[domain];
}

interface DomainTacticalBlueprint {
  mistakeHeadline: string;
  fixHeadline: string;
  mistakeCallout: string;
  fixCallout: string;
  shotCallout: string;
  mistakeBeats: [string, string, string];
  fixBeats: [string, string, string];
  pollQ: string;
  pollOpt1: string;
  pollOpt2: string;
  debateCTA: string;
  vfx: string[];
  hashtags: string[];
}

const DOMAIN_BLUEPRINTS: Record<TacticalDomain, DomainTacticalBlueprint> = {
  pressing: {
    mistakeHeadline: 'اندفاع يكشف العمق',
    fixHeadline: 'قاعدة الضغط الموجه',
    mistakeCallout: 'انكشاف قاتل',
    fixCallout: 'إغلاق زاوية التمرير',
    shotCallout: 'تحول خاطف',
    mistakeBeats: [
      'يندفع لاعبان نحو حامل الكرة معاً دون غطاء، فتنكشف زاوية العمق ويضرب الخصم خطكم بتمريرة أرضية واحدة نحو المرمى.',
      'حين تضغط بلا إغلاق لظل التمرير تمنح الخصم تفوقاً عددياً فورياً خلف ظهرك وتستقبل هدفاً مجانياً كل أسبوع.',
      'المطاردة الفردية للكرة تستهلك اللياقة وتفكك خطوط السداسي خلال ثانيتين فتترك المهاجم الحر أمام حارسك مباشرة.',
    ],
    fixBeats: [
      'القاعدة الذهبية: لاعب واحد يغلق زاوية العمق بجسده، والثاني يراقب خط التمرير للطرف، فتستعيد الكرة وتنهي الهجمة بلمستين.',
      'وجّه الخصم نحو الخط الجانبي بوقفة مائلة، وثبّت محور التغطية خلفك بثلاث خطوات لتقطع التمريرة وتضرب المرمى فوراً.',
      'اضغط لحظة استلام الكرة والظهر للملعب فقط، وأغلق ممر العمق أولاً لتنتزع الكرة وتتحول نحو الشباك بأربع ثوانٍ.',
    ],
    pollQ: 'ما سبب فشل الضغط في مباريات السداسي؟',
    pollOpt1: 'اندفاع دون تغطية',
    pollOpt2: 'غياب التواصل بالملعب',
    debateCTA: 'هل تفضّل الضغط العالي في السداسي أم إغلاق العمق والارتداد؟ اكتب رأيك',
    vfx: ['open-space', 'laser-lane', 'threat-meter', 'elastic-tether'],
    hashtags: [
      '#تكتيك_السداسي',
      '#كرة_القدم_السداسية',
      '#الضغط_العالي',
      '#تحليل_تكتيكي',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
  set_piece: {
    mistakeHeadline: 'وقوف ثابت ومكشوف',
    fixHeadline: 'هندسة الحركة الخاطفة',
    mistakeCallout: 'رقابة سهلة',
    fixCallout: 'انفراد باللمسة الأولى',
    shotCallout: 'تسديدة فورية',
    mistakeBeats: [
      'يقف المهاجمون في أماكنهم بانتظار الكرة الثابتة، فيقرأ الدفاع التمريرة قبل تنفيذها وتتحول فوراً إلى مرتدة خطيرة ضدكم.',
      'التنفيذ البطيء والوقوف على خط واحد يمنح الرقيب وقتاً كافياً لإغلاق الزاوية وإحباط أخطر فرصة مجانية في السداسي.',
      'رفع الكرة عشوائياً داخل منطقة ضيقة دون سحب للمدافعين يهدر تفوقك التكتيكي ويمنح الخصم استحواذاً سهلاً.',
    ],
    fixBeats: [
      'القاعدة: ابدأ بتمويه قصير يسحب المدافع الأول خطوة للخارج، لينسل زميلك خلف ظهره ويستلم تمريرة أرضية نحو الزاوية البعيدة.',
      'تحرّك عكسياً قبل الصافرة بنصف ثانية لتفريغ القائم البعيد، ثم نفّذ التمريرة القطرية بلمسة واحدة قبل تمركز الحارس.',
      'ثبّت لاعباً أمام الحارس لحجب الرؤية، ومرّر كرة سريعة نحو قوس المنطقة لإنهاء مباشر بلا أي لمسة زائدة.',
    ],
    pollQ: 'ما أخطر كرة ثابتة في ملاعب السداسي؟',
    pollOpt1: 'ركلة البداية الخاطفة',
    pollOpt2: 'الركلة الركنية القصيرة',
    debateCTA: 'هل يطبّق فريقك خططاً مدروسة في الكرات الثابتة أم الارتجال؟ أخبرنا بالتعليقات',
    vfx: ['open-space', 'ghost-trail', 'laser-lane', 'threat-meter'],
    hashtags: [
      '#الكرات_الثابتة',
      '#تكتيك_السداسي',
      '#كرة_القدم_السداسية',
      '#ذكاء_كروي',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
  goalkeeper: {
    mistakeHeadline: 'ثغرة الزاوية القاتلة',
    fixHeadline: 'إغلاق زوايا المرمى',
    mistakeCallout: 'زاوية مكشوفة',
    fixCallout: 'توازن وتغطية ذكية',
    shotCallout: 'تحول من الحارس',
    mistakeBeats: [
      'يلتصق الحارس بخط المرمى أو يكشف الزاوية القريبة، بينما ينسى المدافع القائم البعيد فتدخل الأهداف السهلة أسبوعياً.',
      'التقدم العشوائي أو التشتيت المتسرع من الحارس يعيد الكرة فوراً للخصم ويضع فريقك تحت ضغط متواصل أمام الشباك.',
      'إهمال التواصل بين الحارس وقلب الدفاع يترك مسافة ميتة أمام المرمى يستغلها أي مهاجم بلمسة واحدة.',
    ],
    fixBeats: [
      'القاعدة: يتقدم الحارس خطوتين لتقليص زاوية التسديد، بينما يغلق المدافع ممر القائم البعيد وتنطلق التمريرة القطرية لضرب الضغط.',
      'تموضع على خط منصف الزاوية بثبات كامل، وحوّل كل تصدٍ إلى تمريرة قطرية ذكية تكسر خط الضغط الأول فوراً.',
      'احمِ الزاوية القريبة بقدم ثابتة، واطلب من المدافع إغلاق التمريرة العرضية لتتحكم بالمرمى وتبدأ الهجمة المرتدة بنظافة.',
    ],
    pollQ: 'كم تمثّل قيمة الحارس الذكي في السداسي؟',
    pollOpt1: 'نصف قوة الفريق',
    pollOpt2: 'الميدان أهم منه',
    debateCTA: 'هل ترى أن الحارس المميز يصنع الفارق الأكبر في السداسي؟ اكتب رأيك',
    vfx: ['open-space', 'fog-of-war', 'threat-meter'],
    hashtags: [
      '#حارس_المرمى',
      '#تكتيك_السداسي',
      '#كرة_القدم_السداسية',
      '#تحليل_تكتيكي',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
  spacing: {
    mistakeHeadline: 'تكدّس يخنق المساحة',
    fixHeadline: 'هندسة المثلث الذهبي',
    mistakeCallout: 'زحام عشوائي',
    fixCallout: 'ممر بين الخطوط',
    shotCallout: 'إنهاء هندسي',
    mistakeBeats: [
      'يتجمع ثلاثة لاعبين في مربع واحد حول الكرة، فيغلقون ممرات التمرير على أنفسهم ويحولون دفاع الخصم إلى جدار منيع.',
      'الوقوف على خط أفقي واحد يلغي خيار اللاعب الثالث ويجعل كل تمريرة متوقعة وسهلة القطع في الملعب الصغير.',
      'غياب التباعد الهندسي يقتل الإيقاع ويجبر حامل الكرة على مراوغة يائسة تنتهي بهجمة مرتدة سريعة.',
    ],
    fixBeats: [
      'القاعدة: شكّل مثلثاً دائماً حول حامل الكرة بعمق وعرض متوازنين، لتمرّر للرجل الثالث بين الخطوط وتنفرد بالمرمى بهدوء.',
      'اسحب الرقيب نحو الطرف لتفريغ نصف المساحة، ثم استلم بالوقفة النصف مفتوحة واضرب العمق بتمريرة قطرية قاتلة.',
      'حافظ على ممر تمرير مفتوح على الجانبين دائماً؛ تمريرتان قطريتان سريعتان تفككان أي تكتل دفاعي وتضعانك أمام الشباك.',
    ],
    pollQ: 'ما التشكيل الأكثر توازناً في السداسي؟',
    pollOpt1: 'خطة 2-1-2 المتماسكة',
    pollOpt2: 'خطة الماسة 1-2-1-2',
    debateCTA: 'أي تشكيل يمنح فريقك السيطرة الكاملة في السداسي: 2-1-2 أم 1-2-2؟ شاركنا',
    vfx: ['open-space', 'laser-lane', 'scan-radar', 'threat-meter'],
    hashtags: [
      '#أنصاف_المساحات',
      '#تكتيك_السداسي',
      '#مثلثات_التمرير',
      '#كرة_القدم_السداسية',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
  finishing: {
    mistakeHeadline: 'تسرّع يهدر الهدف',
    fixHeadline: 'قاعدة الزاوية الهادئة',
    mistakeCallout: 'تسديد عشوائي',
    fixCallout: 'فتح زاوية الإنهاء',
    shotCallout: 'في الزاوية البعيدة',
    mistakeBeats: [
      'التسديد العشوائي من زاوية مغلقة أو التسرع برأس منخفض يهدي الكرة للحارس ويحبط مجهود الفريق كاملاً.',
      'محاولة التسديد بأقصى قوة دون قراءة خطوة الحارس تجعل الكرة تصطدم بجسده وتتحول فوراً إلى مرتدة خطيرة.',
      'التفكير في التسديد الفردي وسط مدافعين يتجاهل الزميل الخالي عند القائم البعيد ويهدر هدفاً مضموناً.',
    ],
    fixBeats: [
      'القاعدة: امنح نفسك نصف ثانية للمسح البصري، وجّه لمستك الأولى لفتح الزاوية، ثم ضع الكرة بدقة أرضية في الزاوية البعيدة.',
      'اثبت نظرك على خطوة الحارس الأولى، وعندما يميل للزاوية القريبة أطلق تسديدة مقوسة هادئة لا يستطيع بلوغها.',
      'تقدّم بلمسة موجهة للخارج لسحب المدافع، ثم اختر بين التسديد الأرضي السريع أو التمريرة العرضية الحاسمة.',
    ],
    pollQ: 'ما السر الحقيقي لإنهاء الهجمات في السداسي؟',
    pollOpt1: 'الدقة والهدوء الذهني',
    pollOpt2: 'قوة التسديد المباشر',
    debateCTA: 'أيهما يحسم المباريات أكثر في السداسي: التسديد القوي أم الدقة الهادئة؟ اكتب قرارك',
    vfx: ['open-space', 'ball-tracking', 'threat-meter'],
    hashtags: [
      '#إنهاء_الهجمات',
      '#تكتيك_السداسي',
      '#كرة_القدم_السداسية',
      '#ذكاء_كروي',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
  defense: {
    mistakeHeadline: 'اندفاع يكشف الظهر',
    fixHeadline: 'زاوية الجسد والتغطية',
    mistakeCallout: 'اختراق سهل',
    fixCallout: 'إغلاق العمق تماماً',
    shotCallout: 'استعادة نظيفة',
    mistakeBeats: [
      'الاندفاع المباشر نحو المراوغ بقدمين متوازيتين يجعله يتجاوزك بتمويه واحد ويترك خط الدفاع منهاراً بالكامل.',
      'الوقوف على خط واحد مع زميلك المدافع يسمح لتمريرة أرضية بسيطة بضربكما معاً ووضع المهاجم في انفراد مباشر.',
      'تشتيت الكرة عشوائياً بلا عنوان يعيد الاستحواذ للخصم خلال ثلاث ثوانٍ ويزيد الضغط على مرماك.',
    ],
    fixBeats: [
      'القاعدة: حافظ على مسافة ذراع بزاوية جسد مائلة تجبر المهاجم نحو الطرف وقدمه الضعيفة، بينما يغطي زميلك العمق بتدرج ذكي.',
      'أغلق ظل التمرير أولاً ولا تندفع قبل أن يلمس الخصم الكرة لمسة ثقيلة، عندها تنتزعها بنظافة وتبدأ المرتدة.',
      'شكّل مثلث الحماية الخلفي، وجّه الهجمة نحو الخط الجانبي كمدافع سابع، ثم اخرج بتمريرة أرضية آمنة نحو العمق.',
    ],
    pollQ: 'ما الأسلوب الدفاعي الأنجح في السداسي؟',
    pollOpt1: 'الدفاع المتدرج والمنطقة',
    pollOpt2: 'رقابة رجل لرجل',
    debateCTA: 'هل تعتمد في السداسي على دفاع المنطقة أم رقابة رجل لرجل؟ شاركنا أسلوبك',
    vfx: ['fog-of-war', 'elastic-tether', 'open-space', 'threat-meter'],
    hashtags: [
      '#الدفاع_التكتيكي',
      '#تكتيك_السداسي',
      '#كرة_القدم_السداسية',
      '#تحليل_تكتيكي',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
  stamina_management: {
    mistakeHeadline: 'فوضى تنهك الفريق',
    fixHeadline: 'إدارة الإيقاع والتنظيم',
    mistakeCallout: 'انهيار بدني',
    fixCallout: 'تحكم ذكي بالإيقاع',
    shotCallout: 'حسم في الدقائق الأخيرة',
    mistakeBeats: [
      'الركض العشوائي في الشوط الأول وفوضى توزيع المراكز تستنزف لياقة الفريق بحلول الدقيقة 15 فتنهار المنظومة دفاعياً وهجومياً.',
      'التراخي الذهني بعد التسجيل أو الانفعال مع الأخطاء يفقد اللاعبين التمركز ويحوّل فوزاً مضموناً إلى خسارة مؤلمة.',
      'ترك المراكز بلا تخطيط مسبق قبل الصافرة يخلق صراعاً على نفس المساحة ويحرق طاقة الفريق دون فعالية.',
    ],
    fixBeats: [
      'القاعدة: وزّع المراكز والتبديلات بوضوح قبل الصافرة، وجمّد الإيقاع بتمريرات قصيرة متقنة حين تنخفض اللياقة لتستعيد السيطرة وتحسم المباراة.',
      'اعتمد تناوباً منظماً كل بضع دقائق مع تثبيت محور أمان دائم، فتُرهق الخصم بحركة الكرة بدلاً من استنزاف جهدك.',
      'اضبط الهدوء الذهني، قلّل التمريرات المخاطرة في الدقائق الحرجة، واستثمر اندفاع الخصم بضربة مرتدة باردة تنهي اللقاء.',
    ],
    pollQ: 'ما السبب الأكبر لانهيار الفرق في الشوط الثاني؟',
    pollOpt1: 'فوضى المراكز والتبديلات',
    pollOpt2: 'سوء توزيع المجهود',
    debateCTA: 'كيف تضبطون توزيع المراكز والتبديلات قبل مباراة السداسي؟ اكتب طريقتكم بالتعليقات',
    vfx: ['open-space', 'scan-radar', 'threat-meter'],
    hashtags: [
      '#تنظيم_السداسي',
      '#تكتيك_السداسي',
      '#إدارة_المباراة',
      '#كرة_القدم_السداسية',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
  playmaking: {
    mistakeHeadline: 'استلام يقتل الهجمة',
    fixHeadline: 'المسح والوقفة المفتوحة',
    mistakeCallout: 'رقابة خانقة',
    fixCallout: 'نقطة عمياء ذهبية',
    shotCallout: 'تمريرة حاسمة',
    mistakeBeats: [
      'استلام الكرة والظهر للمرمى دون مسح بصري مسبق يمنح الرقيب السيطرة الكاملة ويقتل إيقاع الهجمة قبل بدايتها.',
      'الاحتفاظ الزائد بالكرة والتمريرات الاستعراضية الفارغة تغلق زوايا الزملاء وتسمح للدفاع بإعادة التمركز بسهولة.',
      'انتظار الكرة بثبات يمكّن المدافع من سبقك إلى كل تمريرة ويحرم فريقك من العمق الهجومي.',
    ],
    fixBeats: [
      'القاعدة: امسح خلف كتفك قبل وصول الكرة، اسحب الرقيب بتمويه جسدي، ثم استلم بالقدم البعيدة لتضرب العمق بتمريرة حاسمة.',
      'تسلل خطوتين في النقطة العمياء خلف المحور، وحوّل لمستك الأولى إلى توجيه فوري نحو المرمى لإنهاء نظيف.',
      'العب بلمسة واحدة ذكية عندما يضغط الخصم، واكسر الخط الأول بجاذبيتك التكتيكية لتمنح زميلك انفراداً صريحاً.',
    ],
    pollQ: 'ما المهارة الأهم لصانع الألعاب في السداسي؟',
    pollOpt1: 'المسح البصري المبكر',
    pollOpt2: 'دقة اللمسة الأولى',
    debateCTA: 'من هو اللاعب الأذكى تكتيكياً في فريقكم السداسي؟ أشر إليه في التعليقات',
    vfx: ['fog-of-war', 'scan-radar', 'ghost-trail', 'laser-lane', 'threat-meter'],
    hashtags: [
      '#صانع_الألعاب',
      '#ذكاء_كروي',
      '#تكتيك_السداسي',
      '#كرة_القدم_السداسية',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ],
  },
};

const POLISH_ANGLE_LABELS = [
  'صياغة التحليل النخبوي (الافتراضية)',
  'صياغة الصدمة التكتيكية الحادة',
  'صياغة الهندسة الرقمية السريعة',
] as const;

export function buildMultiSignalArabicCaption(params: {
  summaryLine: string;
  debatePrompt: string;
  hashtags: string[];
  episodeBadge?: string;
  includeMaydanOrganizerCue?: boolean;
}): string {
  const cleanSummary = toBroadcastTacticalArabic(params.summaryLine);
  const cleanDebate = toBroadcastTacticalArabic(params.debatePrompt);
  const uniqueTags = Array.from(
    new Set(
      params.hashtags
        .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`))
        .filter((tag) => !/fifa|فيفا/i.test(tag))
    )
  ).slice(0, 7);

  while (uniqueTags.length < 5) {
    const defaults = [
      '#تكتيك_السداسي',
      '#كرة_القدم_السداسية',
      '#تحليل_تكتيكي',
      '#ذكاء_كروي',
      '#موسوعة_ميدان',
      '#ميدان_6v6',
    ];
    const next = defaults.find((d) => !uniqueTags.includes(d));
    if (!next) break;
    uniqueTags.push(next);
  }

  const lines: string[] = [
    params.episodeBadge ? `${params.episodeBadge} • ${cleanSummary}` : cleanSummary,
    '',
    'أرسلها لزملائك قبل المباراة القادمة 🔁',
    `💬 ${cleanDebate}`,
  ];

  if (params.includeMaydanOrganizerCue) {
    lines.push('📋 نظّم تشكيلتك السداسية ومراكز فريقك بوضوح عبر منظم تشكيلة ميدان 6v6 قبل الصافرة.');
  }

  lines.push('', uniqueTags.join(' '));
  return lines.join('\n');
}

export function buildEpisodeScriptPack(
  episode: MasterSeriesEpisode,
  variantIndex = 0
): MasterEpisodePolishOverride {
  const domain = detectEpisodeDomain(episode.title);
  const blueprint = DOMAIN_BLUEPRINTS[domain];
  const coreClause = extractCoreTopicClause(episode.title);
  const safeVariant = ((variantIndex % 3) + 3) % 3;

  const variant1Raw = /^(?:فخ|خدعة|لعنة|كارثة|خطيئة|أزمة|ثغرة|مأزق|صدمة|شلل)(?:\s|$)/.test(
    coreClause
  )
    ? coreClause
    : `فخ ${coreClause}`;
  const variant2Raw = /^(?:سرّ?|إتقان|شفرة|قاعدة|هندسة|تقنية|تكتيك|كسر)(?:\s|$)/.test(coreClause)
    ? coreClause
    : /^(?:فخ|لعنة|كارثة|خطيئة|أزمة|ثغرة|مأزق|صدمة|شلل)(?:\s|$)/.test(coreClause)
    ? `كسر ${coreClause}`
    : `سرّ ${coreClause}`;

  const hookHeadlines: [string, string, string] = [
    enforceShortHeadline(coreClause, blueprint.mistakeHeadline, 5),
    enforceShortHeadline(variant1Raw, blueprint.mistakeHeadline, 5),
    enforceShortHeadline(variant2Raw, blueprint.fixHeadline, 5),
  ];

  const hookNarrations: [string, string, string] = [
    `${coreClause} يحسم مباريات السداسي في ثوانٍ، لكن أغلب الفرق تخطئ فيه.`,
    `هل تفقد السيطرة بسبب ${coreClause}؟ تفصيلة واحدة تقلب المشهد بالكامل.`,
    `إتقان ${coreClause} هو الفارق الحقيقي بين الهواة والفرق المنظمة بالسداسي.`,
  ];

  const maydanClosingLine = episode.hasMaydanOrganizerCue
    ? `نظّم مراكز فريقك عبر منظم تشكيلة ميدان السداسي، وشاركنا رأيك: ${blueprint.debateCTA}`
    : `${blueprint.debateCTA}، وتابع ${episode.badgeLabel} يومياً.`;

  const ctaHeadline =
    episode.role === 'debate'
      ? 'ما قرارك التكتيكي؟'
      : episode.role === 'shares'
      ? 'أرسلها لفريقك الآن'
      : episode.role === 'saves'
      ? 'احفظ القاعدة للمباراة'
      : episode.role === 'crisis_fix'
      ? 'رتّب فريقك بذكاء'
      : episode.role === 'finale'
      ? 'خلاصة موسوعة ميدان'
      : 'شاركنا رأيك التحليلي';

  const [b1, b2, b3, b4] = enforceEpisodeWordBudget([
    toBroadcastTacticalArabic(hookNarrations[safeVariant]!),
    toBroadcastTacticalArabic(blueprint.mistakeBeats[safeVariant]!),
    toBroadcastTacticalArabic(blueprint.fixBeats[safeVariant]!),
    toBroadcastTacticalArabic(maydanClosingLine),
  ]);

  const viralCommentCTA = toBroadcastTacticalArabic(
    episode.title.includes('؟') ? `${episode.title} شاركنا قرارك` : blueprint.debateCTA
  );

  const storyHookTitle = enforceShortHeadline(hookHeadlines[safeVariant]!, coreClause, 5);
  const pollQuestion = toBroadcastTacticalArabic(
    episode.title.includes('؟') ? episode.title : blueprint.pollQ
  );
  const pollOption1 = enforceShortPollOption(blueprint.pollOpt1, 'الالتزام بالتنظيم التكتيكي');
  const pollOption2 = enforceShortPollOption(blueprint.pollOpt2, 'الاعتماد على المهارة الفردية');

  const seoCaption = buildMultiSignalArabicCaption({
    episodeBadge: episode.badgeLabel,
    summaryLine: `${episode.title} — قاعدة هندسية واضحة تمنح فريقك التفوق في ملاعب السداسي.`,
    debatePrompt: viralCommentCTA,
    hashtags: blueprint.hashtags,
    includeMaydanOrganizerCue: episode.hasMaydanOrganizerCue,
  });

  return {
    hookHeadline: hookHeadlines[safeVariant]!,
    hookNarration: b1,
    mistakeHeadline: enforceShortHeadline(blueprint.mistakeHeadline, 'الخطأ التكتيكي المكلف', 5),
    mistakeNarration: b2,
    fixHeadline: enforceShortHeadline(blueprint.fixHeadline, 'القاعدة التكتيكية الذهبية', 5),
    fixNarration: b3,
    ctaHeadline: enforceShortHeadline(ctaHeadline, 'شاركنا رأيك التحليلي', 5),
    ctaNarration: b4,
    viralCommentCTA,
    storyHookTitle,
    pollQuestion,
    pollOption1,
    pollOption2,
    seoCaption,
    angleLabel: POLISH_ANGLE_LABELS[safeVariant]!,
    updatedAt: Date.now(),
  };
}

/**
 * Generates a complete 4-beat (31.0s, 55–75 Broadcast Arabic words) ReelProject
 * for any episode in the 100-Episode Master Encyclopedia.
 */
export function buildMasterSeriesReelProject(
  episode: MasterSeriesEpisode,
  options?: {
    baseBrand?: BrandConfig;
    variantIndex?: number;
    polishOverride?: MasterEpisodePolishOverride;
  }
): ReelProject {
  const baseBrand = options?.baseBrand ?? DEFAULT_BRAND_CONFIG;
  const domain = detectEpisodeDomain(episode.title);
  const blueprint = DOMAIN_BLUEPRINTS[domain];
  const scriptPack =
    options?.polishOverride ?? buildEpisodeScriptPack(episode, options?.variantIndex ?? 0);

  const basePlayers = buildStandard6v6Players();
  const mistakePlayers: PlayerToken[] = basePlayers.map((p) => {
    if (p.id === 'h10') return { ...p, x: 0.5, y: 0.5, facingDeg: 90 };
    if (p.id === 'a6') return { ...p, x: 0.5, y: 0.42, facingDeg: 90 };
    if (p.id === 'a8') return { ...p, x: 0.38, y: 0.46, facingDeg: 65 };
    return p;
  });

  const fixPlayers: PlayerToken[] = basePlayers.map((p) => {
    if (p.id === 'h10') return { ...p, x: 0.62, y: 0.38, facingDeg: -68 };
    if (p.id === 'h7') return { ...p, x: 0.8, y: 0.24 };
    if (p.id === 'h9') return { ...p, x: 0.44, y: 0.16 };
    if (p.id === 'a5') return { ...p, x: 0.7, y: 0.3 };
    if (p.id === 'a6') return { ...p, x: 0.4, y: 0.47 };
    return p;
  });

  const storyTeaser: StoryTeaser = {
    storyHookTitle: formatRtlCanvasText(scriptPack.storyHookTitle).replace(/\u200F/g, ''),
    pollQuestion: scriptPack.pollQuestion,
    pollOption1: scriptPack.pollOption1,
    pollOption2: scriptPack.pollOption2,
    viralCommentCTA: scriptPack.viralCommentCTA,
  };

  const isSplit = episode.role === 'debate' && domain === 'playmaking';
  const hookTacticalSubtitle = extractTacticalSubheadline(episode.title, domain);

  // Exact 4 Time-Locked Beats: 3,000 + 9,000 + 13,000 + 6,000 = 31,000ms (strictly 25s–35s)
  const scenes: ReelScene[] = [
    {
      id: `ep-${padEpisodeNumber(episode.number)}-beat-1`,
      kind: 'intro_3d',
      beatRole: 'hook',
      badge: '01',
      title: enforceShortHeadline(scriptPack.hookHeadline, blueprint.mistakeHeadline, 5),
      subtitle: hookTacticalSubtitle,
      narrationText: scriptPack.hookNarration,
      durationMs: 3000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: basePlayers,
      events: [
        {
          id: 'ms-b1-pass',
          type: 'pass',
          startRatio: 0,
          endRatio: 0.72,
          from: { x: 0.3, y: 0.74 },
          to: { x: 0.5, y: 0.52 },
          curveOffset: 0.08,
        },
        {
          id: 'ms-b1-run',
          type: 'run',
          startRatio: 0,
          endRatio: 0.85,
          from: { x: 0.5, y: 0.54 },
          to: { x: 0.56, y: 0.44 },
          playerId: 'h10',
        },
        { id: 'ms-b1-pulse', type: 'pulse', startRatio: 0, endRatio: 0.92, x: 0.5, y: 0.52 },
      ],
      vfx: {
        openingWhistle: true,
        cameraRig: {
          mode: 'smart-auto',
          zoomLevel: 1.12,
          enableImpactShake: true,
        },
      },
    },
    {
      id: `ep-${padEpisodeNumber(episode.number)}-beat-2`,
      kind: isSplit ? 'split_screen' : 'tactical',
      beatRole: 'mistake',
      mode: isSplit ? 'split-screen' : 'standard',
      badge: '02',
      title: enforceShortHeadline(scriptPack.mistakeHeadline, blueprint.mistakeHeadline, 5),
      subtitle: 'الخطأ المتكرر في ملاعب السداسي',
      narrationText: scriptPack.mistakeNarration,
      durationMs: 9000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: mistakePlayers,
      events: [
        {
          id: 'ms-b2-pass',
          type: 'pass',
          startRatio: 0.06,
          endRatio: 0.48,
          from: { x: 0.3, y: 0.74 },
          to: { x: 0.5, y: 0.44 },
          curveOffset: 0.04,
        },
        {
          id: 'ms-b2-run',
          type: 'run',
          startRatio: 0.14,
          endRatio: 0.65,
          from: { x: 0.5, y: 0.5 },
          to: { x: 0.5, y: 0.44 },
          playerId: 'h10',
        },
        {
          id: 'ms-b2-counter',
          type: 'pass',
          startRatio: 0.52,
          endRatio: 0.92,
          from: { x: 0.5, y: 0.44 },
          to: { x: 0.38, y: 0.66 },
          curveOffset: -0.08,
        },
        {
          id: 'ms-b2-callout',
          type: 'callout',
          startRatio: 0.18,
          endRatio: 0.94,
          x: 0.5,
          y: 0.44,
          text: blueprint.mistakeCallout,
          emoji: '❌',
          tone: 'danger',
        },
      ],
      splitScreenConfig: isSplit
        ? {
            enabled: true,
            topLabel: 'القرار الخاطئ ❌',
            bottomLabel: 'الحل التكتيكي ✅',
            topPlayers: mistakePlayers,
            bottomPlayers: fixPlayers,
            topEvents: [
              {
                id: 'ms-sp-t1',
                type: 'pass',
                startRatio: 0.1,
                endRatio: 0.68,
                from: { x: 0.5, y: 0.52 },
                to: { x: 0.5, y: 0.44 },
                curveOffset: 0,
              },
            ],
            bottomEvents: [
              {
                id: 'ms-sp-b1',
                type: 'pass',
                startRatio: 0.14,
                endRatio: 0.72,
                from: { x: 0.62, y: 0.38 },
                to: { x: 0.44, y: 0.16 },
                curveOffset: -0.14,
              },
            ],
          }
        : undefined,
      vfx: buildSceneVfxForStage(blueprint.vfx, storyTeaser.pollQuestion, 'mistake'),
    },
    {
      id: `ep-${padEpisodeNumber(episode.number)}-beat-3`,
      kind: 'tactical',
      beatRole: 'fix',
      badge: '03',
      title: enforceShortHeadline(scriptPack.fixHeadline, blueprint.fixHeadline, 5),
      subtitle: 'القاعدة التكتيكية للمباراة القادمة',
      narrationText: scriptPack.fixNarration,
      durationMs: 13000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: fixPlayers,
      events: [
        {
          id: 'ms-b3-vision',
          type: 'vision_cone',
          startRatio: 0.04,
          endRatio: 0.42,
          origin: { x: 0.62, y: 0.38 },
          angleDeg: -72,
          spreadDeg: 62,
          length: 0.34,
        },
        {
          id: 'ms-b3-run',
          type: 'run',
          startRatio: 0.06,
          endRatio: 0.46,
          from: { x: 0.5, y: 0.5 },
          to: { x: 0.62, y: 0.38 },
          playerId: 'h10',
          feintAt: 0.22,
          feintTarget: { x: 0.38, y: 0.48 },
        },
        {
          id: 'ms-b3-pass1',
          type: 'pass',
          startRatio: 0.24,
          endRatio: 0.52,
          from: { x: 0.7, y: 0.72 },
          to: { x: 0.62, y: 0.38 },
          curveOffset: -0.1,
        },
        {
          id: 'ms-b3-pass2',
          type: 'pass',
          startRatio: 0.52,
          endRatio: 0.74,
          from: { x: 0.62, y: 0.38 },
          to: { x: 0.44, y: 0.16 },
          curveOffset: -0.14,
        },
        {
          id: 'ms-b3-shot',
          type: 'shot',
          startRatio: 0.74,
          endRatio: 0.96,
          from: { x: 0.44, y: 0.16 },
          to: { x: 0.5, y: 0.02 },
          curveOffset: 0.15,
          targetCorner: 'top_right',
        },
        {
          id: 'ms-b3-callout-fix',
          type: 'callout',
          startRatio: 0.26,
          endRatio: 0.64,
          x: 0.62,
          y: 0.32,
          text: blueprint.fixCallout,
          emoji: '✨',
          tone: 'accent',
        },
        {
          id: 'ms-b3-callout-shot',
          type: 'callout',
          startRatio: 0.68,
          endRatio: 0.96,
          x: 0.44,
          y: 0.14,
          text: blueprint.shotCallout,
          emoji: '🎯',
          tone: 'accent',
        },
      ],
      vfx: buildSceneVfxForStage(blueprint.vfx, storyTeaser.pollQuestion, 'fix'),
    },
    {
      id: `ep-${padEpisodeNumber(episode.number)}-beat-4`,
      kind: 'outro',
      beatRole: 'cta',
      badge: '04',
      title: enforceShortHeadline(scriptPack.ctaHeadline, 'شاركنا رأيك التحليلي', 5),
      subtitle: storyTeaser.viralCommentCTA,
      narrationText: scriptPack.ctaNarration,
      durationMs: 6000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: basePlayers,
      events: [],
    },
  ];

  const activeDualMode = loadPersistedDualTheme();
  const themedBrand = applyDualThemeBrandDefaults(baseBrand, activeDualMode);
  const epSlug = padEpisodeNumber(episode.number);

  return {
    id: `maydan-ep-${epSlug}-${Date.now()}`,
    name: `${episode.badgeLabel} — ${episode.title}`,
    updatedAt: Date.now(),
    format: '6v6',
    themeId: activeDualMode,
    loopSeamless: true,
    enableKineticCaptions: true,
    hookTitleVariantA: scriptPack.hookHeadline,
    hookTitleVariantB: episode.title,
    loopBridge: {
      openingLine: 'تقرأ المساحة قبل خصمك وتفرض إيقاعك على ملعب السداسي.',
      closingLine: `وفي ${episode.badgeLabel} من موسوعة ميدان تتعلم كيف...`,
    },
    hiddenDetailHook: {
      enabled: true,
      targetPlayerNumber: 7,
      targetTimeSec: 4,
      promptText: 'هل لاحظت تحرك رقم 7 في الثانية 4؟ أعد اللقطة 👀',
    },
    launchPack: {
      ideaId: `master-ep-${epSlug}`,
      coverTitles: {
        shock: scriptPack.hookHeadline,
        curiosity: episode.title,
        challenge: `راقب تحرك رقم 10 في ${episode.badgeLabel}`,
      },
      storyTeaser,
      seoCaption: scriptPack.seoCaption,
      pinnedComment: storyTeaser.viralCommentCTA,
      altText: `تحليل تكتيكي لكرة القدم السداسية (${episode.badgeLabel}): ${episode.title}`,
      instagramTopics: ['كرة القدم', 'تكتيكات كرة القدم', 'كرة قدم سداسي'],
      seoFilename: `maydan-6v6-episode-${epSlug}.mp4`,
    },
    brand: {
      ...themedBrand,
      seriesTag: episode.badgeLabel,
      showTopProgressBar: true,
      promoCtaText: storyTeaser.viralCommentCTA,
      shareBaitText: storyTeaser.viralCommentCTA,
      showMaydanPlug: episode.hasMaydanOrganizerCue,
      maydanPlugText: 'نظّم تشكيلتك السداسية ومراكز فريقك مجاناً عبر ميدان • الرابط في البايو',
    },
    scenes,
  };
}

/**
 * Heals any previously saved Master Series ReelProject overlays (e.g. Episode 02 in IndexedDB):
 * - Deduplicates consecutive repeated words in scene titles & subtitles.
 * - Replaces any leaked internal algorithmic role subtitle with the episode's real tactical sub-headline.
 * - Keeps brand.seriesTag strictly as the clean "الحلقة XX / 100" badge.
 */
export function sanitizeMasterSeriesProjectOverlays(project: ReelProject): ReelProject {
  const epMatch =
    /الحلقة\s+(\d{1,3})\s*\/\s*100/.exec(project.brand.seriesTag ?? '') ??
    /الحلقة\s+(\d{1,3})\s*\/\s*100/.exec(project.name ?? '') ??
    /^maydan-ep-(\d{2,3})/.exec(project.id ?? '');
  const epNumber = epMatch ? Number(epMatch[1]) : NaN;
  const matchedEpisode =
    Number.isFinite(epNumber) && epNumber >= 1 && epNumber <= 100
      ? MASTER_SERIES_100[epNumber - 1]
      : undefined;

  let changed = false;
  const cleanSeriesTag = project.brand.seriesTag
    ? sanitizeSeriesBadgeForCanvas(project.brand.seriesTag)
    : project.brand.seriesTag;
  if (cleanSeriesTag !== project.brand.seriesTag) {
    changed = true;
  }

  const nextScenes = project.scenes.map((scene, idx) => {
    const dedupTitle = deduplicateConsecutiveWords(scene.title);
    let nextSubtitle = scene.subtitle;
    if (scene.subtitle) {
      const sanitizedSub = sanitizeCanvasSubtitle(scene.subtitle);
      if (sanitizedSub !== scene.subtitle) {
        nextSubtitle =
          sanitizedSub ||
          (idx === 0 && matchedEpisode
            ? extractTacticalSubheadline(matchedEpisode.title)
            : '');
      }
    }
    if (dedupTitle !== scene.title || nextSubtitle !== scene.subtitle) {
      changed = true;
      return {
        ...scene,
        title: dedupTitle,
        subtitle: nextSubtitle,
      };
    }
    return scene;
  });

  if (!changed) return project;
  return {
    ...project,
    brand: {
      ...project.brand,
      seriesTag: cleanSeriesTag,
    },
    scenes: nextScenes,
  };
}

/**
 * Polishes/regenerates a sharper Broadcast Arabic angle for the given episode.
 * Uses direct client-side Gemini REST if the user configured an API key,
 * and seamlessly falls back to deterministic multi-angle Broadcast Arabic generation.
 */
export async function polishMasterSeriesEpisode(
  episode: MasterSeriesEpisode,
  nextVariantIndex: number,
  customApiKey?: string
): Promise<{ pack: MasterEpisodePolishOverride; usedAi: boolean }> {
  const deterministicPack = buildEpisodeScriptPack(episode, nextVariantIndex);
  const keys = parseGeminiApiKeys(customApiKey ?? '');

  if (typeof fetch === 'function') {
    const prompt = `${PRO_BROADCAST_4_SIGNAL_SYSTEM_PROMPT}

أعد صياغة هذه الحلقة من موسوعة ميدان السداسي بزاوية تحليلية أكثر حدة وإقناعاً:
- رقم الحلقة: ${episode.badgeLabel}
- العنوان: "${episode.title}"
- الدور الخوارزمي: ${ALGORITHMIC_ROLE_META[episode.role].labelAr}
${episode.hasMaydanOrganizerCue ? '- ملاحظة: أدرج إشارة طبيعية سلسة من سطر واحد لمنظم تشكيلة ميدان 6v6 في الختام.' : ''}

أعد كائن JSON فقط بدون أي شرح خارجي بالحقول:
{
  "hookHeadline": "عنوان شاشة حاد (2 إلى 5 كلمات)",
  "hookNarration": "افتتاحية سريعة (8 إلى 12 كلمة)",
  "mistakeHeadline": "عنوان الخطأ (2 إلى 4 كلمات)",
  "mistakeNarration": "شرح الخطأ المتكرر (16 إلى 21 كلمة)",
  "fixHeadline": "عنوان الحل الذهبي (2 إلى 4 كلمات)",
  "fixNarration": "القاعدة التكتيكية القابلة للحفظ (20 إلى 26 كلمة)",
  "ctaHeadline": "عنوان الختام (2 إلى 4 كلمات)",
  "ctaNarration": "خاتمة النقاش (10 إلى 14 كلمة)",
  "viralCommentCTA": "سؤال جدلي مباشر للتعليقات",
  "storyHookTitle": "عنوان ستوري (2 إلى 5 كلمات)",
  "pollQuestion": "سؤال تصويت مباشر",
  "pollOption1": "خيار أول (2 إلى 4 كلمات)",
  "pollOption2": "خيار ثانٍ (2 إلى 4 كلمات)",
  "summaryLine": "سطر خلاصة تكتيكية واحدة للكابشن"
}`;

    try {
      const res = await fetch('/api/ai/generate-json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          ...(keys.length > 0 ? { apiKeys: keys } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { jsonText?: string };
        const rawText = data.jsonText ?? '';
        if (rawText) {
          const parsed = JSON.parse(rawText) as Record<string, string>;

          const [b1, b2, b3, b4] = enforceEpisodeWordBudget([
            toBroadcastTacticalArabic(parsed.hookNarration || deterministicPack.hookNarration),
            toBroadcastTacticalArabic(parsed.mistakeNarration || deterministicPack.mistakeNarration),
            toBroadcastTacticalArabic(parsed.fixNarration || deterministicPack.fixNarration),
            toBroadcastTacticalArabic(parsed.ctaNarration || deterministicPack.ctaNarration),
          ]);

          const viralCommentCTA = toBroadcastTacticalArabic(
            parsed.viralCommentCTA || deterministicPack.viralCommentCTA
          );
          const domain = detectEpisodeDomain(episode.title);

          return {
            usedAi: true,
            pack: {
              hookHeadline: enforceShortHeadline(
                toBroadcastTacticalArabic(parsed.hookHeadline || deterministicPack.hookHeadline),
                deterministicPack.hookHeadline,
                5
              ),
              hookNarration: b1,
              mistakeHeadline: enforceShortHeadline(
                toBroadcastTacticalArabic(parsed.mistakeHeadline || deterministicPack.mistakeHeadline),
                deterministicPack.mistakeHeadline,
                5
              ),
              mistakeNarration: b2,
              fixHeadline: enforceShortHeadline(
                toBroadcastTacticalArabic(parsed.fixHeadline || deterministicPack.fixHeadline),
                deterministicPack.fixHeadline,
                5
              ),
              fixNarration: b3,
              ctaHeadline: enforceShortHeadline(
                toBroadcastTacticalArabic(parsed.ctaHeadline || deterministicPack.ctaHeadline),
                deterministicPack.ctaHeadline,
                5
              ),
              ctaNarration: b4,
              viralCommentCTA,
              storyHookTitle: enforceShortHeadline(
                toBroadcastTacticalArabic(parsed.storyHookTitle || deterministicPack.storyHookTitle),
                deterministicPack.storyHookTitle,
                5
              ),
              pollQuestion: toBroadcastTacticalArabic(
                parsed.pollQuestion || deterministicPack.pollQuestion
              ),
              pollOption1: enforceShortPollOption(
                toBroadcastTacticalArabic(parsed.pollOption1 || deterministicPack.pollOption1),
                deterministicPack.pollOption1
              ),
              pollOption2: enforceShortPollOption(
                toBroadcastTacticalArabic(parsed.pollOption2 || deterministicPack.pollOption2),
                deterministicPack.pollOption2
              ),
              seoCaption: buildMultiSignalArabicCaption({
                episodeBadge: episode.badgeLabel,
                summaryLine: parsed.summaryLine || episode.title,
                debatePrompt: viralCommentCTA,
                hashtags: DOMAIN_BLUEPRINTS[domain].hashtags,
                includeMaydanOrganizerCue: episode.hasMaydanOrganizerCue,
              }),
              angleLabel: 'صياغة احترافية معززة بالذكاء الاصطناعي ✨',
              updatedAt: Date.now(),
            },
          };
        }
      }
    } catch {
      // Fall back cleanly to deterministic Broadcast Pro pack
    }
  }

  return { pack: deterministicPack, usedAi: false };
}

/**
 * Upgrades any legacy IdeaBlueprint into strict Modern Broadcast Tactical Arabic
 * with full 4-signal hooks, 4-part Arabic caption, coupled Story poll, and viralCommentCTA.
 */
export function upgradeBlueprintToBroadcastPro(idea: IdeaBlueprint): IdeaBlueprint {
  const cleanTitle = toBroadcastTacticalArabic(idea.title);
  const cleanSeed = toBroadcastTacticalArabic(idea.promptSeed);
  const domain = detectEpisodeDomain(cleanTitle);
  const domainBp = DOMAIN_BLUEPRINTS[domain];

  const shock = toBroadcastTacticalArabic(idea.hookOptions.shock);
  const curiosity = toBroadcastTacticalArabic(idea.hookOptions.curiosity);
  const challenge = toBroadcastTacticalArabic(idea.hookOptions.challenge);
  const pinnedComment = toBroadcastTacticalArabic(
    idea.storyTeaser?.viralCommentCTA || idea.pinnedComment || domainBp.debateCTA
  );

  const coupledStory = buildCoupledStoryTeaser(
    {
      category: idea.category,
      title: cleanTitle,
      pinnedComment,
    },
    {
      storyHookTitle: toBroadcastTacticalArabic(
        idea.storyTeaser?.storyHookTitle || enforceShortHeadline(cleanTitle, domainBp.mistakeHeadline, 5)
      ),
      pollQuestion: toBroadcastTacticalArabic(idea.storyTeaser?.pollQuestion || domainBp.pollQ),
      pollOption1: toBroadcastTacticalArabic(idea.storyTeaser?.pollOption1 || domainBp.pollOpt1),
      pollOption2: toBroadcastTacticalArabic(idea.storyTeaser?.pollOption2 || domainBp.pollOpt2),
      viralCommentCTA: pinnedComment,
    }
  );

  const upgradedCaption = buildMultiSignalArabicCaption({
    episodeBadge: toBroadcastTacticalArabic(idea.seriesTag),
    summaryLine: `${cleanTitle} — ${cleanSeed}`,
    debatePrompt: coupledStory.viralCommentCTA,
    hashtags: domainBp.hashtags,
  });

  return {
    ...idea,
    seriesTag: toBroadcastTacticalArabic(idea.seriesTag),
    title: cleanTitle,
    promptSeed: cleanSeed,
    hookOptions: {
      shock,
      curiosity,
      challenge,
    },
    loopBridge: {
      openingLine: toBroadcastTacticalArabic(idea.loopBridge.openingLine),
      closingLine: toBroadcastTacticalArabic(idea.loopBridge.closingLine),
    },
    seoCaption: upgradedCaption,
    pinnedComment: coupledStory.viralCommentCTA,
    altText: toBroadcastTacticalArabic(idea.altText),
    storyTeaser: coupledStory,
  };
}

export function loadProVaultOverrides(): Record<string, IdeaBlueprint> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PRO_VAULT_OVERRIDES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, IdeaBlueprint>) : {};
  } catch {
    return {};
  }
}

export function saveProVaultOverrides(map: Record<string, IdeaBlueprint>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRO_VAULT_OVERRIDES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export interface BatchRewriteResult {
  customUpgradedCount: number;
  legacyVaultUpgradedCount: number;
  totalUpgradedCount: number;
  upgradedCustomIdeas: IdeaBlueprint[];
  upgradedVaultOverrides: Record<string, IdeaBlueprint>;
}

/**
 * Batch Pro Tactical Rewriter:
 * Scans saved custom ideas in localStorage and all legacy Idea Vault blueprints,
 * upgrades every entry to Modern Broadcast Tactical Arabic (zero regional slang),
 * enriches all 4-signal hooks, 4-part captions, coupled Story polls, and viralCommentCTA,
 * and persists the upgraded records back to localStorage.
 */
export function rewriteLegacyIdeasBatch(
  customIdeasInput?: IdeaBlueprint[],
  legacyVaultInput: readonly IdeaBlueprint[] = IDEA_VAULT_BLUEPRINTS
): BatchRewriteResult {
  const existingCustom = customIdeasInput ?? loadCustomIdeas();
  const upgradedCustomIdeas = existingCustom.map((idea) => upgradeBlueprintToBroadcastPro(idea));

  const upgradedVaultOverrides: Record<string, IdeaBlueprint> = {};
  for (const bp of legacyVaultInput) {
    upgradedVaultOverrides[bp.id] = upgradeBlueprintToBroadcastPro(bp);
  }

  if (typeof window !== 'undefined') {
    saveCustomIdeas(upgradedCustomIdeas);
    saveProVaultOverrides(upgradedVaultOverrides);
  }

  return {
    customUpgradedCount: upgradedCustomIdeas.length,
    legacyVaultUpgradedCount: legacyVaultInput.length,
    totalUpgradedCount: upgradedCustomIdeas.length + legacyVaultInput.length,
    upgradedCustomIdeas,
    upgradedVaultOverrides,
  };
}
