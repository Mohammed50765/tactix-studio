export interface Vec2XZ {
  x: number;
  z: number;
}

export interface PhaseCopyEntry {
  primary: string;
  accent: string;
  sub: string;
}

export type EpisodeChoreography = 'classic-42s' | 'messi-cr7-47s';

export interface BlindSpotChapter {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  label: string;
  shortLabel: string;
  narration?: string;
}

export const CLASSIC_42S_CHAPTERS: readonly BlindSpotChapter[] = [
  {
    id: 'freeze-fog',
    index: 1,
    startSec: 0.0,
    endSec: 3.0,
    label: 'التجميد والضباب',
    shortLabel: '1. الضباب',
  },
  {
    id: 'instinct-pass',
    index: 2,
    startSec: 3.0,
    endSec: 7.0,
    label: 'قرار الغريزة',
    shortLabel: '2. الغريزة',
  },
  {
    id: 'trap-closure',
    index: 3,
    startSec: 7.0,
    endSec: 13.0,
    label: 'انغلاق الفخ',
    shortLabel: '3. الفخ',
  },
  {
    id: 'rewind-clear',
    index: 4,
    startSec: 13.0,
    endSec: 16.0,
    label: 'الإرجاع وانقشاع الضباب',
    shortLabel: '4. الإرجاع',
  },
  {
    id: 'reveal-deception',
    index: 5,
    startSec: 16.0,
    endSec: 23.0,
    label: 'كشف الخدعة',
    shortLabel: '5. الخدعة',
  },
  {
    id: 'mind-path',
    index: 6,
    startSec: 23.0,
    endSec: 34.0,
    label: 'مسار العقل',
    shortLabel: '6. العقل',
  },
  {
    id: 'golden-rule',
    index: 7,
    startSec: 34.0,
    endSec: 42.0,
    label: 'القاعدة الذهبية',
    shortLabel: '7. القاعدة',
  },
] as const;

export const MESSI_CR7_47S_CHAPTERS: readonly BlindSpotChapter[] = [
  {
    id: 'hook-intro',
    index: 1,
    startSec: 0.0,
    endSec: 4.5,
    label: 'المقدمة',
    shortLabel: '1. المقدمة',
    narration: 'يقولون ميسي يمشي في الملعب... وكريستيانو ينتظر الكرة جاهزة. لكن هذه أذكى خدعة في الكرة.',
  },
  {
    id: 'messi-walk-scan',
    index: 2,
    startSec: 4.5,
    endSec: 12.0,
    label: '1. ميسي: يمشي ويمسح الملعب',
    shortLabel: '2. ميسي',
    narration:
      'انظر إلى ميسي خارج المنطقة. إنه لا يركض، بل يمشي ببطء بعيداً عن المدافعين، ويمسح الملعب بعينيه... فيتراخى الدفاع ويتركه وحيداً.',
  },
  {
    id: 'magnet-throughball',
    index: 3,
    startSec: 12.0,
    endSec: 20.0,
    label: 'تأثير المغناطيس والتمريرة القاتلة',
    shortLabel: '3. المغناطيس',
    narration:
      'لحظة استلامه للكرة... يندفع ثلاثة مدافعين نحوه معاً كالمغناطيس. انظر إلى الفراغ الضخم خلفهم... تمريرة واحدة، وينكشف المرمى.',
  },
  {
    id: 'cr7-shift',
    index: 4,
    startSec: 20.0,
    endSec: 23.0,
    label: '2. كريستيانو: التحول للمنطقة',
    shortLabel: '4. التحول',
    narration: 'أما كريستيانو... فيفعل العكس تماماً داخل المنطقة.',
  },
  {
    id: 'decoy-separation',
    index: 5,
    startSec: 23.0,
    endSec: 32.0,
    label: 'الخدعة والفرملة والانفصال',
    shortLabel: '5. الانفصال',
    narration:
      'قبل العرضية بثانية، يندفع بقوة نحو القائم القريب ليسحب قلب الدفاع معه... وفجأة يتوقف ويرتد خطوتين للخلف. المدافع ينجرف للأمام... وتفتح مساحة بثلاثة أمتار.',
  },
  {
    id: 'cross-finish',
    index: 6,
    startSec: 32.0,
    endSec: 38.0,
    label: 'العرضية والإنهاء',
    shortLabel: '6. العرضية',
    narration:
      'تصل العرضية إليه وحيداً تماماً... فتظن أنها جاءت على الجاهز، بينما هو من صنع الفراغ قبلها بثانيتين.',
  },
  {
    id: 'golden-rule',
    index: 7,
    startSec: 38.0,
    endSec: 45.0,
    label: 'الخلاصة والقاعدة الذهبية',
    shortLabel: '7. القاعدة',
    narration: 'واحد يمشي ليسحب الدفاع... والآخر يخدع ليهرب منه. أذكى الأهداف... تُصنع قبل وصول الكرة.',
  },
] as const;

function withChapterNarrations(
  base: readonly BlindSpotChapter[],
  narrations: readonly string[]
): readonly BlindSpotChapter[] {
  return base.map((ch, idx) => ({
    ...ch,
    narration: narrations[idx],
  }));
}

export interface EpisodeConfig {
  id: string;
  episodeNumber: string;
  title: string;
  subtitle: string;
  choreography: EpisodeChoreography;
  durationSec: number;
  chapters: readonly BlindSpotChapter[];
  optionALabel: string;
  optionBLabel: string;
  goldenRule: string;
  goldenRuleSubLine?: string;
  voiceoverScript: string;
  tokenNumbers: {
    p6: string;
    p2: string;
    p8: string;
    p10: string;
  };
  initialPositions: {
    p6: Vec2XZ;
    p2: Vec2XZ;
    p8: Vec2XZ;
    p10: Vec2XZ;
    d1: Vec2XZ;
    d2: Vec2XZ;
    d3: Vec2XZ;
    d4: Vec2XZ;
  };
  trapTargets: {
    p2End: Vec2XZ;
    d1End: Vec2XZ;
    d2End: Vec2XZ;
    d3End: Vec2XZ;
  };
  solutionTargets: {
    p6Bait: Vec2XZ;
    d2Pulled: Vec2XZ;
    d1Shifted: Vec2XZ;
    p8Pocket: Vec2XZ;
    d4Shifted: Vec2XZ;
    p10Surge: Vec2XZ;
    optionBControl: Vec2XZ;
  };
  phaseCopy: {
    freezeFog: PhaseCopyEntry;
    instinctPass: PhaseCopyEntry;
    trapClosure: PhaseCopyEntry;
    rewindClear: PhaseCopyEntry;
    revealDeception: PhaseCopyEntry;
    mindPath: PhaseCopyEntry;
    goldenRule: PhaseCopyEntry;
  };
}

export const EPISODE_01: EpisodeConfig = {
  id: 'ep-01-sideline-trap',
  episodeNumber: '01',
  title: 'فخ الخط الجانبي',
  subtitle: 'التمريرة التي تبدو آمنة',
  choreography: 'classic-42s',
  durationSec: 42.0,
  chapters: withChapterNarrations(CLASSIC_42S_CHAPTERS, [
    'الكرة عند قدمك... وأمامك تمريرتان. لاعبٌ فاضٍ تماماً على الطرف... ولاعبٌ في العمق قريبٌ من الخصم.',
    'غريزياً، ستمرّر للآمن على الخط... أليس كذلك؟',
    'شاهد ما يحدث في الثانيتين التاليتين: بمجرد وصول الكرة، ينغلق القوس فوراً... خط التماس يسرق منه نصف الملعب كمدافعٍ إضافي، ولا يبقى أمامه إلا التشتيت أو خسارة الكرة.',
    'الآن... ارفع الضباب وانظر إلى الملعب كاملاً.',
    'الخصم لم ينسَ زميلك على الطرف؛ هو تركه لك عمداً ليجبرك على التمرير إلى الفخ.',
    'الحل؟ انتظر نصف ثانية لتسحب المدافع خطوةً نحوك... ثم مرّر في العمق لزميلك الذي يملك زاويةً مفتوحة، ومن لمسةٍ واحدة ينكسر الخطّ كله نحو المساحة الحقيقية.',
    'تذكّر: في الملعب، أخطر فخ... هو التمريرة التي تبدو آمنة أكثر من اللازم. الآن قل لي بصراحة: كم مرة ورّطتَ زميلك بهذه التمريرة؟',
  ]),
  optionALabel: 'أ: التمرير للطرف',
  optionBLabel: 'ب: العمق',
  goldenRule: 'أخطر فخ في الملعب: التمريرة التي تبدو «آمنة»',
  voiceoverScript:
    'الكرة عند قدمك... وأمامك تمريرتان. لاعبٌ فاضٍ تماماً على الطرف... ولاعبٌ في العمق قريبٌ من الخصم. غريزياً، ستمرّر للآمن على الخط... أليس كذلك؟ شاهد ما يحدث في الثانيتين التاليتين: بمجرد وصول الكرة، ينغلق القوس فوراً... خط التماس يسرق منه نصف الملعب كمدافعٍ إضافي، ولا يبقى أمامه إلا التشتيت أو خسارة الكرة. الآن... ارفع الضباب وانظر إلى الملعب كاملاً. الخصم لم ينسَ زميلك على الطرف؛ هو تركه لك عمداً ليجبرك على التمرير إلى الفخ. الحل؟ انتظر نصف ثانية لتسحب المدافع خطوةً نحوك... ثم مرّر في العمق لزميلك الذي يملك زاويةً مفتوحة، ومن لمسةٍ واحدة ينكسر الخطّ كله نحو المساحة الحقيقية. تذكّر: في الملعب، أخطر فخ... هو التمريرة التي تبدو آمنة أكثر من اللازم. الآن قل لي بصراحة: كم مرة ورّطتَ زميلك بهذه التمريرة؟',
  tokenNumbers: {
    p6: '6',
    p2: '2',
    p8: '8',
    p10: '10',
  },
  initialPositions: {
    p6: { x: -2.4, z: 6.8 },
    p2: { x: 8.6, z: 2.3 },
    p8: { x: 1.4, z: -2.5 },
    p10: { x: -3.6, z: -8.6 },
    d1: { x: 2.1, z: 3.3 },
    d2: { x: 5.5, z: -1.3 },
    d3: { x: 8.1, z: -4.9 },
    d4: { x: -3.1, z: -4.1 },
  },
  trapTargets: {
    p2End: { x: 9.25, z: 2.75 },
    d1End: { x: 6.55, z: 3.45 },
    d2End: { x: 7.65, z: 0.72 },
    d3End: { x: 9.55, z: -0.35 },
  },
  solutionTargets: {
    p6Bait: { x: -1.1, z: 5.2 },
    d2Pulled: { x: 3.9, z: 1.35 },
    d1Shifted: { x: 3.6, z: 4.0 },
    p8Pocket: { x: 1.35, z: -2.95 },
    d4Shifted: { x: -1.1, z: -5.0 },
    p10Surge: { x: -2.2, z: -13.5 },
    optionBControl: { x: 2.8, z: 2.4 },
  },
  phaseCopy: {
    freezeFog: {
      primary: 'الكرة عند قدمك... أمامك تمريرتان',
      accent: 'أيهما الفخ؟',
      sub: 'ضباب القرار يُخفي التمركز الحقيقي للمدافعين',
    },
    instinctPass: {
      primary: 'قرار الغريزة: التمرير للطرف',
      accent: 'المساحة تبدو مفتوحة',
      sub: 'اللاعب #2 يبدو الخيار الأكثر أماناً',
    },
    trapClosure: {
      primary: 'الخط الجانبي = مدافع إضافي',
      accent: 'انغلاق الفخ بالكامل',
      sub: 'ثلاثة اتجاهات ضغط وزاوية خروج ميتة',
    },
    rewindClear: {
      primary: 'أعِد اللقطة... وارفع الضباب',
      accent: '◄◄ قراءة الصورة الكاملة',
      sub: 'انظر كيف تغيّرت الحقيقة عند كشف الملعب',
    },
    revealDeception: {
      primary: 'الطُعم كان مُعدّاً مسبقاً',
      accent: 'العمق هو الثغرة المخفية',
      sub: 'الخصم أغلق الطرف عمداً وترك نصف المساحة',
    },
    mindPath: {
      primary: 'اسحب خطوة... ثم اكسر العمق',
      accent: 'مسار العقل في لمستين',
      sub: 'خطوة جذب واحدة فكّت التكتل وفتحت ظهر الدفاع',
    },
    goldenRule: {
      primary: 'الزاوية العمياء',
      accent: 'القاعدة الذهبية',
      sub: 'الحلقة 01 • فخ الخط الجانبي',
    },
  },
};

export const EPISODE_02: EpisodeConfig = {
  id: 'ep-02-buildup-6v6',
  episodeNumber: '02',
  title: 'فخ الخروج بالكرة في السداسي',
  subtitle: '6 ضد 6 — كسر الضغط العالي',
  choreography: 'classic-42s',
  durationSec: 42.0,
  chapters: withChapterNarrations(CLASSIC_42S_CHAPTERS, [
    'في ملعب السداسي... خصمك يضغط عالياً أمام منطقتك. أمامك مدافعٌ على الزاوية اليمنى يبدو حراً... ولاعب ارتكازٍ في العمق محاطٌ بظلّ المهاجم.',
    'غريزياً ستلعب الكرة السهلة للزاوية...',
    'لكن راقب الكارثة: الزاوية تحاصرك فوراً بثلاثة لاعبين ولا تملك أي مخرجٍ نحو المرمى.',
    'الآن ارفع الضباب وشاهد الفخ من الأعلى.',
    'الخصم ترك الزاوية طُعماً ليجبرك على التمرير إلى المربع الميت.',
    'الحل في السداسي؟ خطوةٌ واحدةٌ بالكرة نحو المنتصف تجذب المهاجم الأول... فتُفتح قناةٌ ذهبيةٌ مباشرة نحو الارتكاز، ومن لمسةٍ واحدة ينطلق الجناح العكسي منفرداً تماماً.',
    'تذكّر: في السداسي، كل زاويةٍ مغلقة... هي هديةٌ مجانية للخصم.',
  ]),
  optionALabel: 'أ: تمريرة الزاوية',
  optionBLabel: 'ب: المحور العكسي',
  goldenRule: 'في السداسي: لا تخرج نحو الزاوية... اجذب الضغط ثم اكسر المنتصف',
  voiceoverScript:
    'في ملعب السداسي... خصمك يضغط عالياً أمام منطقتك. أمامك مدافعٌ على الزاوية اليمنى يبدو حراً... ولاعب ارتكازٍ في العمق محاطٌ بظلّ المهاجم. غريزياً ستلعب الكرة السهلة للزاوية... لكن راقب الكارثة: الزاوية تحاصرك فوراً بثلاثة لاعبين ولا تملك أي مخرجٍ نحو المرمى. الآن ارفع الضباب وشاهد الفخ من الأعلى. الخصم ترك الزاوية طُعماً ليجبرك على التمرير إلى المربع الميت. الحل في السداسي؟ خطوةٌ واحدةٌ بالكرة نحو المنتصف تجذب المهاجم الأول... فتُفتح قناةٌ ذهبيةٌ مباشرة نحو الارتكاز، ومن لمسةٍ واحدة ينطلق الجناح العكسي منفرداً تماماً. تذكّر: في السداسي، كل زاويةٍ مغلقة... هي هديةٌ مجانية للخصم.',
  tokenNumbers: {
    p6: '4',
    p2: '3',
    p8: '6',
    p10: '9',
  },
  initialPositions: {
    p6: { x: -1.8, z: 11.4 },
    p2: { x: 8.4, z: 7.4 },
    p8: { x: 0.4, z: 2.2 },
    p10: { x: -5.4, z: -5.6 },
    d1: { x: 2.4, z: 8.2 },
    d2: { x: 4.8, z: 3.6 },
    d3: { x: 7.8, z: 0.4 },
    d4: { x: -3.2, z: -1.4 },
  },
  trapTargets: {
    p2End: { x: 9.3, z: 8.2 },
    d1End: { x: 6.4, z: 8.8 },
    d2End: { x: 7.5, z: 6.0 },
    d3End: { x: 9.4, z: 5.0 },
  },
  solutionTargets: {
    p6Bait: { x: -0.6, z: 9.7 },
    d2Pulled: { x: 3.4, z: 6.2 },
    d1Shifted: { x: 3.9, z: 9.0 },
    p8Pocket: { x: 0.5, z: 1.6 },
    d4Shifted: { x: -1.0, z: -1.8 },
    p10Surge: { x: -3.4, z: -12.0 },
    optionBControl: { x: 2.2, z: 6.6 },
  },
  phaseCopy: {
    freezeFog: {
      primary: 'ضغط عالٍ في السداسي... أين المخرج؟',
      accent: 'أيهما الفخ؟',
      sub: 'الزاوية تبدو فارغة والعمق يبدو مزدحماً',
    },
    instinctPass: {
      primary: 'الخروج الغريزي نحو الزاوية',
      accent: 'مساحة خادعة على الخط',
      sub: 'اللاعب #3 يستلم وظهره للملعب بالكامل',
    },
    trapClosure: {
      primary: 'الزاوية = مربع ميت في 6 ضد 6',
      accent: 'ثلاثي الضغط يخنق الخروج',
      sub: 'لا زاوية تمرير خلفية ولا مخرج للأمام',
    },
    rewindClear: {
      primary: 'أعِد اللقطة... وارفع الضباب',
      accent: '◄◄ اكشف مصيدة الضغط',
      sub: 'الخصم يوجّهك عمداً نحو خط التماس',
    },
    revealDeception: {
      primary: 'الطُعم في الزاوية اليمنى',
      accent: 'المفتاح خلف ظهر المهاجم',
      sub: 'المحور #6 يملك زاوية جسد مثالية للتحول',
    },
    mindPath: {
      primary: 'اجذب المهاجم خطوة... واكسر العمق',
      accent: 'لمستان تكسران 3 مدافعين',
      sub: 'الكرة تصل للمهاجم #9 في ظهر الخط بالكامل',
    },
    goldenRule: {
      primary: 'الزاوية العمياء',
      accent: 'القاعدة الذهبية',
      sub: 'الحلقة 02 • فخ الخروج بالكرة في السداسي',
    },
  },
};

export const EPISODE_STILLNESS_MESSI_CR7: EpisodeConfig = {
  id: 'ep-00-stillness-messi-cr7',
  episodeNumber: '00',
  title: 'خدعة السكون — ميسي وكريستيانو',
  subtitle: '45 ثانية — صناعة الفراغ بدون كرة',
  choreography: 'messi-cr7-47s',
  durationSec: 45.0,
  chapters: MESSI_CR7_47S_CHAPTERS,
  optionALabel: 'يسحب الدفاع',
  optionBLabel: 'يهرب من الدفاع',
  goldenRule: 'أذكى الأهداف تُصنع قبل وصول الكرة',
  goldenRuleSubLine: 'لا تراقب الكرة فقط... راقب المهاجم بدون كرة',
  voiceoverScript:
    'يقولون ميسي يمشي في الملعب... وكريستيانو ينتظر الكرة جاهزة. لكن هذه أذكى خدعة في الكرة. انظر إلى ميسي خارج المنطقة. إنه لا يركض، بل يمشي ببطء بعيداً عن المدافعين، ويمسح الملعب بعينيه... فيتراخى الدفاع ويتركه وحيداً. لحظة استلامه للكرة... يندفع ثلاثة مدافعين نحوه معاً كالمغناطيس. انظر إلى الفراغ الضخم خلفهم... تمريرة واحدة، وينكشف المرمى. أما كريستيانو... فيفعل العكس تماماً داخل المنطقة. قبل العرضية بثانية، يندفع بقوة نحو القائم القريب ليسحب قلب الدفاع معه... وفجأة يتوقف ويرتد خطوتين للخلف. المدافع ينجرف للأمام... وتفتح مساحة بثلاثة أمتار. تصل العرضية إليه وحيداً تماماً... فتظن أنها جاءت على الجاهز، بينما هو من صنع الفراغ قبلها بثانيتين. واحد يمشي ليسحب الدفاع... والآخر يخدع ليهرب منه. أذكى الأهداف... تُصنع قبل وصول الكرة.',
  tokenNumbers: {
    p6: '6',
    p2: '10',
    p8: '7',
    p10: '11',
  },
  initialPositions: {
    p6: { x: 8.0, z: -6.5 },
    p2: { x: 0.4, z: -6.0 },
    p8: { x: -1.6, z: -12.6 },
    p10: { x: -7.2, z: -8.5 },
    d1: { x: -1.8, z: -11.0 },
    d2: { x: 1.0, z: -9.8 },
    d3: { x: -2.4, z: -13.2 },
    d4: { x: 2.0, z: -14.2 },
  },
  trapTargets: {
    p2End: { x: -3.8, z: -6.6 },
    d1End: { x: -2.7, z: -6.6 },
    d2End: { x: -2.0, z: -7.6 },
    d3End: { x: 1.4, z: -17.4 },
  },
  solutionTargets: {
    p6Bait: { x: 8.6, z: -11.5 },
    d2Pulled: { x: 3.1, z: -9.2 },
    d1Shifted: { x: -2.7, z: -6.6 },
    p8Pocket: { x: -0.6, z: -13.1 },
    d4Shifted: { x: 2.0, z: -14.2 },
    p10Surge: { x: -3.8, z: -13.2 },
    optionBControl: { x: 4.4, z: -13.8 },
  },
  phaseCopy: {
    freezeFog: {
      primary: 'يمشي... وينتظر الجاهز؟',
      accent: 'أذكى خدعة في الكرة',
      sub: 'سكون #10 خارج القوس وهدوء #7 داخل المنطقة',
    },
    instinctPass: {
      primary: '1. ميسي:',
      accent: 'يمشي ويمسح الملعب',
      sub: 'يمشي ببطء 4 أمتار بعيداً عن الرقابة... فيتراخى المدافع',
    },
    trapClosure: {
      primary: 'يسحب ثلاثة مدافعين...',
      accent: 'فيفتح المرمى',
      sub: 'لحظة استلامه تندفع 3 عناصر نحوه... ويُفتح الممر الذهبي خلفهم',
    },
    rewindClear: {
      primary: '2. كريستيانو:',
      accent: 'العكس داخل المنطقة',
      sub: 'مراقبة لصيقة داخل الصندوق قبل لحظة التحول والخدعة',
    },
    revealDeception: {
      primary: 'خطوة تسحب المدافع...',
      accent: 'ثم ارتداد للخلف',
      sub: 'اندفاع 4 أمتار للقائم القريب ثم ارتداد 3 أمتار يترك المدافع خلفه',
    },
    mindPath: {
      primary: 'لم تأتِ على الجاهز...',
      accent: 'هو من صنع الفراغ',
      sub: 'العرضية تهبط في المساحة التي صنعها قبل ثانيتين',
    },
    goldenRule: {
      primary: 'الزاوية العمياء',
      accent: 'القاعدة الذهبية',
      sub: 'لا تراقب الكرة فقط... راقب المهاجم بدون كرة',
    },
  },
};

export const DEFAULT_EPISODE: EpisodeConfig = EPISODE_STILLNESS_MESSI_CR7;

export const BUILTIN_EPISODES: readonly EpisodeConfig[] = [
  EPISODE_STILLNESS_MESSI_CR7,
  EPISODE_01,
  EPISODE_02,
] as const;

export const PUNCTUATION_PAUSE_SEC = 0.35;

export interface ArabicSpeechMetrics {
  spokenChars: number;
  wordCount: number;
  pauseCount: number;
  weight: number;
}

/**
 * Computes spoken length + pause count (0.35s per comma/period/ellipsis) for Arabic text
 * so chapter timings mirror actual TTS pacing without diacritic skew.
 */
export function countArabicSpeechMetrics(text: string): ArabicSpeechMetrics {
  const clean = text.trim();
  if (!clean) {
    return { spokenChars: 0, wordCount: 0, pauseCount: 0, weight: 0 };
  }
  const pauseMatches = clean.match(/\.{2,}|…|[،,.؟!؛]/g);
  const pauseCount = pauseMatches ? pauseMatches.length : 0;

  // Strip Arabic diacritics, punctuation, and whitespace for true spoken character weight
  const spokenOnly = clean
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[\s.,،؟!؛:…\-—()«»"']/g, '');
  const spokenChars = spokenOnly.length;

  const words = clean
    .replace(/[.,،؟!؛:…\-—()«»"']/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = words.length;

  const weight = spokenChars + wordCount * 2.0;
  return { spokenChars, wordCount, pauseCount, weight };
}

function splitEditedScriptAcrossChapters(
  script: string,
  baseChapters: readonly BlindSpotChapter[]
): string[] | null {
  const trimmed = script.trim();
  if (!trimmed || baseChapters.length === 0) return null;

  // If user formatted one paragraph/line per chapter, map directly
  const lines = trimmed
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === baseChapters.length) {
    return lines;
  }

  // Otherwise split into clause/sentence chunks and assign proportionally to chapter durations
  const clauses = trimmed
    .split(/(?<=[.؟!…]|\.{2,})\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (clauses.length < baseChapters.length) {
    return null;
  }

  const totalBaseDur = baseChapters.reduce(
    (acc, ch) => acc + Math.max(0.1, ch.endSec - ch.startSec),
    0
  );
  const totalWeight = clauses.reduce((acc, c) => acc + Math.max(1, countArabicSpeechMetrics(c).weight), 0);
  const assigned: string[] = Array.from({ length: baseChapters.length }, () => '');

  let clauseIdx = 0;
  let cumClauseWeight = 0;
  let cumTargetWeight = 0;

  for (let i = 0; i < baseChapters.length; i++) {
    const ch = baseChapters[i]!;
    cumTargetWeight += ((ch.endSec - ch.startSec) / Math.max(0.01, totalBaseDur)) * totalWeight;
    const parts: string[] = [];
    const remainingChapters = baseChapters.length - 1 - i;

    while (clauseIdx < clauses.length - remainingChapters) {
      const clause = clauses[clauseIdx]!;
      const w = Math.max(1, countArabicSpeechMetrics(clause).weight);
      if (parts.length > 0 && cumClauseWeight + w * 0.5 > cumTargetWeight) {
        break;
      }
      parts.push(clause);
      cumClauseWeight += w;
      clauseIdx++;
    }
    assigned[i] = parts.join(' ');
  }

  return assigned;
}

/**
 * Dynamically recalculates every chapter's [startSec, endSec] timestamps to match
 * an exact audioBuffer.duration, proportional to each chapter's Arabic narration
 * length + 0.35s punctuation pauses.
 */
export function recalculateChaptersByNarration(
  baseChapters: readonly BlindSpotChapter[],
  targetDurationSec: number,
  overrideScript?: string,
  baseFullScript?: string
): BlindSpotChapter[] {
  const safeDuration = Math.max(1.0, Number.isFinite(targetDurationSec) ? targetDurationSec : 42.0);
  if (baseChapters.length === 0) return [];

  const useOverride =
    typeof overrideScript === 'string' &&
    overrideScript.trim().length > 0 &&
    (!baseFullScript || overrideScript.trim() !== baseFullScript.trim());

  const overrideSegments = useOverride
    ? splitEditedScriptAcrossChapters(overrideScript, baseChapters)
    : null;

  const narrations = baseChapters.map((ch, idx) =>
    overrideSegments ? overrideSegments[idx] || ch.narration || '' : ch.narration || ''
  );
  const hasNarration = narrations.every((n) => n.trim().length > 0);

  if (!hasNarration) {
    const baseTotal = baseChapters.reduce(
      (acc, ch) => acc + Math.max(0.1, ch.endSec - ch.startSec),
      0
    );
    let cursor = 0;
    return baseChapters.map((ch, idx) => {
      const span = ((ch.endSec - ch.startSec) / Math.max(0.01, baseTotal)) * safeDuration;
      const startSec = cursor;
      const endSec = idx === baseChapters.length - 1 ? safeDuration : cursor + span;
      cursor = endSec;
      return { ...ch, startSec, endSec };
    });
  }

  const metrics = narrations.map((n) => countArabicSpeechMetrics(n));
  const totalPauses = metrics.reduce((acc, m) => acc + m.pauseCount, 0);
  const rawPauseBudget = totalPauses * PUNCTUATION_PAUSE_SEC;
  // Cap total pause budget at 35% of audio duration so very short clips never starve speech time
  const effectivePauseUnit =
    rawPauseBudget > safeDuration * 0.35 && totalPauses > 0
      ? (safeDuration * 0.35) / totalPauses
      : PUNCTUATION_PAUSE_SEC;

  const totalPauseSec = totalPauses * effectivePauseUnit;
  const speechBudgetSec = Math.max(0.01, safeDuration - totalPauseSec);
  const totalSpeechWeight = Math.max(
    1,
    metrics.reduce((acc, m) => acc + m.weight, 0)
  );

  let cursor = 0;
  return baseChapters.map((ch, idx) => {
    const m = metrics[idx]!;
    const chDuration =
      m.pauseCount * effectivePauseUnit + (m.weight / totalSpeechWeight) * speechBudgetSec;
    const startSec = cursor;
    const endSec = idx === baseChapters.length - 1 ? safeDuration : cursor + chDuration;
    cursor = endSec;
    return {
      ...ch,
      startSec,
      endSec,
      narration: narrations[idx],
    };
  });
}

/**
 * Returns an EpisodeConfig whose durationSec and chapter boundaries are locked
 * 1:1 to a generated or uploaded AudioBuffer duration.
 */
export function syncEpisodeToAudioDuration(
  baseEpisode: EpisodeConfig,
  audioDurationSec: number,
  activeScript?: string
): EpisodeConfig {
  const safeDur = Math.max(1.0, Number.isFinite(audioDurationSec) ? audioDurationSec : baseEpisode.durationSec);
  const syncedChapters = recalculateChaptersByNarration(
    baseEpisode.chapters,
    safeDur,
    activeScript,
    baseEpisode.voiceoverScript
  );
  return {
    ...baseEpisode,
    durationSec: safeDur,
    chapters: syncedChapters,
  };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function readStr(val: unknown, fallback: string, maxLen = 140): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback;
}

function readVec2(val: unknown, fallback: Vec2XZ): Vec2XZ {
  if (!val || typeof val !== 'object') return fallback;
  const obj = val as Record<string, unknown>;
  return {
    x: clampNum(obj['x'], -9.8, 9.8, fallback.x),
    z: clampNum(obj['z'], -15.5, 15.5, fallback.z),
  };
}

function readPhase(val: unknown, fallback: PhaseCopyEntry): PhaseCopyEntry {
  if (!val || typeof val !== 'object') return fallback;
  const obj = val as Record<string, unknown>;
  return {
    primary: readStr(obj['primary'], fallback.primary, 70),
    accent: readStr(obj['accent'], fallback.accent, 60),
    sub: readStr(obj['sub'], fallback.sub, 90),
  };
}

/**
 * Validates and clamps any AI-generated JSON object into a rock-solid EpisodeConfig
 * guaranteed to sit cleanly inside the 6v6 pitch boundaries (-9.8..9.8, -15.5..15.5).
 */
export function normalizeEpisodeConfig(
  raw: unknown,
  episodeNumber: string
): EpisodeConfig {
  const base = EPISODE_01;
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const tn = (obj['tokenNumbers'] as Record<string, unknown> | undefined) ?? {};
  const init = (obj['initialPositions'] as Record<string, unknown> | undefined) ?? {};
  const trap = (obj['trapTargets'] as Record<string, unknown> | undefined) ?? {};
  const sol = (obj['solutionTargets'] as Record<string, unknown> | undefined) ?? {};
  const pc = (obj['phaseCopy'] as Record<string, unknown> | undefined) ?? {};

  const title = readStr(obj['title'], 'تكتيك الزاوية العمياء', 64);

  return {
    id: `ep-${episodeNumber}-ai-${Date.now()}`,
    episodeNumber,
    title,
    subtitle: readStr(obj['subtitle'], 'تحليل تكتيكي 6 ضد 6', 64),
    choreography: 'classic-42s',
    durationSec: 42.0,
    chapters: CLASSIC_42S_CHAPTERS,
    optionALabel: readStr(obj['optionALabel'], 'أ: الخيار الخادع', 32),
    optionBLabel: readStr(obj['optionBLabel'], 'ب: مسار العقل', 32),
    goldenRule: readStr(obj['goldenRule'], base.goldenRule, 120),
    voiceoverScript: readStr(obj['voiceoverScript'], base.voiceoverScript, 1500),
    tokenNumbers: {
      p6: readStr(tn['p6'], '6', 2),
      p2: readStr(tn['p2'], '2', 2),
      p8: readStr(tn['p8'], '8', 2),
      p10: readStr(tn['p10'], '10', 2),
    },
    initialPositions: {
      p6: readVec2(init['p6'], base.initialPositions.p6),
      p2: readVec2(init['p2'], base.initialPositions.p2),
      p8: readVec2(init['p8'], base.initialPositions.p8),
      p10: readVec2(init['p10'], base.initialPositions.p10),
      d1: readVec2(init['d1'], base.initialPositions.d1),
      d2: readVec2(init['d2'], base.initialPositions.d2),
      d3: readVec2(init['d3'], base.initialPositions.d3),
      d4: readVec2(init['d4'], base.initialPositions.d4),
    },
    trapTargets: {
      p2End: readVec2(trap['p2End'], base.trapTargets.p2End),
      d1End: readVec2(trap['d1End'], base.trapTargets.d1End),
      d2End: readVec2(trap['d2End'], base.trapTargets.d2End),
      d3End: readVec2(trap['d3End'], base.trapTargets.d3End),
    },
    solutionTargets: {
      p6Bait: readVec2(sol['p6Bait'], base.solutionTargets.p6Bait),
      d2Pulled: readVec2(sol['d2Pulled'], base.solutionTargets.d2Pulled),
      d1Shifted: readVec2(sol['d1Shifted'], base.solutionTargets.d1Shifted),
      p8Pocket: readVec2(sol['p8Pocket'], base.solutionTargets.p8Pocket),
      d4Shifted: readVec2(sol['d4Shifted'], base.solutionTargets.d4Shifted),
      p10Surge: readVec2(sol['p10Surge'], base.solutionTargets.p10Surge),
      optionBControl: readVec2(sol['optionBControl'], base.solutionTargets.optionBControl),
    },
    phaseCopy: {
      freezeFog: readPhase(pc['freezeFog'], base.phaseCopy.freezeFog),
      instinctPass: readPhase(pc['instinctPass'], base.phaseCopy.instinctPass),
      trapClosure: readPhase(pc['trapClosure'], base.phaseCopy.trapClosure),
      rewindClear: readPhase(pc['rewindClear'], base.phaseCopy.rewindClear),
      revealDeception: readPhase(pc['revealDeception'], base.phaseCopy.revealDeception),
      mindPath: readPhase(pc['mindPath'], base.phaseCopy.mindPath),
      goldenRule: {
        primary: 'الزاوية العمياء',
        accent: 'القاعدة الذهبية',
        sub: `الحلقة ${episodeNumber} • ${title}`,
      },
    },
  };
}

function readStoredUserApiKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem('tactix_studio_settings_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { geminiApiKeys?: string[]; geminiApiKey?: string };
    const list: string[] = [];
    if (Array.isArray(parsed.geminiApiKeys)) {
      for (const k of parsed.geminiApiKeys) {
        if (typeof k === 'string' && k.trim()) list.push(k.trim());
      }
    }
    if (typeof parsed.geminiApiKey === 'string' && parsed.geminiApiKey.trim()) {
      list.push(parsed.geminiApiKey.trim());
    }
    return list;
  } catch {
    return [];
  }
}

/**
 * Generates a brand-new 42-second Blind Spot 3D EpisodeConfig via the server-side
 * Gemini API proxy (/api/ai/generate-json) without exposing any API keys in the browser.
 */
export async function generateEpisodeWithAi(
  topic: string,
  nextEpisodeNumber: string
): Promise<EpisodeConfig> {
  const cleanTopic = topic.trim();
  if (!cleanTopic) {
    throw new Error('اكتب موضوعاً تكتيكياً أولاً (مثال: فخ التمرير للخلف تحت الضغط).');
  }

  const prompt = `أنت محلل تكتيكي نخبوي ومخرج حلقات "الزاوية العمياء 3D" (فيديو عمودي 9:16 مدته 42 ثانية لملعب سداسي 6v6).
صمّم حلقة كاملة حول الموضوع التالي:
"${cleanTopic}"

القواعد الصارمة:
- ممنوع ذكر كلمة FIFA أو أي تحية افتتاحية.
- الإحداثيات داخل ملعب 6v6 أبعاده: x بين -9.5 و +9.5، z بين -15 و +15 (الهجوم باتجاه -z، الدفاع باتجاه +z).
- يجب أن يكون p6 حامل الكرة، p2 خيار الفخ الخادع (الغريزة)، p8 خيار العمق الذكي، p10 المهاجم المنطلق في المساحة، و d1..d4 المدافعون الأربعة.
- اكتب voiceoverScript بالعربية الفصحى الوثائقية الهادئة والحادة (حوالي 95–120 كلمة تناسب 42 ثانية).
- أرجع JSON صالحاً فقط بهذا الشكل بالضبط:
{
  "title": "عنوان قصير قوي (3-5 كلمات)",
  "subtitle": "وصف مختصر (3-5 كلمات)",
  "optionALabel": "أ: خيار الفخ (2-3 كلمات)",
  "optionBLabel": "ب: خيار العقل (2-3 كلمات)",
  "goldenRule": "قاعدة تكتيكية ذهبية ختامية في جملة واحدة قصيرة حادة",
  "voiceoverScript": "النص الوثائقي العربي الكامل لمدة 42 ثانية",
  "tokenNumbers": { "p6": "6", "p2": "2", "p8": "8", "p10": "10" },
  "initialPositions": {
    "p6": { "x": -2.4, "z": 6.8 },
    "p2": { "x": 8.4, "z": 2.2 },
    "p8": { "x": 1.2, "z": -2.6 },
    "p10": { "x": -3.8, "z": -8.6 },
    "d1": { "x": 2.0, "z": 3.4 },
    "d2": { "x": 5.4, "z": -1.2 },
    "d3": { "x": 8.0, "z": -4.8 },
    "d4": { "x": -3.0, "z": -4.2 }
  },
  "trapTargets": {
    "p2End": { "x": 9.1, "z": 2.7 },
    "d1End": { "x": 6.5, "z": 3.4 },
    "d2End": { "x": 7.6, "z": 0.7 },
    "d3End": { "x": 9.4, "z": -0.3 }
  },
  "solutionTargets": {
    "p6Bait": { "x": -1.0, "z": 5.1 },
    "d2Pulled": { "x": 3.8, "z": 1.3 },
    "d1Shifted": { "x": 3.5, "z": 3.9 },
    "p8Pocket": { "x": 1.3, "z": -3.0 },
    "d4Shifted": { "x": -1.1, "z": -5.0 },
    "p10Surge": { "x": -2.2, "z": -13.4 },
    "optionBControl": { "x": 2.7, "z": 2.3 }
  },
  "phaseCopy": {
    "freezeFog": { "primary": "سطر أول قصير", "accent": "أيهما الفخ؟", "sub": "شرح مختصر" },
    "instinctPass": { "primary": "قرار الغريزة", "accent": "سطر ذهبي قصير", "sub": "شرح مختصر" },
    "trapClosure": { "primary": "سطر الخطأ", "accent": "انغلاق الفخ بالكامل", "sub": "شرح مختصر" },
    "rewindClear": { "primary": "أعِد اللقطة... وارفع الضباب", "accent": "◄◄ قراءة الصورة الكاملة", "sub": "شرح مختصر" },
    "revealDeception": { "primary": "سطر الكشف", "accent": "سطر ذهبي قصير", "sub": "شرح مختصر" },
    "mindPath": { "primary": "سطر الحل", "accent": "مسار العقل في لمستين", "sub": "شرح مختصر" }
  }
}`;

  const apiKeys = readStoredUserApiKeys();
  const res = await fetch('/api/ai/generate-json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      ...(apiKeys.length > 0 ? { apiKeys } : {}),
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    jsonText?: string;
    error?: string;
  };

  if (!res.ok || !payload.jsonText) {
    throw new Error(payload.error || 'تعذر توليد الحلقة الجديدة من Gemini.');
  }

  const cleaned = payload.jsonText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('استجابة Gemini لم تكن بصيغة JSON صالحة. حاول مرة أخرى.');
  }

  return normalizeEpisodeConfig(parsed, nextEpisodeNumber);
}
