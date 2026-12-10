import {
  applyDualThemeBrandDefaults,
  loadPersistedDualTheme,
} from '../engine/themes';
import { deduplicateConsecutiveWords, formatRtlCanvasText } from '../engine/textLayout';
import type {
  BrandConfig,
  PlayerToken,
  ReelProject,
  ReelScene,
  SceneVfxConfig,
  StoryTeaser,
} from '../schema/projectSchema';
import type { IdeaBlueprint, IdeaCategory } from './ideaVault';

export const MIN_EPISODE_DURATION_MS = 25000;
export const MAX_EPISODE_DURATION_MS = 35000;
export const MIN_EPISODE_WORDS = 55;
export const MAX_EPISODE_WORDS = 75;
export const DEFAULT_VIRAL_BEAT_PADDING_MS = 120; // Strictly under 150ms

/**
 * Forbidden robotic AI clichés and slow greetings that destroy retention on Frame 0.
 */
export const FORBIDDEN_AI_CLICHES: readonly string[] = [
  'أهلاً بكم في ميدان',
  'أهلا بكم في ميدان',
  'أهلاً بكم',
  'أهلا بكم',
  'مرحباً بكم',
  'مرحبا بكم',
  'السلام عليكم',
  'في عالم كرة القدم',
  'اليوم سنتحدث عن',
  'اليوم سنشرح',
  'اليوم بدي اشرح',
  'سنتحدث اليوم',
  'دعونا نتعرف',
  'سنتعرف اليوم',
  'في هذا الفيديو',
  'هذا التكتيك المذهل',
  'في الختام',
];

/**
 * Strict 25–35s 4-Beat Viral 6v6 Copywriting & Story System Prompt
 * used by the AI Scene, Idea & Script Factory.
 */
export const PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT = `أنت محلل تكتيكي نخبوي ومخرج ريلز كرة القدم السداسية (ميدان 6v6 — 1080x1920).
التزم بالقواعد الصارمة التالية حرفياً دون أي استثناء:
1. الفصحى التحليلية العصرية فقط: لغة تحريرية حادة وواثقة تليق بالاستوديوهات الاحترافية. يُمنع منعاً باتاً أي لهجة عامية (مثل: مو، دايم، ليش، شلون، حجز، بيخسر، وين، إنت، مين، وش، شو، اللي) أو أي تحيات بطيئة ("أهلاً بكم في ميدان"، "اليوم سنتحدث عن"، "مرحباً بكم"، "في عالم كرة القدم"، "في الختام") أو أي إشارة إلى FIFA.
2. سقف صارم للمدة والكلمات: إجمالي مدة الريل بين 25 و35 ثانية فقط (الهدف 31 ثانية)، وإجمالي كلمات التعليق الصوتي للحلقة كاملة بين 55 و75 كلمة عربية كحد أقصى.
3. مصطلحات كروية عربية أصيلة بفصحى تحليلية عصرية: "بين الخطوط"، "النقطة العمياء"، "سحب الرقيب"، "التوقيت القاتل"، "فتح زاوية التمرير"، "الوقفة النصف مفتوحة".
4. هندسة الإشارات الأربع على 4 نبضات زمنية دقيقة (4-Beat × 4-Signal Architecture):
   - النبضة 1 (0s–3s | Retention Hook): حركة فورية على الملعب من الإطار 0 + عنوان تحليلي صادم (بحد أقصى 5 كلمات) + افتتاحية سريعة تفضح خطأ 6v6.
   - النبضة 2 (3s–12s | Share Trigger — The Mistake): عرض الخطأ التكتيكي الأسبوعي المألوف باللون الأحمر القرمزي مع المساحة المكشوفة لدفع المشاهد لإرساله لمجموعة فريقه.
   - النبضة 3 (12s–25s | Save Trigger — The Tactical Fix): الانتقال السلس لقاعدة تكتيكية أو هندسية واحدة واضحة باللون الذهبي قابلة للتطبيق الفوري ليحفظها المشاهد لمباراته القادمة.
   - النبضة 4 (25s–31s | Comment + Binge Trigger): سؤال جدلي حاد على الشاشة (viralCommentCTA) + شارة السلسلة (الحلقة XX / 100) مع شعار ميدان.
5. كابشن عربي جاهز للنسخ من 4 عناصر إلزامية:
   - سطر خلاصة تكتيكية حادة،
   - دعوة مشاركة ("أرسلها لزملائك قبل المباراة القادمة")،
   - سؤال نقاشي للتعليقات،
   - من 5 إلى 7 وسوم عربية مستهدفة لكرة القدم السداسية.
6. كائن الستوري والتفاعل المترابط (storyTeaser): يجب أن يتطابق منطقياً مع الحلقة:
   - storyHookTitle: عنوان ستوري تشويقي (بحد أقصى 5 كلمات عربية).
   - pollQuestion: سؤال تصويت مباشر مرتبط بالحلقة.
   - pollOption1 و pollOption2: خياران قصيران (2 إلى 4 كلمات لكل خيار) يجيبان مباشرة وبشكل منطقي على pollQuestion.
   - viralCommentCTA: سؤال نقاشي أو إشارة لزميل في آخر 6 ثوانٍ من الريل.`;

/**
 * Strips any forbidden AI clichés / slow greetings from Arabic narration or titles.
 */
export function sanitizeDocumentaryCopy(raw: string): string {
  let cleaned = raw.replace(/\{\{|\}\}/g, '').replace(/\bfifa\b|فيفا/gi, '').trim();
  for (const cliche of FORBIDDEN_AI_CLICHES) {
    const regex = new RegExp(cliche.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    cleaned = cleaned.replace(regex, '');
  }
  cleaned = deduplicateConsecutiveWords(
    cleaned
      .replace(/^[\s،,:.\-—]+/, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
  );
  return cleaned;
}

/**
 * Counts Arabic/text words cleanly after stripping template brackets.
 */
export function countArabicWords(text: string): number {
  return sanitizeDocumentaryCopy(text)
    .split(/\s+/)
    .filter((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length > 0).length;
}

/**
 * Enforces a punchy on-screen Arabic headline (2 to maxWords words, default 4; max 5 for hooks).
 */
export function enforceShortHeadline(
  rawTitle: string,
  fallbackHeadline: string,
  maxWords = 4
): string {
  const stripped = deduplicateConsecutiveWords(
    sanitizeDocumentaryCopy(rawTitle.replace(/\{\{|\}\}/g, ''))
      .replace(/[()[\]—–:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
  const words = stripped.split(' ').filter(Boolean);
  if (words.length >= 2 && words.length <= maxWords) {
    return words.join(' ');
  }
  if (words.length > maxWords) {
    return words.slice(0, Math.min(maxWords, 3)).join(' ');
  }
  return deduplicateConsecutiveWords(fallbackHeadline);
}

/**
 * Enforces a short 2-to-4 word Arabic poll option label.
 */
export function enforceShortPollOption(rawOption: string, fallbackOption: string): string {
  const cleaned = sanitizeDocumentaryCopy(rawOption)
    .replace(/[()[\]—–:،.!?؟]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length >= 2 && words.length <= 4) {
    return words.join(' ');
  }
  if (words.length > 4) {
    return words.slice(0, 4).join(' ');
  }
  return fallbackOption;
}

/**
 * Guarantees a single scene narration beat has punchy documentary pacing within [minWords, maxWords].
 */
export function ensureBroadcastNarrationLength(
  rawNarration: string,
  supplementalBeat: string,
  minWords = 12,
  maxWords = 22
): string {
  let clean = sanitizeDocumentaryCopy(rawNarration);
  let words = clean.split(/\s+/).filter(Boolean);

  if (words.length < minWords) {
    const extra = sanitizeDocumentaryCopy(supplementalBeat);
    clean = `${clean}... ${extra}`.replace(/\.{4,}/g, '...');
    words = clean.split(/\s+/).filter(Boolean);
  }

  if (words.length < minWords) {
    clean = `${clean}... في التوقيت القاتل بين الخطوط.`;
    words = clean.split(/\s+/).filter(Boolean);
  }

  if (words.length > maxWords) {
    clean = `${words.slice(0, maxWords).join(' ').replace(/[،,:.\-—…]+$/, '')}.`;
  }

  return clean;
}

/**
 * Enforces the strict 55–75 total word cap across the 4 episode beats while keeping
 * every beat punchy, Arabic-clean, and free of banned greetings.
 */
export function enforceEpisodeWordBudget(
  narrations: [string, string, string, string],
  minTotal = MIN_EPISODE_WORDS,
  maxTotal = MAX_EPISODE_WORDS
): [string, string, string, string] {
  const cleaned = narrations.map((n) => sanitizeDocumentaryCopy(n)) as [
    string,
    string,
    string,
    string,
  ];

  // Ensure each beat stays within balanced per-beat caps first
  const perBeatCaps: [number, number, number, number] = [12, 22, 27, 13];
  for (let i = 0; i < 4; i++) {
    const words = cleaned[i]!.split(/\s+/).filter(Boolean);
    if (words.length > perBeatCaps[i]!) {
      cleaned[i] = `${words
        .slice(0, perBeatCaps[i]!)
        .join(' ')
        .replace(/[،,:.\-—…]+$/, '')}.`;
    }
  }

  const totalCount = (): number => cleaned.reduce((sum, s) => sum + countArabicWords(s), 0);

  // Trim proportionally from longest beats if still above maxTotal (75)
  let safety = 0;
  while (totalCount() > maxTotal && safety < 40) {
    safety += 1;
    let longestIdx = 2;
    let maxLen = 0;
    for (let i = 0; i < 4; i++) {
      const len = cleaned[i]!.split(/\s+/).filter(Boolean).length;
      const minFloor = i === 0 ? 7 : i === 3 ? 8 : 13;
      if (len > maxLen && len > minFloor) {
        maxLen = len;
        longestIdx = i;
      }
    }
    const words = cleaned[longestIdx]!.split(/\s+/).filter(Boolean);
    if (words.length <= 7) break;
    cleaned[longestIdx] = `${words
      .slice(0, words.length - 1)
      .join(' ')
      .replace(/[،,:.\-—…]+$/, '')}.`;
  }

  // Pad concisely into Beat 2 / Beat 3 if total drops below minTotal (55)
  const padPhrases = [
    'خطوة واحدة متأخرة تفتح العمق بالكامل أمام الخصم.',
    'سحب الرقيب خطوة للطرف يفتح ممر التمرير القاتل بين الخطوط.',
    'الوقفة النصف مفتوحة تمنحك زاوية تسديد نظيفة قبل وصول الضغط.',
  ];
  let padIdx = 0;
  while (totalCount() < minTotal && padIdx < padPhrases.length) {
    const targetIdx = padIdx % 2 === 0 ? 2 : 1;
    cleaned[targetIdx] = `${cleaned[targetIdx]} ${padPhrases[padIdx]}`.trim();
    padIdx += 1;
  }

  // Final guard in case padding pushed slightly over maxTotal
  while (totalCount() > maxTotal) {
    const words = cleaned[2].split(/\s+/).filter(Boolean);
    if (words.length <= 16) break;
    cleaned[2] = `${words
      .slice(0, words.length - 1)
      .join(' ')
      .replace(/[،,:.\-—…]+$/, '')}.`;
  }

  return cleaned;
}

/**
 * Normalize VFX recommendation tags so both kebab-case ('fog-of-war') and camelCase ('fogOfWar') work seamlessly.
 */
export function normalizeVfxTags(vfxList: string[]): Set<string> {
  const normalized = new Set<string>();
  for (const raw of vfxList) {
    const t = raw.trim().toLowerCase();
    normalized.add(t);
    if (t === 'fogofwar' || t === 'fog_of_war') normalized.add('fog-of-war');
    if (t === 'laserlanes' || t === 'laser_lane' || t === 'laser_lanes') normalized.add('laser-lane');
    if (t === 'ghosttrail' || t === 'ghost_trail') normalized.add('ghost-trail');
    if (t === 'scanradar' || t === 'scan_radar') normalized.add('scan-radar');
    if (t === 'elastictether' || t === 'elastic_tether') normalized.add('elastic-tether');
    if (t === 'openspace' || t === 'open_space' || t === 'openspacezone') normalized.add('open-space');
    if (t === 'threatmeter' || t === 'threat_meter') normalized.add('threat-meter');
    if (t === 'splitscreen' || t === 'split_screen') normalized.add('split-screen');
    if (t === 'povdrop' || t === 'pov_drop') normalized.add('pov-drop');
    if (t === 'balltracking' || t === 'ball_tracking') normalized.add('ball-tracking');
    if (t === 'pitchmorph' || t === 'pitch_morph') normalized.add('pitch-morph');
    if (t === 'debatetrap' || t === 'debate_trap') normalized.add('debate-trap');
  }
  return normalized;
}

interface CategoryViralDeck {
  hookHeadline: string;
  mistakeHeadline: string;
  fixHeadline: string;
  ctaHeadline: string;
  mistakeCallout: string;
  exposedZoneLabel: string;
  fixCallout: string;
  shotCallout: string;
  hookLead: string;
  mistakeNarration: string;
  fixNarration: string;
  ctaNarration: string;
  storyHookTitle: string;
  pollQuestion: string;
  pollOption1: string;
  pollOption2: string;
  viralCommentCTA: string;
}

const CATEGORY_VIRAL_DECKS: Record<IdeaCategory, CategoryViralDeck> = {
  cam_mastery: {
    hookHeadline: 'لماذا يختفي رقم 10؟',
    mistakeHeadline: 'فخ الاستلام بظهرك للمرمى',
    fixHeadline: 'سحب الرقيب والوقفة المفتوحة',
    ctaHeadline: 'منشن صانع ألعاب فريقك',
    mistakeCallout: 'رقابة خانقة',
    exposedZoneLabel: 'خطأ التمركز!',
    fixCallout: 'ممر ذهبي مفتوح',
    shotCallout: 'إنهاء قاتل',
    hookLead: 'تطلب الكرة بظهرك للمرمى؟ هكذا تقتل هجمة السداسي فوراً!',
    mistakeNarration:
      'أغلب صناع الألعاب يقفون ثابتين أمام المحور... فيغلق الرقيب زاوية الدوران ويخسر الفريق الكرة في أخطر منطقة.',
    fixNarration:
      'الحل يبدأ قبل الاستلام بثانية... مسح مزدوج وتمويه يسحب المحور خطوة للطرف، لتستلم بوقفة نصف مفتوحة وتمرر في العمق ثم تسديدة حاسمة بالزاوية.',
    ctaNarration:
      'منشن صانع الألعاب في فريقك... هل يطبق المسح قبل الاستلام أم يضيع الكرة؟ اكتب رأيك بالتعليقات.',
    storyHookTitle: 'لماذا يختفي رقم 10؟',
    pollQuestion: 'أكبر خطأ لصانع الألعاب في السداسي؟',
    pollOption1: 'الاستلام وظهره للمرمى',
    pollOption2: 'الاحتفاظ الزائد بالكرة',
    viralCommentCTA: 'منشن صانع الألعاب بفريقك: هل يمسح الملعب قبل الاستلام؟ 👇',
  },
  tactics_6v6: {
    hookHeadline: 'خطأ يدمر السداسي!',
    mistakeHeadline: 'فخ التكدس بالعمق',
    fixHeadline: 'توسيع الماسة وكسر الخط',
    ctaHeadline: 'شاركها مع فريق السداسي',
    mistakeCallout: 'زحام يقتل الهجمة',
    exposedZoneLabel: 'عمق مكشوف!',
    fixCallout: 'تمريرة كسر الخط',
    shotCallout: 'هدف محقق',
    hookLead: 'ثلاثة لاعبين فوق نفس الكرة؟ هذا الخطأ يدمر فريقك بالسداسي!',
    mistakeNarration:
      'في ملاعب السداسي الضيقة، الركض العشوائي نحو الكرة يجمع المدافعين ويغلق كل ممرات التمرير ويكشف ظهرك للمرتدة.',
    fixNarration:
      'ثبّت الجناح على الخط لتوسيع الدفاع... اسحب المحور خطوة للطرف، فينفتح الممر الذهبي بين الخطوط لتمريرة أرضية ولمسة إنهاء باردة في الشباك.',
    ctaNarration:
      'أشر إلى زميلك الذي يترك مركزه ويركض خلف الكرة، وأخبرنا بأكثر خطأ يتكرر في مبارياتكم.',
    storyHookTitle: 'خطأ يدمر ملعب السداسي!',
    pollQuestion: 'ما أكبر سبب للخسارة في مباريات السداسي؟',
    pollOption1: 'التكدس فوق الكرة',
    pollOption2: 'غياب التغطية الدفاعية',
    viralCommentCTA: 'أشر إلى زميلك الذي يترك مركزه دائماً ويركض نحو الكرة 👇',
  },
  smart_vs_average: {
    hookHeadline: 'الذكي ضد العادي 6v6',
    mistakeHeadline: 'اندفاع اللاعب العادي',
    fixHeadline: 'توقيت النقطة العمياء',
    ctaHeadline: 'أي نوع أنت بالملعب؟',
    mistakeCallout: 'ركض عشوائي',
    exposedZoneLabel: 'زاوية مغلقة!',
    fixCallout: 'تسلل خلف الرقيب',
    shotCallout: 'انفراد هادئ',
    hookLead: 'ثانية واحدة فقط تصنع الفارق بين اللاعب العادي والذكي بالسداسي!',
    mistakeNarration:
      'اللاعب العادي يركض مباشرة نحو الكرة فور رؤيتها، فيصطدم بالمدافع وتضيع زاوية التمرير قبل أن تكتمل الهجمة.',
    fixNarration:
      'اللاعب الذكي يراقب التفاتة المدافع أولاً، يتسلل خطوتين في النقطة العمياء، يستلم في المساحة المفتوحة ويمرر الكرة القاتلة لإنهاء هادئ بالمرمى.',
    ctaNarration:
      'بصراحة في فريقكم: كم لاعب يقرأ المساحة قبل التمرير؟ أشر إلى أذكى لاعب تلعب معه بالتعليقات.',
    storyHookTitle: 'الذكي ضد العادي بالسداسي!',
    pollQuestion: 'أيهما أهم في ملعب السداسي الضيق؟',
    pollOption1: 'ذكاء التحرك بدون كرة',
    pollOption2: 'سرعة المراوغة الفردية',
    viralCommentCTA: 'أشر إلى أذكى لاعب بفريق السداسي… ومن اللاعب المتسرع؟ 👇',
  },
  pro_to_6v6: {
    hookHeadline: 'تكتيك النخبة للسداسي!',
    mistakeHeadline: 'خطأ التباعد المفرط',
    fixHeadline: 'مثلث أنصاف المساحات',
    ctaHeadline: 'طبّقها في مباراتك القادمة',
    mistakeCallout: 'مسافات مقطوعة',
    exposedZoneLabel: 'عزل المهاجم!',
    fixCallout: 'نصف المساحة الذهبي',
    shotCallout: 'تسديدة الزاوية',
    hookLead: 'نسخ تكتيك الملاعب الكبيرة حرفياً في السداسي؟ وصفة مضمونة للخسارة!',
    mistakeNarration:
      'تباعد الخطوط في ملعب صغير يعزل المهاجم ويجعل التمريرة سهلة القطع لأن الضغط هنا أسرع بمرتين.',
    fixNarration:
      'الحل هو ضغط المثلث الهجومي داخل أنصاف المساحات؛ استلام سريع بين المدافع والجناح، تمريرة مقوسة خلف الظهر وتسديدة متقنة تحسم اللقطة.',
    ctaNarration:
      'هل تطبقون المثلثات في مباريات السداسي أم اللعب الفردي يغلب؟ اكتب أسلوب فريقك بالتعليقات.',
    storyHookTitle: 'سر مثلثات النخبة بالسداسي!',
    pollQuestion: 'ما هو التشكيل الأفضل في السداسي؟',
    pollOption1: 'تشكيل الماسة 1-2-1-2',
    pollOption2: 'تشكيل متوازن 2-2-1',
    viralCommentCTA: 'اكتب تشكيل فريقك المفضل في السداسي (ماسة أم 2-2-1)؟ 👇',
  },
  comedy_characters: {
    hookHeadline: 'كارثة كل مباراة سداسي!',
    mistakeHeadline: 'الكل يهاجم ولا أحد يدافع',
    fixHeadline: 'تثبيت المحور والمرتدة',
    ctaHeadline: 'أشر إلى نجم فريقكم!',
    mistakeCallout: 'فوضى دفاعية',
    exposedZoneLabel: 'مرمى مكشوف!',
    fixCallout: 'محور التوازن',
    shotCallout: 'مرتدة خاطفة',
    hookLead: 'في كل مباراة سداسي أربعة يهاجمون وصفر يدافعون... والنتيجة كارثة!',
    mistakeNarration:
      'عندما يندفع الجميع للأمام وتنقطع الكرة، تتحول الهجمة فوراً إلى انفرادين على الحارس بدون أي تغطية بالعمق.',
    fixNarration:
      'تفصيلة واحدة تقلب المباراة: لاعب واحد يثبت كمحور أمان، يقطع المرتدة ويمرر تمريرة عمودية ذهبية تضرب دفاع الخصم المندفع بهدف خاطف.',
    ctaNarration:
      'أشر إلى زميلك الذي لا يعود للدفاع أبداً وينتظر الكرة عند المرمى، وشاركه هذه القاعدة.',
    storyHookTitle: 'كارثة كل مباراة سداسي!',
    pollQuestion: 'من أكثر لاعب يتسبب بأهداف ضدكم؟',
    pollOption1: 'المهاجم الذي لا يدافع',
    pollOption2: 'المدافع المندفع دائماً',
    viralCommentCTA: 'أشر إلى زميلك الذي لا يعود للدفاع أبداً في مباريات السداسي 👇',
  },
  debate_and_maydan: {
    hookHeadline: 'اختبار ذكاء السداسي!',
    mistakeHeadline: 'فخ التمريرة المكشوفة',
    fixHeadline: 'خدعة الزاوية العكسية',
    ctaHeadline: 'ما هو قرارك التكتيكي؟',
    mistakeCallout: 'خيار مكشوف',
    exposedZoneLabel: 'توقعها المدافع!',
    fixCallout: 'ممر عكسي قاتل',
    shotCallout: 'هدف الحسم',
    hookLead: 'المدافع ينتظر تمريرتك قبل أن تلمس الكرة! هل تقع بالفخ؟',
    mistakeNarration:
      'أغلب اللاعبين يختارون التمريرة المباشرة المكشوفة نحو الجناح، وهو بالضبط المسار الذي يغلقه المدافع لقطع الهجمة فوراً.',
    fixNarration:
      'اقرأ ميلان جسد المدافع أولاً؛ تمويه بسيط بنظرة للطرف يجبره على التحرك، لتضرب الممر العكسي الذهبي في العمق وتنهي الكرة بالشباك.',
    ctaNarration:
      'لو كنت مكان رقم 10 في هذه اللقطة، هل تمرر للعمق أم تسدد مباشرة؟ اكتب قرارك بالتعليقات.',
    storyHookTitle: 'ما قرارك بهذه اللقطة؟',
    pollQuestion: 'لو كانت الكرة معك هنا، ما قرارك؟',
    pollOption1: 'تمريرة بالعمق العكسي',
    pollOption2: 'تسديدة مباشرة للمرمى',
    viralCommentCTA: 'لو كنت مكان رقم 10: تمرر بالعمق أم تسدد مباشرة؟ اكتب قرارك 👇',
  },
};

export function buildStandard6v6Players(): PlayerToken[] {
  return [
    { id: 'h1', number: 1, team: 'home', role: 'GK', x: 0.5, y: 0.92 },
    { id: 'h4', number: 4, team: 'home', role: 'CB', x: 0.3, y: 0.74 },
    { id: 'h6', number: 6, team: 'home', role: 'CDM', x: 0.7, y: 0.72 },
    { id: 'h10', number: 10, team: 'home', role: 'CAM', x: 0.5, y: 0.52, highlight: true, facingDeg: -90 },
    { id: 'h7', number: 7, team: 'home', role: 'RW', x: 0.82, y: 0.36 },
    { id: 'h9', number: 9, team: 'home', role: 'ST', x: 0.42, y: 0.24 },
    { id: 'a4', number: 4, team: 'away', role: 'CB', x: 0.38, y: 0.28, facingDeg: 90 },
    { id: 'a5', number: 5, team: 'away', role: 'CB', x: 0.64, y: 0.28, facingDeg: 90 },
    { id: 'a6', number: 6, team: 'away', role: 'CDM', x: 0.5, y: 0.44, facingDeg: 95 },
    { id: 'a8', number: 8, team: 'away', role: 'CM', x: 0.26, y: 0.48, facingDeg: 85 },
  ];
}

/**
 * Builds a tightly coupled StoryTeaser object where storyHookTitle (<=5 words),
 * pollQuestion, pollOption1, pollOption2 (2-4 words each), and viralCommentCTA
 * logically align with the episode topic & category.
 */
export function buildCoupledStoryTeaser(
  idea: Pick<IdeaBlueprint, 'category' | 'title' | 'pinnedComment'>,
  override?: Partial<StoryTeaser>
): StoryTeaser {
  const deck = CATEGORY_VIRAL_DECKS[idea.category] ?? CATEGORY_VIRAL_DECKS.cam_mastery;
  const rawTitle = override?.storyHookTitle?.trim() || deck.storyHookTitle;
  const storyHookTitle = enforceShortHeadline(rawTitle, deck.storyHookTitle, 5);
  const pollQuestion = sanitizeDocumentaryCopy(
    override?.pollQuestion?.trim() || deck.pollQuestion
  );
  const pollOption1 = enforceShortPollOption(
    override?.pollOption1?.trim() || deck.pollOption1,
    deck.pollOption1
  );
  const pollOption2 = enforceShortPollOption(
    override?.pollOption2?.trim() || deck.pollOption2,
    deck.pollOption2
  );
  const viralCommentCTA = sanitizeDocumentaryCopy(
    override?.viralCommentCTA?.trim() || deck.viralCommentCTA || idea.pinnedComment
  );

  return {
    storyHookTitle: formatRtlCanvasText(storyHookTitle).replace(/\u200F/g, ''),
    pollQuestion,
    pollOption1,
    pollOption2,
    viralCommentCTA,
  };
}

export function buildSceneVfxForStage(
  vfxList: string[],
  question: string,
  stage: 'mistake' | 'fix'
): SceneVfxConfig {
  const tags = normalizeVfxTags(vfxList);
  const has = (tag: string): boolean => tags.has(tag);

  if (stage === 'mistake') {
    return {
      // Pulsing Crimson-Red exposed space on Beat 2 (The Mistake)
      openSpaceZones: [
        {
          id: 'osz-mistake-exposed',
          label: 'مساحة مكشوفة!',
          color: 'danger',
          startRatio: 0.08,
          endRatio: 0.96,
          points: [
            { x: 0.34, y: 0.36 },
            { x: 0.66, y: 0.36 },
            { x: 0.64, y: 0.56 },
            { x: 0.36, y: 0.56 },
          ],
          targetMorphPoints: [
            { x: 0.31, y: 0.34 },
            { x: 0.69, y: 0.34 },
            { x: 0.66, y: 0.58 },
            { x: 0.34, y: 0.58 },
          ],
        },
      ],
      fogOfWar: has('fog-of-war')
        ? {
            enabled: true,
            defenderIds: ['a4', 'a5', 'a6'],
            coneSpreadDeg: 68,
            coneLengthNorm: 0.34,
            darknessOpacity: 0.68,
            blindspotTargetPlayerId: 'h10',
            blindspotLabel: 'نقطة عمياء 👁️',
          }
        : undefined,
      elasticTethers: has('elastic-tether')
        ? [
            {
              id: 'et-mistake',
              fromPlayerId: 'a6',
              toPlayerId: 'h10',
              startRatio: 0.08,
              endRatio: 0.92,
              label: 'رقابة لصيقة',
            },
          ]
        : undefined,
      cameraRig: {
        mode: 'smart-auto',
        povTargetPlayerId: 'h10',
        zoomLevel: 1.38,
        enableImpactShake: true,
      },
      threatMeter: has('threat-meter')
        ? {
            enabled: true,
            label: 'نسبة الخطورة',
            keyframes: [
              { atRatio: 0, percent: 18 },
              { atRatio: 0.75, percent: 12 },
            ],
          }
        : undefined,
    };
  }

  // Beat 3: The Tactical Fix (Champagne-Gold passing lanes, open space, smart-auto full pitch -> shot zoom)
  return {
    openSpaceZones: [
      {
        id: 'osz-fix-corridor',
        label: 'ممر ذهبي مفتوح!',
        color: 'accent',
        startRatio: 0.14,
        endRatio: 0.94,
        points: [
          { x: 0.52, y: 0.32 },
          { x: 0.78, y: 0.24 },
          { x: 0.76, y: 0.44 },
          { x: 0.48, y: 0.42 },
        ],
        targetMorphPoints: [
          { x: 0.48, y: 0.2 },
          { x: 0.82, y: 0.16 },
          { x: 0.78, y: 0.36 },
          { x: 0.46, y: 0.34 },
        ],
      },
    ],
    laserLanes: has('laser-lane')
      ? [
          {
            id: 'll-fix',
            fromDefenderId: 'a4',
            toDefenderId: 'a5',
            breakAtSec: 3.4,
            corridorTarget: { x: 0.5, y: 0.14 },
            corridorWidthNorm: 0.095,
          },
        ]
      : undefined,
    ghostTrails: has('ghost-trail')
      ? [
          {
            id: 'gt-fix',
            playerId: 'h10',
            feintAtRatio: 0.14,
            endRatio: 0.55,
            fakeDirection: { x: 0.3, y: 0.5 },
            burstDirection: { x: 0.64, y: 0.36 },
          },
        ]
      : undefined,
    scanRadars: has('scan-radar')
      ? [
          {
            id: 'sr-fix',
            playerId: 'h10',
            triggerRatio: 0.08,
            durationSec: 0.75,
            tags: ['خصم 1.5م ⚠️', 'ممر مفتوح ✅'],
          },
        ]
      : undefined,
    pitchScaleMorph: has('pitch-morph')
      ? {
          enabled: true,
          fromFormat: '11v11',
          toFormat: '6v6',
          startRatio: 0.08,
          endRatio: 0.42,
        }
      : undefined,
    cameraRig: {
      mode: has('pov-drop') ? 'pov-drop' : 'smart-auto',
      povTargetPlayerId: 'h10',
      povStartRatio: 0.14,
      povEndRatio: 0.52,
      zoomLevel: 1.32,
      slowMoStartRatio: has('ball-tracking') ? 0.56 : undefined,
      slowMoEndRatio: has('ball-tracking') ? 0.74 : undefined,
      slowMoFactor: 0.35,
      enableImpactShake: true,
    },
    threatMeter: has('threat-meter')
      ? {
          enabled: true,
          label: 'نسبة الخطورة',
          keyframes: [
            { atRatio: 0, percent: 26 },
            { atRatio: 0.48, percent: 68 },
            { atRatio: 0.88, percent: 95, label: 'هدف محقق ⚡' },
          ],
        }
      : undefined,
    debateTrap: has('debate-trap')
      ? {
          enabled: true,
          triggerAtSec: 2.2,
          pauseDurationSec: 2.2,
          question,
          optionA: 'خيار A: تمريرة بالعمق',
          optionB: 'خيار B: سحب الرقيب للطرف',
          leaveOpenForComments: true,
        }
      : undefined,
  };
}

/**
 * Deterministically builds a strict 4-beat, 31.0-second (strictly within 25s–35s)
 * high-retention viral 6v6 ReelProject with 55–75 Arabic words total, Frame-0 motion,
 * Smart Auto-Camera, Crimson Mistake -> Gold Fix choreography, and coupled StoryTeaser.
 */
export function buildBroadcastProjectFromIdea(
  idea: IdeaBlueprint,
  baseBrand: BrandConfig
): ReelProject {
  const deck = CATEGORY_VIRAL_DECKS[idea.category] ?? CATEGORY_VIRAL_DECKS.cam_mastery;
  const basePlayers = buildStandard6v6Players();
  const normalizedTags = normalizeVfxTags(idea.recommendedVfx);
  const isSplit = normalizedTags.has('split-screen') || idea.category === 'smart_vs_average';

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

  const cleanShock = sanitizeDocumentaryCopy(idea.hookOptions.shock);
  const cleanCuriosity = sanitizeDocumentaryCopy(idea.hookOptions.curiosity);
  const hookShortTitle = enforceShortHeadline(idea.title, deck.hookHeadline, 5);
  const storyTeaser = buildCoupledStoryTeaser(idea, idea.storyTeaser);

  // Enforce strict 55–75 Arabic words total across the 4 exact beats
  const [beat1Narration, beat2Narration, beat3Narration, beat4Narration] =
    enforceEpisodeWordBudget([
      cleanShock.split(/\s+/).length >= 6 && cleanShock.split(/\s+/).length <= 13
        ? cleanShock
        : deck.hookLead,
      deck.mistakeNarration,
      deck.fixNarration,
      deck.ctaNarration,
    ]);

  // 4 Exact Time-Locked Beats = 3,000 + 9,000 + 13,000 + 6,000 = 31,000ms (31.0s, strictly 25s–35s)
  const scenes: ReelScene[] = [
    // Beat 1 (0s–3s | Hook): Immediate Frame-0 motion + punchy <=5-word Arabic headline
    {
      id: `${idea.id}-beat-1`,
      kind: 'intro_3d',
      beatRole: 'hook',
      badge: '01',
      title: hookShortTitle,
      subtitle: 'تحليل سداسي سريع • 6 ضد 6',
      narrationText: beat1Narration,
      durationMs: 3000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: basePlayers,
      events: [
        {
          id: 'e-b1-pass',
          type: 'pass',
          startRatio: 0,
          endRatio: 0.72,
          from: { x: 0.3, y: 0.74 },
          to: { x: 0.5, y: 0.52 },
          curveOffset: 0.08,
        },
        {
          id: 'e-b1-run',
          type: 'run',
          startRatio: 0,
          endRatio: 0.85,
          from: { x: 0.5, y: 0.54 },
          to: { x: 0.56, y: 0.44 },
          playerId: 'h10',
        },
        { id: 'e-b1-pulse', type: 'pulse', startRatio: 0, endRatio: 0.92, x: 0.5, y: 0.52 },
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

    // Beat 2 (3s–12s | The Mistake): Glowing crimson arrows, pulsing exposed space, error marker & auto-zoom (1.3x–1.45x)
    {
      id: `${idea.id}-beat-2`,
      kind: isSplit ? 'split_screen' : 'tactical',
      beatRole: 'mistake',
      mode: isSplit ? 'split-screen' : 'standard',
      badge: '02',
      title: enforceShortHeadline(deck.mistakeHeadline, 'الخطأ القاتل بالسداسي', 5),
      subtitle: cleanCuriosity,
      narrationText: beat2Narration,
      durationMs: 9000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: mistakePlayers,
      events: [
        {
          id: 'e-b2-err-pass',
          type: 'pass',
          startRatio: 0.06,
          endRatio: 0.48,
          from: { x: 0.3, y: 0.74 },
          to: { x: 0.5, y: 0.44 },
          curveOffset: 0.04,
        },
        {
          id: 'e-b2-err-run',
          type: 'run',
          startRatio: 0.14,
          endRatio: 0.65,
          from: { x: 0.5, y: 0.5 },
          to: { x: 0.5, y: 0.44 },
          playerId: 'h10',
        },
        {
          id: 'e-b2-err-counter',
          type: 'pass',
          startRatio: 0.52,
          endRatio: 0.92,
          from: { x: 0.5, y: 0.44 },
          to: { x: 0.38, y: 0.66 },
          curveOffset: -0.08,
        },
        {
          id: 'e-b2-err-callout',
          type: 'callout',
          startRatio: 0.18,
          endRatio: 0.94,
          x: 0.5,
          y: 0.44,
          text: deck.mistakeCallout,
          emoji: '❌',
          tone: 'danger',
        },
      ],
      splitScreenConfig: isSplit
        ? {
            enabled: true,
            topLabel: 'اللاعب العادي ❌',
            bottomLabel: 'اللاعب الذكي ✅',
            topPlayers: mistakePlayers,
            bottomPlayers: fixPlayers,
            topEvents: [
              {
                id: 'sp-top-1',
                type: 'pass',
                startRatio: 0.1,
                endRatio: 0.68,
                from: { x: 0.5, y: 0.52 },
                to: { x: 0.5, y: 0.44 },
                curveOffset: 0,
              },
              {
                id: 'sp-top-c',
                type: 'callout',
                startRatio: 0.22,
                endRatio: 0.92,
                x: 0.5,
                y: 0.42,
                text: deck.mistakeCallout,
                emoji: '❌',
                tone: 'danger',
              },
            ],
            bottomEvents: [
              {
                id: 'sp-bot-1',
                type: 'pass',
                startRatio: 0.14,
                endRatio: 0.72,
                from: { x: 0.62, y: 0.38 },
                to: { x: 0.44, y: 0.16 },
                curveOffset: -0.14,
              },
              {
                id: 'sp-bot-c',
                type: 'callout',
                startRatio: 0.26,
                endRatio: 0.92,
                x: 0.62,
                y: 0.35,
                text: deck.fixCallout,
                emoji: '✅',
                tone: 'accent',
              },
            ],
          }
        : undefined,
      vfx: buildSceneVfxForStage(idea.recommendedVfx, storyTeaser.pollQuestion, 'mistake'),
    },

    // Beat 3 (12s–25s | The Tactical Fix): Full-pitch gold passing lanes -> subtle zoom on decisive pass/shot
    {
      id: `${idea.id}-beat-3`,
      kind: 'tactical',
      beatRole: 'fix',
      badge: '03',
      title: enforceShortHeadline(deck.fixHeadline, 'الحل التكتيكي الذكي', 5),
      subtitle: 'فتح المساحة والتمريرة الحاسمة',
      narrationText: beat3Narration,
      durationMs: 13000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: fixPlayers,
      events: [
        {
          id: 'e-b3-vision',
          type: 'vision_cone',
          startRatio: 0.04,
          endRatio: 0.42,
          origin: { x: 0.62, y: 0.38 },
          angleDeg: -72,
          spreadDeg: 62,
          length: 0.34,
        },
        {
          id: 'e-b3-run-cam',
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
          id: 'e-b3-pass-1',
          type: 'pass',
          startRatio: 0.24,
          endRatio: 0.52,
          from: { x: 0.7, y: 0.72 },
          to: { x: 0.62, y: 0.38 },
          curveOffset: -0.1,
        },
        {
          id: 'e-b3-pass-2',
          type: 'pass',
          startRatio: 0.52,
          endRatio: 0.74,
          from: { x: 0.62, y: 0.38 },
          to: { x: 0.44, y: 0.16 },
          curveOffset: -0.14,
        },
        {
          id: 'e-b3-shot',
          type: 'shot',
          startRatio: 0.74,
          endRatio: 0.96,
          from: { x: 0.44, y: 0.16 },
          to: { x: 0.5, y: 0.02 },
          curveOffset: 0.15,
          targetCorner: 'top_right',
        },
        {
          id: 'e-b3-callout-fix',
          type: 'callout',
          startRatio: 0.26,
          endRatio: 0.64,
          x: 0.62,
          y: 0.32,
          text: deck.fixCallout,
          emoji: '✨',
          tone: 'accent',
        },
        {
          id: 'e-b3-callout-shot',
          type: 'callout',
          startRatio: 0.68,
          endRatio: 0.96,
          x: 0.44,
          y: 0.14,
          text: deck.shotCallout,
          emoji: '🎯',
          tone: 'accent',
        },
      ],
      vfx: buildSceneVfxForStage(idea.recommendedVfx, storyTeaser.pollQuestion, 'fix'),
    },

    // Beat 4 (25s–31s | Viral Comment CTA): Debate-sparking viralCommentCTA + Maydan logo + subtle profile cue
    {
      id: `${idea.id}-beat-4`,
      kind: 'outro',
      beatRole: 'cta',
      badge: '04',
      title: enforceShortHeadline(deck.ctaHeadline, 'شاركنا رأيك بالتعليقات', 5),
      subtitle: storyTeaser.viralCommentCTA,
      narrationText: beat4Narration,
      durationMs: 6000,
      paddingMs: DEFAULT_VIRAL_BEAT_PADDING_MS,
      players: basePlayers,
      events: [],
    },
  ];

  const activeDualMode = loadPersistedDualTheme();
  const themedBrand = applyDualThemeBrandDefaults(baseBrand, activeDualMode);

  return {
    id: `proj-${idea.id}-${Date.now()}`,
    name: idea.title.replace(/\{\{|\}\}/g, ''),
    updatedAt: Date.now(),
    format: idea.category === 'pro_to_6v6' ? '11v11' : '6v6',
    themeId: activeDualMode,
    loopSeamless: true,
    enableKineticCaptions: true,
    hookTitleVariantA: idea.hookOptions.shock,
    hookTitleVariantB: idea.hookOptions.curiosity,
    loopBridge: idea.loopBridge,
    hiddenDetailHook: {
      enabled: true,
      targetPlayerNumber: 7,
      targetTimeSec: 4,
      promptText: 'هل لاحظت تحرك رقم 7 في الثانية 4؟ أعد اللقطة 👀',
    },
    launchPack: {
      ideaId: idea.id,
      coverTitles: idea.hookOptions,
      storyTeaser,
      seoCaption: idea.seoCaption,
      pinnedComment: storyTeaser.viralCommentCTA || idea.pinnedComment,
      altText: idea.altText,
      instagramTopics: idea.instagramTopics,
      seoFilename: idea.seoFilename,
    },
    brand: {
      ...themedBrand,
      seriesTag: idea.seriesTag,
      showTopProgressBar: true,
      promoCtaText: storyTeaser.viralCommentCTA,
      shareBaitText: storyTeaser.viralCommentCTA,
      showMaydanPlug: false,
      maydanPlugText: 'رتّب فريقك السداسي مجاناً على تطبيق ميدان • الرابط بالبايو',
    },
    scenes,
  };
}

export interface AiSceneBeat {
  title?: string;
  subtitle?: string;
  narrationText?: string;
  durationMs?: number;
}

/**
 * Merges AI-generated 4-beat (or legacy multi-beat) viral copy onto the 4-beat tactical project
 * while strictly enforcing:
 * - <= 5 word hook headline (and concise beat titles)
 * - 55 to 75 Arabic words total across the episode
 * - zero forbidden greetings/clichés
 * - hard total duration between 25,000ms and 35,000ms
 * - optional coupled StoryTeaser metadata
 */
export function applyAiScriptDeckToProject(
  project: ReelProject,
  aiBeats?: AiSceneBeat[],
  storyTeaserOverride?: Partial<StoryTeaser>
): ReelProject {
  const beatCount = project.scenes.length;
  const hasBeats = Array.isArray(aiBeats) && aiBeats.length >= 4;

  const mergedScenes = project.scenes.map((scene, idx) => {
    const beat = hasBeats ? aiBeats[idx] : undefined;
    if (!beat) return scene;

    const cleanHeadline = beat.title
      ? enforceShortHeadline(beat.title, scene.title.replace(/\{\{|\}\}/g, ''), idx === 0 ? 5 : 4)
      : scene.title.replace(/\{\{|\}\}/g, '');

    const cleanSubtitle = beat.subtitle
      ? sanitizeDocumentaryCopy(beat.subtitle).slice(0, 140)
      : scene.subtitle;

    const cleanNarration = beat.narrationText
      ? sanitizeDocumentaryCopy(beat.narrationText) || scene.narrationText
      : scene.narrationText;

    const minBeatMs = idx === 0 ? 2400 : idx === 1 ? 7500 : idx === 2 ? 10500 : 4500;
    const maxBeatMs = idx === 0 ? 3200 : idx === 1 ? 10000 : idx === 2 ? 14000 : 7500;
    const boundedDuration =
      typeof beat.durationMs === 'number' && Number.isFinite(beat.durationMs)
        ? Math.max(minBeatMs, Math.min(maxBeatMs, Math.round(beat.durationMs)))
        : scene.durationMs;

    return {
      ...scene,
      title: cleanHeadline,
      subtitle: cleanSubtitle || scene.subtitle,
      narrationText: cleanNarration,
      durationMs: boundedDuration,
      paddingMs: Math.min(scene.paddingMs, DEFAULT_VIRAL_BEAT_PADDING_MS),
    };
  });

  // Enforce 55–75 word budget when we have the 4-beat structure
  let finalScenes = mergedScenes;
  if (beatCount === 4) {
    const budgeted = enforceEpisodeWordBudget([
      mergedScenes[0]!.narrationText,
      mergedScenes[1]!.narrationText,
      mergedScenes[2]!.narrationText,
      mergedScenes[3]!.narrationText,
    ]);
    finalScenes = mergedScenes.map((s, idx) => ({
      ...s,
      narrationText: budgeted[idx] ?? s.narrationText,
    }));
  }

  // Enforce hard 25s–35s total duration
  const totalMs = finalScenes.reduce((acc, s) => acc + s.durationMs, 0);
  if (totalMs < MIN_EPISODE_DURATION_MS || totalMs > MAX_EPISODE_DURATION_MS) {
    const defaultDurs = [3000, 9000, 13000, 6000];
    finalScenes = finalScenes.map((s, idx) => ({
      ...s,
      durationMs:
        beatCount === 4 ? defaultDurs[idx]! : project.scenes[idx]?.durationMs ?? s.durationMs,
    }));
  }

  // Merge optional StoryTeaser updates onto LaunchPack & Beat 4 CTA
  const mergedStoryTeaser = storyTeaserOverride
    ? buildCoupledStoryTeaser(
        {
          category: 'tactics_6v6',
          title: project.name,
          pinnedComment: project.launchPack?.pinnedComment ?? '',
        },
        {
          ...project.launchPack?.storyTeaser,
          ...storyTeaserOverride,
        }
      )
    : project.launchPack?.storyTeaser;

  if (mergedStoryTeaser && finalScenes.length >= 4) {
    const lastIdx = finalScenes.length - 1;
    finalScenes[lastIdx] = {
      ...finalScenes[lastIdx]!,
      subtitle: mergedStoryTeaser.viralCommentCTA,
    };
  }

  return {
    ...project,
    launchPack: project.launchPack
      ? {
          ...project.launchPack,
          storyTeaser: mergedStoryTeaser,
          pinnedComment: mergedStoryTeaser?.viralCommentCTA || project.launchPack.pinnedComment,
        }
      : project.launchPack,
    brand: mergedStoryTeaser
      ? {
          ...project.brand,
          promoCtaText: mergedStoryTeaser.viralCommentCTA,
          shareBaitText: mergedStoryTeaser.viralCommentCTA,
        }
      : project.brand,
    scenes: finalScenes,
  };
}
