import {
  applyDualThemeBrandDefaults,
  loadPersistedDualTheme,
} from '../engine/themes';
import type {
  BrandConfig,
  PlayerToken,
  ReelProject,
  ReelScene,
  SceneVfxConfig,
} from '../schema/projectSchema';
import type { IdeaBlueprint, IdeaCategory } from './ideaVault';

/**
 * Forbidden robotic AI clichés that destroy retention on frame 1.
 */
export const FORBIDDEN_AI_CLICHES: readonly string[] = [
  'في عالم كرة القدم',
  'اليوم سنتحدث عن',
  'اليوم بدي اشرح',
  'هذا التكتيك المذهل',
  'مرحباً بكم',
  'أهلاً بكم',
  'في الختام',
  'دعونا نتعرف',
  'سنتعرف اليوم',
  'في هذا الفيديو',
];

/**
 * Strict Broadcast-Documentary & Viral Reels Copywriting System Prompt
 * used by the AI Scene & Script Factory.
 */
export const PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT = `أنت كاتب سيناريو ومخرج وثائقي كروي محترف متخصص في ريلز التكتيك السريعة (1080x1920).
التزم بالقواعد الصارمة التالية في كل مشهد:
1. ممنوع منعاً باتاً أي مقدمات أو كليشيهات ذكاء اصطناعي مثل: "في عالم كرة القدم"، "اليوم سنتحدث عن"، "هذا التكتيك المذهل"، "مرحباً بكم"، أو "في الختام". ابدأ فوراً من الإطار الأول بتوتر تكتيكي، خطأ شائع، أو حقيقة صادمة.
2. كتابة للأذن بإيقاع وثائقي (Broadcast Rhythm): جمل قصيرة وحادة (5 إلى 9 كلمات في كل نبضة) تفصل بينها وقفات درامية طبيعية (...) ليبدو الإلقاء الصوتي واثقاً وسينمائياً، بمجموع 12 إلى 22 كلمة لكل مشهد.
3. مصطلحات كروية عربية أصيلة بفصحى بيضاء معاصرة: استخدم مصطلحات دقيقة مثل "بين الخطوط"، "النقطة العمياء"، "سحب الرقيب"، "التوقيت القاتل"، "فتح زاوية التمرير"، "الوقفة النصف مفتوحة".
4. عناوين الشاشة (title) والنداءات البصرية (callouts): قصيرة جداً (كلمتان إلى 4 كلمات كحد أقصى مثل: "فخ المراقبة"، "النقطة العمياء"، "انكسار الخط!"، "التوقيت القاتل") لتُقرأ في 0.4 ثانية دون منافسة الصوت.
5. هيكل الريل الكامل من 6 إلى 7 مشاهد بمدة إجمالية بين 26 و38 ثانية:
   - المشهد 1 (Hook - 2.4s): كسر النمط وكشف الخطأ أو السر فوراً.
   - المشهد 2 (The Trap - 5.0s): الخطأ الذي يقع فيه 90% من اللاعبين ولماذا يقتل الهجمة.
   - المشهد 3 (The Shift - 5.2s): التفصيلة الخفية (مسح مزدوج، تمويه جسد، أو تحرك في النقطة العمياء).
   - المشهد 4 (The Opening - 5.5s): انهيار التغطية الدفاعية وانفتاح ممر التمرير القاتل.
   - المشهد 5 (The Execution - 5.0s): لحظة الحسم بتمريرة مقوسة بين الخطوط وإنهاء R2 في الزاوية.
   - المشهد 6 (Pro Rules - 4.2s): 3 قواعد تكتيكية سريعة للتطبيق الفوري.
   - المشهد 7 (The Loop / CTA - 3.9s): خلاصة حاسمة تنتهي بجملة الجسر التي تتصل عضوياً ببداية المشهد الأول.`;

/**
 * Strips any forbidden AI clichés from Arabic narration or titles and ensures clean documentary punctuation.
 */
export function sanitizeDocumentaryCopy(raw: string): string {
  let cleaned = raw.replace(/\{\{|\}\}/g, '').trim();
  for (const cliche of FORBIDDEN_AI_CLICHES) {
    const regex = new RegExp(cliche.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    cleaned = cleaned.replace(regex, '');
  }
  cleaned = cleaned
    .replace(/^[\s،,:.\-—]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

/**
 * Enforces an ultra-short 2-to-4 word punchy headline for on-screen display.
 */
export function enforceShortHeadline(rawTitle: string, fallbackHeadline: string): string {
  const stripped = sanitizeDocumentaryCopy(rawTitle.replace(/\{\{|\}\}/g, ''))
    .replace(/[()[\]—–:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = stripped.split(' ').filter(Boolean);
  if (words.length >= 2 && words.length <= 4) {
    return words.join(' ');
  }
  if (words.length > 4) {
    return words.slice(0, 3).join(' ');
  }
  return fallbackHeadline;
}

/**
 * Guarantees every scene narration has 12 to 22 punchy Arabic documentary words with dramatic pauses (...).
 */
export function ensureBroadcastNarrationLength(rawNarration: string, supplementalBeat: string): string {
  let clean = sanitizeDocumentaryCopy(rawNarration);
  let words = clean.split(/\s+/).filter(Boolean);

  if (words.length < 12) {
    const extra = sanitizeDocumentaryCopy(supplementalBeat);
    clean = `${clean}... ${extra}`.replace(/\.{4,}/g, '...');
    words = clean.split(/\s+/).filter(Boolean);
  }

  if (words.length < 12) {
    clean = `${clean}... في التوقيت القاتل بين الخطوط.`;
    words = clean.split(/\s+/).filter(Boolean);
  }

  if (words.length > 22) {
    clean = `${words.slice(0, 21).join(' ')}.`;
  }

  return clean;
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

interface CategoryCopyDeck {
  hookHeadline: string;
  trapHeadline: string;
  shiftHeadline: string;
  openingHeadline: string;
  executionHeadline: string;
  rulesHeadline: string;
  loopHeadline: string;
  trapCalloutWrong: string;
  trapCalloutRight: string;
  shiftCallout: string;
  openingCallout: string;
  executionCallout: string;
  trapBeatPrefix: string;
  shiftBeatCore: string;
  openingBeatCore: string;
  executionBeatCore: string;
  rulesNarration: string;
  checklist: [
    { text: string; accentWord: string },
    { text: string; accentWord: string },
    { text: string; accentWord: string },
  ];
}

const CATEGORY_COPY_DECKS: Record<IdeaCategory, CategoryCopyDeck> = {
  cam_mastery: {
    hookHeadline: 'خديعة صانع الألعاب',
    trapHeadline: 'فخ المراقبة اللصيقة',
    shiftHeadline: 'سر النقطة العمياء',
    openingHeadline: 'انكسار خط الوسط!',
    executionHeadline: 'التمريرة القاتلة R2',
    rulesHeadline: 'قواعد الرقم 10',
    loopHeadline: 'حسم الهجمة بلمسة',
    trapCalloutWrong: 'رقابة خانقة',
    trapCalloutRight: 'وقفة نصف مفتوحة',
    shiftCallout: 'مسح مزدوج',
    openingCallout: 'ممر التمرير',
    executionCallout: 'توقيت قاتل',
    trapBeatPrefix:
      'أغلب اللاعبين يطلبون الكرة في قدمهم وظهرهم للمرمى... فيغلق المحور زاوية الدوران فوراً.',
    shiftBeatCore:
      'السر يبدأ قبل الاستلام بثانية... مسح مزدوج خلف الكتف وتمويه جسد يسقط الرقيب في الاتجاه الخاطئ.',
    openingBeatCore:
      'بمجرد سحب المحور خطوة للطرف... ينكسر خط الوسط وينفتح الممر الأخضر بين الخطوط تماماً.',
    executionBeatCore:
      'استلام بالوقفة النصف مفتوحة... تمريرة مقوسة تضرب النقطة العمياء، وإنهاء حاسم في الزاوية البعيدة.',
    rulesNarration:
      'امسح الملعب قبل تحرك الكرة... استلم بوقفة نصف مفتوحة... واضرب الممر المفتوح بالتوقيت القاتل.',
    checklist: [
      { text: 'امسح الملعب مرتين قبل وصول الكرة لقدمك', accentWord: 'امسح' },
      { text: 'اسحب الرقيب بتمويه الجسد في النقطة العمياء', accentWord: 'العمياء' },
      { text: 'استلم بالوقفة النصف مفتوحة واكسر الخط بلمسة', accentWord: 'النصف' },
    ],
  },
  tactics_6v6: {
    hookHeadline: 'هندسة ملعب السداسي',
    trapHeadline: 'فخ التكدس بالعمق',
    shiftHeadline: 'سحب الرقيب للطرف',
    openingHeadline: 'خلق المساحة المفتوحة',
    executionHeadline: 'الاختراق والتسديد',
    rulesHeadline: 'مفاتيح السداسي 6v6',
    loopHeadline: 'منظومة السداسي الذكية',
    trapCalloutWrong: 'زحام بالعمق',
    trapCalloutRight: 'توسيع الماسة',
    shiftCallout: 'سحب الرقيب',
    openingCallout: 'مساحة خالية',
    executionCallout: 'إنهاء حاسم',
    trapBeatPrefix:
      'في ملاعب السداسي الضيقة، الركض العشوائي نحو الكرة يجمع المدافعين... ويغلق كل ممرات التمرير.',
    shiftBeatCore:
      'الحل هو تثبيت الجناح على الخط لسحب الرقيب... بينما يتحرك صانع الألعاب بهدوء بين الخطوط.',
    openingBeatCore:
      'هذا التباعد الهندسي يجبر دفاع الخصم على الانقسام... فيظهر ممر ليزري مباشر نحو منطقة الجزاء.',
    executionBeatCore:
      'تمريرة أرضية سريعة تكسر خط الضغط الأول... لمسة تحضير للجناح القادم من الخلف وهدف محقق.',
    rulesNarration:
      'وسّع الملعب لتفكيك التكتل... اسحب المحور خارج منطقته... واستغل الممر المفتوح بلمستين فقط.',
    checklist: [
      { text: 'ثبّت الجناحين على الخط لتوسيع دفاع الخصم', accentWord: 'توسيع' },
      { text: 'اسحب المحور خارج العمق بتحرك وهمي', accentWord: 'اسحب' },
      { text: 'اخترق المساحة المفتوحة بلمستين دون تباطؤ', accentWord: 'المساحة' },
    ],
  },
  smart_vs_average: {
    hookHeadline: 'الذكي ضد العادي',
    trapHeadline: 'خطأ اللاعب العادي',
    shiftHeadline: 'قراءة اللاعب الذكي',
    openingHeadline: 'فارق التوقيت والزاوية',
    executionHeadline: 'حسم الانفراد بهدوء',
    rulesHeadline: 'عقلية اللاعب الذكي',
    loopHeadline: 'فارق الذكاء الكروي',
    trapCalloutWrong: 'قرار متسرع',
    trapCalloutRight: 'تأخير ذكي',
    shiftCallout: 'قراءة المدافع',
    openingCallout: 'زاوية مفتوحة',
    executionCallout: 'حسم هادئ',
    trapBeatPrefix:
      'اللاعب العادي يركض نحو الكرة فور رؤيتها... فيصطدم بالمدافع ويفقد زاوية التمرير في ثانية.',
    shiftBeatCore:
      'أما اللاعب الذكي فيقرأ اتجاه نظر المدافع أولاً... ويتسلل خلف ظهره في اللحظة التي يلتفت فيها للكرة.',
    openingBeatCore:
      'خطوتان فقط في التوقيت الصحيح تخرجان الرقيب من اللقطة... وتفتحان زاوية تمرير صافية تماماً.',
    executionBeatCore:
      'استلام هادئ بعيداً عن متناول القدم... تثبيت الحارس بنظرة مخادعة ووضع الكرة في الشباك.',
    rulesNarration:
      'لا تركض نحو الزحام... انتظر لحظة انشغال المدافع بالكرة... واطلب التمريرة في المساحة الفارغة.',
    checklist: [
      { text: 'راقب اتجاه جسد المدافع قبل أن تبدأ الركض', accentWord: 'جسد' },
      { text: 'تحرك في اللحظة التي ينظر فيها الرقيب للكرة', accentWord: 'ينظر' },
      { text: 'اطلب الكرة في المساحة لا في قدمك تحت الضغط', accentWord: 'المساحة' },
    ],
  },
  pro_to_6v6: {
    hookHeadline: 'تكتيك المحترفين للسداسي',
    trapHeadline: 'فخ النسخ العشوائي',
    shiftHeadline: 'تحويل الملعب 6v6',
    openingHeadline: 'أنصاف المساحات القاتلة',
    executionHeadline: 'تنفيذ بمستوى الأبطال',
    rulesHeadline: 'خلاصة التكييف التكتيكي',
    loopHeadline: 'تكتيك النخبة بملعبكم',
    trapCalloutWrong: 'تباعد مفرط',
    trapCalloutRight: 'مثلث مضغوط',
    shiftCallout: 'نصف المساحة',
    openingCallout: 'ممر قوسي',
    executionCallout: 'إنهاء الأبطال',
    trapBeatPrefix:
      'تطبيق تكتيكات الملاعب الكبيرة حرفياً في السداسي يفشل... لأن المسافات أقصر والضغط أسرع بمرتين.',
    shiftBeatCore:
      'السر هو ضغط المثلث التكتيكي في أنصاف المساحات... بحركة واحدة ينتقل المفهوم من 11 لاعباً إلى سداسي.',
    openingBeatCore:
      'عندما يستلم صانع الألعاب في الممر الفاصل بين المدافعين... يتجمد الخط الخلفي بالكامل.',
    executionBeatCore:
      'تمريرة مقوسة تضرب المساحة خلف المدافع المتقدم... وتحول الهجمة إلى هدف لا يُصد.',
    rulesNarration:
      'اضغط مسافات التمرير للملعب الصغير... تمركز في أنصاف المساحات... واضرب خلف المدافع المندفع.',
    checklist: [
      { text: 'قلّص مسافات المثلث الهجومي لتناسب ملعب السداسي', accentWord: 'المثلث' },
      { text: 'تمركز في نصف المساحة بين المدافع والجناح', accentWord: 'نصف' },
      { text: 'اضرب التمريرة القوسية خلف المدافع فور تقدمه', accentWord: 'القوسية' },
    ],
  },
  comedy_characters: {
    hookHeadline: 'واقع حجز السداسي',
    trapHeadline: 'فوضى التمركز العشوائي',
    shiftHeadline: 'الحل التكتيكي البسيط',
    openingHeadline: 'انضباط يقلب النتيجة',
    executionHeadline: 'مرتدة خاطفة وهدف!',
    rulesHeadline: 'قوانين الفوز بالحجز',
    loopHeadline: 'أرسلها لفريق السداسي',
    trapCalloutWrong: 'فوضى دفاعية',
    trapCalloutRight: 'تغطية ذكية',
    shiftCallout: 'تنظيم الخطوط',
    openingCallout: 'تحول خاطف',
    executionCallout: 'هدف الحسم',
    trapBeatPrefix:
      'في كل حجز سداسي يتكرر نفس المشهد... ثلاثة لاعبين يطاردون نفس الكرة ويتركون ظهرهم مكشوفاً تماماً.',
    shiftBeatCore:
      'تفصيلة واحدة تقلب الفوضى إلى سيطرة... لاعب يثبت في المحور، وصانع الألعاب يستلم بين الخطوط.',
    openingBeatCore:
      'فور قطع الكرة، ينفتح ملعب الخصم المندفع... وتتحول العشوائية إلى ممر هجومي مفتوح بالكامل.',
    executionBeatCore:
      'تمريرتان سريعتان تضربان العمق المكشوف... وإنهاء بارد يحسم المباراة وسط دهشة الجميع.',
    rulesNarration:
      'ثبّت محور التغطية دائماً... لا تطارد الكرة بشكل جماعي... واضرب المرتدة في المساحة الخالية.',
    checklist: [
      { text: 'لا تترك منطقة المحور فارغة مهما كانت النتيجة', accentWord: 'المحور' },
      { text: 'استغل اندفاع الخصم بتمريرة عمودية سريعة', accentWord: 'عمودية' },
      { text: 'وزّع الأدوار قبل صافرة البداية لتجنب الفوضى', accentWord: 'الأدوار' },
    ],
  },
  debate_and_maydan: {
    hookHeadline: 'اختبار الذكاء الكروي',
    trapHeadline: 'الفخ الذي يخدع الجميع',
    shiftHeadline: 'القرار التكتيكي الأذكى',
    openingHeadline: 'انفتاح زاوية الحسم',
    executionHeadline: 'الحل الصحيح بالملعب',
    rulesHeadline: 'مقياس الوعي التكتيكي',
    loopHeadline: 'شارك قرارك بالتعليقات',
    trapCalloutWrong: 'خيار متوقع',
    trapCalloutRight: 'قرار عبقري',
    shiftCallout: 'زاوية الرؤية',
    openingCallout: 'ممر مخفي',
    executionCallout: 'حسم اللقطة',
    trapBeatPrefix:
      'في هذه اللقطة الحاسمة يتسرع أغلب اللاعبين بالخيار المكشوف... وهو بالضبط ما ينتظره المدافع وحارس المرمى.',
    shiftBeatCore:
      'لكن لو أوقفت اللقطة وقرأت تمركز الرقيب... ستكتشف الممر المخفي في النقطة العمياء خلف المحور.',
    openingBeatCore:
      'تمويه بسيط بالجسد يجبر المدافع على كشف الزاوية... ليتحول الموقف المعقد إلى فرصة صافية.',
    executionBeatCore:
      'تمريرة موزونة في التوقيت القاتل... تكسر التكتل وتضع المهاجم وجهاً لوجه أمام الشباك.',
    rulesNarration:
      'اقرأ وزن جسد المدافع قبل القرار... تجنب الخيار المكشوف... واضرب الزاوية العكسية.',
    checklist: [
      { text: 'اقرأ ميلان جسد المدافع قبل اتخاذ قرار التمرير', accentWord: 'ميلان' },
      { text: 'اختر الممر المخفي في النقطة العمياء للخصم', accentWord: 'المخفي' },
      { text: 'استخدم التمويه البصري لفتح زاوية التسديد', accentWord: 'التمويه' },
    ],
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

export function buildSceneVfxForStage(
  vfxList: string[],
  question: string,
  stage: 'trap' | 'shift' | 'opening' | 'execution'
): SceneVfxConfig {
  const tags = normalizeVfxTags(vfxList);
  const has = (tag: string): boolean => tags.has(tag);

  return {
    openSpaceZones:
      has('open-space') && (stage === 'opening' || stage === 'execution')
        ? [
            {
              id: `osz-${stage}`,
              label: 'مساحة قاتلة!',
              color: stage === 'execution' ? 'emerald' : 'accent',
              startRatio: 0.08,
              endRatio: 0.94,
              points: [
                { x: 0.52, y: 0.32 },
                { x: 0.78, y: 0.26 },
                { x: 0.76, y: 0.46 },
                { x: 0.48, y: 0.44 },
              ],
              targetMorphPoints: [
                { x: 0.48, y: 0.22 },
                { x: 0.82, y: 0.18 },
                { x: 0.78, y: 0.38 },
                { x: 0.46, y: 0.36 },
              ],
            },
          ]
        : undefined,
    fogOfWar:
      has('fog-of-war') && (stage === 'shift' || stage === 'trap')
        ? {
            enabled: true,
            defenderIds: ['a4', 'a5', 'a6'],
            coneSpreadDeg: 68,
            coneLengthNorm: 0.34,
            darknessOpacity: 0.72,
            blindspotTargetPlayerId: 'h10',
            blindspotLabel: 'نقطة عمياء 👁️',
          }
        : undefined,
    laserLanes:
      has('laser-lane') && (stage === 'opening' || stage === 'execution')
        ? [
            {
              id: `ll-${stage}`,
              fromDefenderId: 'a4',
              toDefenderId: 'a5',
              breakAtSec: 1.5,
              corridorTarget: { x: 0.5, y: 0.14 },
              corridorWidthNorm: 0.095,
            },
          ]
        : undefined,
    ghostTrails:
      has('ghost-trail') && (stage === 'shift' || stage === 'execution')
        ? [
            {
              id: `gt-${stage}`,
              playerId: 'h10',
              feintAtRatio: 0.18,
              endRatio: 0.74,
              fakeDirection: { x: 0.28, y: 0.52 },
              burstDirection: { x: 0.66, y: 0.36 },
            },
          ]
        : undefined,
    scanRadars:
      has('scan-radar') && (stage === 'shift' || stage === 'opening')
        ? [
            {
              id: `sr-${stage}`,
              playerId: 'h10',
              triggerRatio: 0.12,
              durationSec: 0.65,
              tags: ['خصم 1.5م ⚠️', 'ممر مفتوح ✅'],
            },
          ]
        : undefined,
    elasticTethers:
      has('elastic-tether') && (stage === 'shift' || stage === 'opening')
        ? [
            {
              id: `et-${stage}`,
              fromPlayerId: 'a6',
              toPlayerId: 'h10',
              startRatio: 0.05,
              endRatio: 0.9,
              label: 'سحب الرقيب',
            },
          ]
        : undefined,
    cameraRig: {
      mode:
        has('pov-drop') && stage === 'shift'
          ? 'pov-drop'
          : has('ball-tracking') && (stage === 'opening' || stage === 'execution')
          ? 'ball-tracking'
          : 'standard',
      povTargetPlayerId: 'h10',
      povStartRatio: 0.16,
      povEndRatio: 0.76,
      zoomLevel: 1.28,
      slowMoStartRatio:
        has('ball-tracking') && (stage === 'opening' || stage === 'execution') ? 0.34 : undefined,
      slowMoEndRatio:
        has('ball-tracking') && (stage === 'opening' || stage === 'execution') ? 0.62 : undefined,
      slowMoFactor: 0.25,
      enableImpactShake: true,
    },
    threatMeter:
      has('threat-meter')
        ? {
            enabled: true,
            label: 'نسبة الخطورة',
            keyframes:
              stage === 'trap'
                ? [
                    { atRatio: 0, percent: 14 },
                    { atRatio: 0.8, percent: 24 },
                  ]
                : stage === 'shift'
                ? [
                    { atRatio: 0, percent: 24 },
                    { atRatio: 0.8, percent: 54 },
                  ]
                : stage === 'opening'
                ? [
                    { atRatio: 0, percent: 54 },
                    { atRatio: 0.85, percent: 79 },
                  ]
                : [
                    { atRatio: 0, percent: 79 },
                    { atRatio: 0.85, percent: 96, label: 'هدف محقق ⚡' },
                  ],
          }
        : undefined,
    pitchScaleMorph:
      has('pitch-morph') && (stage === 'shift' || stage === 'opening')
        ? {
            enabled: true,
            fromFormat: '11v11',
            toFormat: '6v6',
            startRatio: 0.12,
            endRatio: 0.72,
          }
        : undefined,
    debateTrap:
      has('debate-trap') && stage === 'opening'
        ? {
            enabled: true,
            triggerAtSec: 1.3,
            pauseDurationSec: 2.5,
            question,
            optionA: 'خيار A: تمريرة بالعمق',
            optionB: 'خيار B: سحب الرقيب للطرف',
            leaveOpenForComments: true,
          }
        : undefined,
  };
}

/**
 * Deterministically builds a complete 7-scene (31.2s, strictly within 26s-38s) broadcast-documentary
 * ReelProject from any IdeaBlueprint, with ultra-short 2-4 word titles, 12-22 word punchy Arabic narration
 * per scene, zero AI clichés, and recommended VFX wired across the tactical progression.
 */
export function buildBroadcastProjectFromIdea(
  idea: IdeaBlueprint,
  baseBrand: BrandConfig
): ReelProject {
  const deck = CATEGORY_COPY_DECKS[idea.category] ?? CATEGORY_COPY_DECKS.cam_mastery;
  const basePlayers = buildStandard6v6Players();
  const normalizedTags = normalizeVfxTags(idea.recommendedVfx);
  const isSplit = normalizedTags.has('split-screen') || idea.category === 'smart_vs_average';

  const shiftPlayers: PlayerToken[] = basePlayers.map((p) => {
    if (p.id === 'h10') return { ...p, x: 0.58, y: 0.44, facingDeg: -75 };
    if (p.id === 'h7') return { ...p, x: 0.84, y: 0.3, facingDeg: -90 };
    if (p.id === 'a6') return { ...p, x: 0.44, y: 0.46, facingDeg: 110 };
    return p;
  });

  const openingPlayers: PlayerToken[] = shiftPlayers.map((p) => {
    if (p.id === 'h10') return { ...p, x: 0.64, y: 0.38, facingDeg: -65 };
    if (p.id === 'h7') return { ...p, x: 0.78, y: 0.22 };
    if (p.id === 'h9') return { ...p, x: 0.36, y: 0.18 };
    if (p.id === 'a5') return { ...p, x: 0.7, y: 0.28 };
    if (p.id === 'a6') return { ...p, x: 0.4, y: 0.48 };
    return p;
  });

  const executionPlayers: PlayerToken[] = openingPlayers.map((p) => {
    if (p.id === 'h10') return { ...p, x: 0.6, y: 0.34 };
    if (p.id === 'h9') return { ...p, x: 0.44, y: 0.15 };
    if (p.id === 'h7') return { ...p, x: 0.74, y: 0.16 };
    return p;
  });

  const cleanShock = sanitizeDocumentaryCopy(idea.hookOptions.shock);
  const cleanCuriosity = sanitizeDocumentaryCopy(idea.hookOptions.curiosity);
  const cleanChallenge = sanitizeDocumentaryCopy(idea.hookOptions.challenge);
  const cleanSeed = sanitizeDocumentaryCopy(idea.promptSeed);
  const cleanOpen = sanitizeDocumentaryCopy(idea.loopBridge.openingLine);
  const cleanClose = sanitizeDocumentaryCopy(idea.loopBridge.closingLine);

  const hookShortTitle = enforceShortHeadline(idea.title, deck.hookHeadline);

  // 7-Scene Broadcast Arc totaling 31,200ms (31.2 seconds — right in the 26s-38s golden window)
  const scenes: ReelScene[] = [
    // Beat 1: Hook (2.4s)
    {
      id: `${idea.id}-sc-1`,
      kind: 'intro_3d',
      badge: '01',
      title: hookShortTitle,
      subtitle: idea.seriesTag,
      narrationText: ensureBroadcastNarrationLength(
        `${cleanOpen}... ${cleanShock}`,
        'تفصيلة تكتيكية واحدة بين الخطوط تغير شكل الهجمة بالكامل.'
      ),
      durationMs: 2400,
      paddingMs: 350,
      players: basePlayers,
      events: [
        { id: 'e-sc1-pulse', type: 'pulse', startRatio: 0.1, endRatio: 0.9, x: 0.5, y: 0.52 },
        {
          id: 'e-sc1-call',
          type: 'callout',
          startRatio: 0.2,
          endRatio: 0.92,
          x: 0.5,
          y: 0.44,
          text: deck.hookHeadline,
          emoji: '⚡',
          tone: 'accent',
        },
      ],
      vfx: {
        openingWhistle: true,
      },
    },

    // Beat 2: The Trap / Common Mistake (5.0s)
    {
      id: `${idea.id}-sc-2`,
      kind: isSplit ? 'split_screen' : 'wrong_vs_right',
      mode: isSplit ? 'split-screen' : 'standard',
      badge: '02',
      title: deck.trapHeadline,
      subtitle: cleanCuriosity,
      narrationText: ensureBroadcastNarrationLength(
        `${deck.trapBeatPrefix}... ${cleanCuriosity}.`,
        'وهنا تقع الكارثة ويفقد الفريق الكرة في أخطر منطقة.'
      ),
      durationMs: 5000,
      paddingMs: 350,
      players: basePlayers,
      events: [
        {
          id: 'e-sc2-pass',
          type: 'pass',
          startRatio: 0.16,
          endRatio: 0.68,
          from: { x: 0.3, y: 0.74 },
          to: { x: 0.5, y: 0.52 },
          curveOffset: 0.06,
        },
        {
          id: 'e-sc2-call',
          type: 'callout',
          startRatio: 0.25,
          endRatio: 0.9,
          x: 0.5,
          y: 0.48,
          text: deck.trapCalloutWrong,
          emoji: '❌',
          tone: 'danger',
        },
      ],
      splitScreenConfig: isSplit
        ? {
            enabled: true,
            topLabel: 'اللاعب العادي ❌',
            bottomLabel: 'اللاعب الذكي ✅',
            topPlayers: basePlayers,
            bottomPlayers: openingPlayers,
            topEvents: [
              {
                id: 'sp-top-1',
                type: 'pass',
                startRatio: 0.15,
                endRatio: 0.7,
                from: { x: 0.5, y: 0.52 },
                to: { x: 0.5, y: 0.44 },
                curveOffset: 0,
              },
              {
                id: 'sp-top-c',
                type: 'callout',
                startRatio: 0.3,
                endRatio: 0.9,
                x: 0.5,
                y: 0.42,
                text: deck.trapCalloutWrong,
                emoji: '❌',
                tone: 'danger',
              },
            ],
            bottomEvents: [
              {
                id: 'sp-bot-1',
                type: 'pass',
                startRatio: 0.15,
                endRatio: 0.72,
                from: { x: 0.64, y: 0.38 },
                to: { x: 0.36, y: 0.18 },
                curveOffset: -0.14,
              },
              {
                id: 'sp-bot-c',
                type: 'callout',
                startRatio: 0.3,
                endRatio: 0.9,
                x: 0.64,
                y: 0.35,
                text: deck.trapCalloutRight,
                emoji: '✅',
                tone: 'accent',
              },
            ],
          }
        : undefined,
      wrongRightConfig: !isSplit
        ? {
            wrongLabel: 'اللاعب العادي ❌',
            rightLabel: 'اللاعب الذكي ✅',
            wrongEvents: [
              {
                id: 'wr-w1',
                type: 'pass',
                startRatio: 0.15,
                endRatio: 0.85,
                from: { x: 0.5, y: 0.52 },
                to: { x: 0.5, y: 0.44 },
                curveOffset: 0,
              },
            ],
            rightEvents: [
              {
                id: 'wr-r1',
                type: 'pass',
                startRatio: 0.15,
                endRatio: 0.85,
                from: { x: 0.5, y: 0.52 },
                to: { x: 0.78, y: 0.22 },
                curveOffset: 0.16,
              },
            ],
          }
        : undefined,
      vfx: buildSceneVfxForStage(idea.recommendedVfx, idea.pinnedComment, 'trap'),
    },

    // Beat 3: The Shift / Tactical Key #1 (5.2s)
    {
      id: `${idea.id}-sc-3`,
      kind: 'tactical',
      badge: '03',
      title: deck.shiftHeadline,
      subtitle: cleanChallenge,
      narrationText: ensureBroadcastNarrationLength(
        `${deck.shiftBeatCore}... ${cleanSeed}.`,
        'حركة واحدة في النقطة العمياء تضرب تمركز المحور.'
      ),
      durationMs: 5200,
      paddingMs: 350,
      players: shiftPlayers,
      events: [
        {
          id: 'e-sc3-cone',
          type: 'vision_cone',
          startRatio: 0.08,
          endRatio: 0.72,
          origin: { x: 0.58, y: 0.44 },
          angleDeg: -75,
          spreadDeg: 64,
          length: 0.36,
        },
        {
          id: 'e-sc3-run',
          type: 'run',
          startRatio: 0.18,
          endRatio: 0.84,
          from: { x: 0.5, y: 0.52 },
          to: { x: 0.64, y: 0.38 },
          playerId: 'h10',
          feintAt: 0.38,
          feintTarget: { x: 0.36, y: 0.5 },
        },
        {
          id: 'e-sc3-call',
          type: 'callout',
          startRatio: 0.28,
          endRatio: 0.92,
          x: 0.58,
          y: 0.4,
          text: deck.shiftCallout,
          emoji: '👁️',
          tone: 'accent',
        },
      ],
      vfx: buildSceneVfxForStage(idea.recommendedVfx, idea.pinnedComment, 'shift'),
    },

    // Beat 4: The Opening / Tactical Key #2 (5.5s)
    {
      id: `${idea.id}-sc-4`,
      kind: 'tactical',
      badge: '04',
      title: deck.openingHeadline,
      subtitle: 'تفكيك التغطية وفتح زاوية التمرير',
      narrationText: ensureBroadcastNarrationLength(
        `${deck.openingBeatCore}... ${cleanChallenge}`,
        'سحب الرقيب يفتح زاوية التمرير بين الخطوط فوراً.'
      ),
      durationMs: 5500,
      paddingMs: 350,
      players: openingPlayers,
      events: [
        {
          id: 'e-sc4-run-wing',
          type: 'run',
          startRatio: 0.1,
          endRatio: 0.68,
          from: { x: 0.84, y: 0.3 },
          to: { x: 0.78, y: 0.18 },
          playerId: 'h7',
        },
        {
          id: 'e-sc4-pass-break',
          type: 'pass',
          startRatio: 0.22,
          endRatio: 0.78,
          from: { x: 0.7, y: 0.72 },
          to: { x: 0.64, y: 0.38 },
          curveOffset: -0.12,
        },
        {
          id: 'e-sc4-call',
          type: 'callout',
          startRatio: 0.32,
          endRatio: 0.92,
          x: 0.64,
          y: 0.32,
          text: deck.openingCallout,
          emoji: '🎯',
          tone: 'accent',
        },
      ],
      vfx: buildSceneVfxForStage(idea.recommendedVfx, idea.pinnedComment, 'opening'),
    },

    // Beat 5: The Execution (5.0s)
    {
      id: `${idea.id}-sc-5`,
      kind: 'tactical',
      badge: '05',
      title: deck.executionHeadline,
      subtitle: 'تمريرة بين الخطوط وإنهاء حاسم',
      narrationText: ensureBroadcastNarrationLength(
        `${deck.executionBeatCore}... لمسة واحدة بالوقفة النصف مفتوحة تحسم الهجمة في الشباك.`,
        'التوقيت القاتل يحول التمريرة إلى هدف لا يُصد.'
      ),
      durationMs: 5000,
      paddingMs: 350,
      players: executionPlayers,
      events: [
        {
          id: 'e-sc5-pass',
          type: 'pass',
          startRatio: 0.1,
          endRatio: 0.52,
          from: { x: 0.6, y: 0.34 },
          to: { x: 0.44, y: 0.15 },
          curveOffset: -0.15,
        },
        {
          id: 'e-sc5-shot',
          type: 'shot',
          startRatio: 0.54,
          endRatio: 0.92,
          from: { x: 0.44, y: 0.15 },
          to: { x: 0.5, y: 0.02 },
          curveOffset: 0.14,
          targetCorner: 'top_right',
        },
        {
          id: 'e-sc5-call',
          type: 'callout',
          startRatio: 0.25,
          endRatio: 0.9,
          x: 0.44,
          y: 0.14,
          text: deck.executionCallout,
          emoji: '🔥',
          tone: 'accent',
        },
      ],
      vfx: buildSceneVfxForStage(idea.recommendedVfx, idea.pinnedComment, 'execution'),
    },

    // Beat 6: Pro Tip / Tactical Checklist (4.2s)
    {
      id: `${idea.id}-sc-6`,
      kind: 'checklist',
      badge: '06',
      title: deck.rulesHeadline,
      subtitle: 'احفظ القواعد الثلاث لمباراتك القادمة',
      narrationText: ensureBroadcastNarrationLength(
        deck.rulesNarration,
        'ثلاث خطوات تمنحك السيطرة الكاملة بين الخطوط في السداسي.'
      ),
      durationMs: 4200,
      paddingMs: 350,
      players: executionPlayers,
      events: [],
      checklistItems: deck.checklist,
    },

    // Beat 7: The Loop / CTA (3.9s)
    {
      id: `${idea.id}-sc-7`,
      kind: 'outro',
      badge: '07',
      title: deck.loopHeadline,
      subtitle: idea.pinnedComment,
      narrationText: ensureBroadcastNarrationLength(
        `احفظ الخطة وطبقها مع فريقك في الحجز القادم... ${cleanClose}`,
        'لأن التفوق في الملعب يبدأ دائماً عندما...'
      ),
      durationMs: 3900,
      paddingMs: 350,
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
      promptText: 'انتبهت شو ساوى رقم 7 بالثانية 4؟ ارجع شوفه 👀',
    },
    launchPack: {
      coverTitles: idea.hookOptions,
      seoCaption: idea.seoCaption,
      pinnedComment: idea.pinnedComment,
      altText: idea.altText,
      instagramTopics: idea.instagramTopics,
      seoFilename: idea.seoFilename,
    },
    brand: {
      ...themedBrand,
      seriesTag: idea.seriesTag,
      showTopProgressBar: true,
      shareBaitText: '«ابعته لصاحبك اللي ما بيدافع بس بيسجل ⚽😂»',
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
 * Merges AI-generated 6-to-7 beat documentary copy onto the 7-scene tactical project
 * while strictly enforcing 2-4 word titles, 12-22 word narration, zero AI clichés,
 * and total reel duration between 26,000ms and 38,000ms.
 */
export function applyAiScriptDeckToProject(
  project: ReelProject,
  aiBeats?: AiSceneBeat[]
): ReelProject {
  if (!Array.isArray(aiBeats) || aiBeats.length < 6) {
    return project;
  }

  const nextScenes = project.scenes.map((scene, idx) => {
    const beat = aiBeats[idx];
    if (!beat) return scene;

    const cleanHeadline = beat.title
      ? enforceShortHeadline(beat.title, scene.title.replace(/\{\{|\}\}/g, ''))
      : scene.title.replace(/\{\{|\}\}/g, '');
    const formattedTitle = cleanHeadline;

    const cleanNarration = beat.narrationText
      ? ensureBroadcastNarrationLength(beat.narrationText, scene.narrationText)
      : scene.narrationText;

    const cleanSubtitle = beat.subtitle
      ? sanitizeDocumentaryCopy(beat.subtitle).slice(0, 120)
      : scene.subtitle;

    const boundedDuration =
      typeof beat.durationMs === 'number' && Number.isFinite(beat.durationMs)
        ? Math.max(2200, Math.min(6000, Math.round(beat.durationMs)))
        : scene.durationMs;

    return {
      ...scene,
      title: formattedTitle,
      subtitle: cleanSubtitle || scene.subtitle,
      narrationText: cleanNarration,
      durationMs: boundedDuration,
    };
  });

  const totalMs = nextScenes.reduce((acc, s) => acc + s.durationMs, 0);
  if (totalMs < 26000 || totalMs > 38000) {
    // Keep original calibrated 31,200ms durations if AI durations drift outside 26s-38s
    return {
      ...project,
      scenes: nextScenes.map((s, idx) => ({
        ...s,
        durationMs: project.scenes[idx]!.durationMs,
      })),
    };
  }

  return {
    ...project,
    scenes: nextScenes,
  };
}

