import { TacticalMoveId } from './types';

export type PlayerPositionGroup = 'ST' | 'Winger' | 'CAM' | 'CM_CDM' | 'CB_FB' | 'GK';

export type PlayerSignatureVisual =
  | 'r2_curl'
  | 'low_driven'
  | 'cover_shadow'
  | 'through_ball'
  | 'press_escape'
  | 'overlap_cross'
  | 'sweeper_angle';

export interface PlayerMicroSkill {
  ar: string;
  en: string;
  shortAr: string;
  shortEn: string;
}

export interface WorldClassPlayerDNA {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  positionCode: 'ST' | 'RW' | 'LW' | 'CAM' | 'CM' | 'CDM' | 'CB' | 'LB' | 'RB' | 'GK';
  positionGroup: PlayerPositionGroup;
  jerseyNumber: number;
  sportsDbQuery: string;
  wikiTitle: string;
  signatureVisual: PlayerSignatureVisual;
  amateurMistake: {
    ar: string;
    en: string;
    shortCalloutAr: string;
    shortCalloutEn: string;
  };
  microSkills: [PlayerMicroSkill, PlayerMicroSkill, PlayerMicroSkill];
  moveSequence: [TacticalMoveId, TacticalMoveId, TacticalMoveId, TacticalMoveId];
  smallSidedTip: {
    ar: string;
    en: string;
  };
  debateQuestion5050: {
    ar: string;
    en: string;
  };
}

export const POSITION_FILTER_META: Array<{
  id: 'ALL' | PlayerPositionGroup;
  labelAr: string;
  labelEn: string;
}> = [
  { id: 'ALL', labelAr: 'الكل (50)', labelEn: 'All (50)' },
  { id: 'ST', labelAr: 'رأس حربة (ST)', labelEn: 'ST' },
  { id: 'Winger', labelAr: 'جناح (RW/LW)', labelEn: 'Winger' },
  { id: 'CAM', labelAr: 'صانع لعب (CAM)', labelEn: 'CAM' },
  { id: 'CM_CDM', labelAr: 'وسط وارتكاز (CM/CDM)', labelEn: 'CM/CDM' },
  { id: 'CB_FB', labelAr: 'دفاع وأظهرة (CB/FB)', labelEn: 'CB/FB' },
  { id: 'GK', labelAr: 'حارس (GK)', labelEn: 'GK' },
];

export const WORLD_CLASS_PLAYERS_DB: WorldClassPlayerDNA[] = [
  // =========================================================================
  // [ST — 9 Players]
  // =========================================================================
  {
    id: 'cristiano-ronaldo',
    slug: 'cristiano-ronaldo',
    nameAr: 'كريستيانو رونالدو',
    nameEn: 'Cristiano Ronaldo',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 7,
    sportsDbQuery: 'Cristiano Ronaldo',
    wikiTitle: 'Cristiano_Ronaldo',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'الوقوف ثابتاً أمام المدافع وانتظار العرضية وسط الزحمة بلا تمويه',
      en: 'Standing flat in front of your marker waiting for a cross with zero separation',
      shortCalloutAr: 'وقوف ثابت أمام المدافع ❌',
      shortCalloutEn: 'STATIC IN THE BOX ❌',
    },
    microSkills: [
      {
        ar: 'حركة مزدوجة: خطوة قصيرة للأمام تسحب المدافع ثم انفجار للخلف',
        en: 'Double movement: fake short toward the ball then explode into space behind',
        shortAr: 'حركة مزدوجة لفك الرقابة',
        shortEn: 'Double movement separation',
      },
      {
        ar: 'تسديدة أرضية زاحفة بقوة نحو الزاوية البعيدة تصعّب مهمة الحارس',
        en: 'Low driven finish across the keeper straight into the far bottom corner',
        shortAr: 'إنهاء أرضي زاحف للبعيدة',
        shortEn: 'Low driven far-post finish',
      },
      {
        ar: 'مهاجمة القائم البعيد من النقطة العمياء خلف كتف الظهير',
        en: 'Blind-side back-post attack darting off the far fullback’s shoulder',
        shortAr: 'اقتحام القائم البعيد بالعمياء',
        shortEn: 'Blind-side back-post crash',
      },
    ],
    moveSequence: ['decoy_run_opening_lane', 'blind_side_ghost_run', 'back_post_isolation', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في السباعي والسداسي: اعمل خطوة تمويه للداخل ثم اسحب خلف المدافع على القائم البعيد قبل ما يمرر زميلك بثانية.',
      en: 'In 5-a-side & 7-a-side: check one yard short to freeze your marker, then dart to the back post for a tap-in.',
    },
    debateQuestion5050: {
      ar: 'أخطر سلاح لرونالدو داخل الصندوق: الحركة المزدوجة أم اقتحام القائم البعيد؟',
      en: 'Ronaldo’s deadliest box weapon: double movement separation or back-post timing?',
    },
  },
  {
    id: 'erling-haaland',
    slug: 'erling-haaland',
    nameAr: 'إيرلينغ هالاند',
    nameEn: 'Erling Haaland',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 9,
    sportsDbQuery: 'Erling Haaland',
    wikiTitle: 'Erling_Haaland',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'الركض بخط مستقيم والوقوع في التسلل أو أخذ لمسة زائدة داخل المنطقة',
      en: 'Sprinting straight offside or taking an unnecessary extra touch inside the box',
      shortCalloutAr: 'تسلل ولمسة زائدة ❌',
      shortCalloutEn: 'OFFSIDE & EXTRA TOUCH ❌',
    },
    microSkills: [
      {
        ar: 'انطلاقة قطرية تكسر مصيدة التسلل بين قلبي الدفاع بزاوية مثالية',
        en: 'Curved diagonal sprint splitting the two centre-backs to beat the offside trap',
        shortAr: 'انطلاقة قطرية تكسر التسلل',
        shortEn: 'Diagonal offside-trap sprint',
      },
      {
        ar: 'تثبيت الفجوة بين قلبي الدفاع لإرباك قرار التغطية',
        en: 'Pinning the gap between both centre-backs so neither knows who steps out',
        shortAr: 'تثبيت فجوة قلبي الدفاع',
        shortEn: 'Pinning the CB gap',
      },
      {
        ar: 'إنهاء فوري بلمسة واحدة داخل الصندوق قبل غلق زاوية التسديد',
        en: 'Ruthless one-touch box finish before the keeper or defender can set',
        shortAr: 'إنهاء فوري بلمسة واحدة',
        shortEn: 'One-touch box finish',
      },
    ],
    moveSequence: ['high_line_offside_trap', 'blind_side_ghost_run', 'decoy_run_opening_lane', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في ملاعب الحجز: اركض بزاوية قطرية بين آخر مدافعين وسدد بلمسة واحدة مباشرة قبل ما يضغطك الحارس.',
      en: 'In Sunday League 7-a-side: curve your run across the last defender and finish first-time without controlling.',
    },
    debateQuestion5050: {
      ar: 'لمهاجم الصندوق المثالي: تفضّل لمسة هالاند المباشرة أم مراوغة المهاجم المهاري؟',
      en: 'Pure #9 finishing: Haaland’s brutal one-touch strikes or a tricky box dribbler?',
    },
  },
  {
    id: 'kylian-mbappe',
    slug: 'kylian-mbappe',
    nameAr: 'كيليان مبابي',
    nameEn: 'Kylian Mbappe',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 9,
    sportsDbQuery: 'Kylian Mbappe',
    wikiTitle: 'Kylian_Mbapp%C3%A9',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'التسديد بوضعية جسد مكشوفة يقرأها الحارس مسبقاً ويغلق الزاوية البعيدة',
      en: 'Telegraphing your hips toward the far post so the keeper reads the shot early',
      shortCalloutAr: 'وضعية جسد مكشوفة للحارس ❌',
      shortCalloutEn: 'TELEGRAPHED FINISH ❌',
    },
    microSkills: [
      {
        ar: 'مهاجمة المساحة خلف الظهير المتقدم فور استلام لاعب الوسط للكرة',
        en: 'Exploding into the space behind a high fullback the instant the passer lifts his head',
        shortAr: 'ضرب ظهر الظهير المتقدم',
        shortEn: 'Attack behind high fullback',
      },
      {
        ar: 'فتح الوركين للتمويه بالتسديد للزاوية البعيدة ليجبر الحارس على التحرك',
        en: 'Opening hips wide to sell the far-post curler and shift the keeper’s weight',
        shortAr: 'تمويه الورك نحو البعيدة',
        shortEn: 'Open-hip far-post fake',
      },
      {
        ar: 'إغلاق القدم فجأة والتسديد الصاروخي في الزاوية القريبة المغلقة',
        en: 'Snapping the ankle late to rifle a bullet straight inside the near post',
        shortAr: 'تسديدة مفاجئة بالقريبة',
        shortEn: 'Disguised near-post strike',
      },
    ],
    moveSequence: ['fast_vertical_counter_3v2', 'blind_side_ghost_run', 'inverted_winger_pin', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'عند الانفراد في 6v6: افتح جسمك كأنك ستركّنها للبعيدة، ولحظة ميلان الحارس اضربها أرضية في القريبة.',
      en: 'On a 1v1 in 6-a-side: open your hips like you’re curling far post, then snap it low inside the near post.',
    },
    debateQuestion5050: {
      ar: 'عند الانفراد 1 ضد 1: التسديد المخادع بالقريبة مثل مبابي أم الركنة الهادئة بالبعيدة؟',
      en: '1v1 vs the keeper: Mbappe’s disguised near-post rocket or a calm far-post curler?',
    },
  },
  {
    id: 'robert-lewandowski',
    slug: 'robert-lewandowski',
    nameAr: 'روبرت ليفاندوفسكي',
    nameEn: 'Robert Lewandowski',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 9,
    sportsDbQuery: 'Robert Lewandowski',
    wikiTitle: 'Robert_Lewandowski',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'استلام الكرة وظهرك للمرمى بعيداً عن المدافع فيخطفها منك من اللمسة الأولى',
      en: 'Receiving back-to-goal without feeling the defender so he nicks it cleanly off your first touch',
      shortCalloutAr: 'فقدان الكرة وظهرك للمرمى ❌',
      shortCalloutEn: 'SOFT HOLD-UP PLAY ❌',
    },
    microSkills: [
      {
        ar: 'تثبيت المدافع بظهرك وجسمك وذراعك قبل وصول التمريرة لتشعر بموقعه',
        en: 'Pinning the centre-back with your back and arm before arrival to feel which side he leans',
        shortAr: 'تثبيت المدافع بالظهر والذراع',
        shortEn: 'Back-to-goal defender pin',
      },
      {
        ar: 'دوران محوري خاطف على قدم الارتكاز بمجرد اندفاع المدافع لجهة واحدة',
        en: 'Explosive pivot turn on the standing foot the moment the defender over-commits',
        shortAr: 'دوران محوري سريع على الارتكاز',
        shortEn: 'Standing-foot pivot turn',
      },
      {
        ar: 'إنهاء قاتل لأنصاف الفرص بتوازن جسدي كامل من أي زاوية ضيقة',
        en: 'Clinical half-chance finishing with balanced hips from tight penalty-box angles',
        shortAr: 'حسم أنصاف الفرص بتوازن',
        shortEn: 'Clinical half-chance finish',
      },
    ],
    moveSequence: ['false9_drop_space_attack', 'wall_pass_give_and_go', 'decoy_run_opening_lane', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في الخماسي والسداسي: الزق بظهرك في المدافع لتشعر بأي جهة يضغط، ثم لف حوله بالجهة المعاكسة بلمسة واحدة.',
      en: 'In 5-a-side pivot play: feel which hip the defender pushes, then roll off his opposite shoulder in one motion.',
    },
    debateQuestion5050: {
      ar: 'أفضل رأس حربة كلاسيكي بظهره للمرمى: ليفاندوفسكي أم كريم بنزيما؟',
      en: 'Better back-to-goal striker craft: Lewandowski’s box pivot or Benzema’s link-up?',
    },
  },
  {
    id: 'karim-benzema',
    slug: 'karim-benzema',
    nameAr: 'كريم بنزيما',
    nameEn: 'Karim Benzema',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 9,
    sportsDbQuery: 'Karim Benzema',
    wikiTitle: 'Karim_Benzema',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'البقاء محاصراً بين قلبي الدفاع بلا لمس للكرة وترك الأجنحة معزولة',
      en: 'Staying trapped between both centre-backs all match while your wingers stay isolated',
      shortCalloutAr: 'مهاجم معزول وسط الدفاع ❌',
      shortCalloutEn: 'ISOLATED #9 TRAP ❌',
    },
    microSkills: [
      {
        ar: 'النزول لنصف المساحة لسحب قلب الدفاع وإفراغ العمق للأجنحة',
        en: 'Dropping into the half-space to drag a centre-back out and open the central lane',
        shortAr: 'النزول لنصف المساحة وسحب المدافع',
        shortEn: 'Half-space drop dragging CB',
      },
      {
        ar: 'تمريرة جدارية من لمسة واحدة (One-Two) تضرب خط الوسط فوراً',
        en: 'Crisp one-touch wall pass unlocking the oncoming midfielder at full pace',
        shortAr: 'جدارية لمسة واحدة سريعة',
        shortEn: 'One-touch wall pass',
      },
      {
        ar: 'إعادة التمركز الذكي داخل الصندوق بمسافة مثالية لحظة العرضية',
        en: 'Smart delayed box arrival finding the pocket defenders abandon during crosses',
        shortAr: 'تمركز ذكي داخل الصندوق',
        shortEn: 'Smart box cross positioning',
      },
    ],
    moveSequence: ['false9_drop_space_attack', 'wall_pass_give_and_go', 'third_man_combination', 'back_post_isolation'],
    smallSidedTip: {
      ar: 'في السباعي: انزل خطوتين لاستلام الكرة بلمسة واحدة لزميلك المندفع ثم ادخل فوراً للمساحة التي أفرغتها.',
      en: 'In 7-a-side: drop into the pocket, bounce a one-touch wall pass wide, and peel back into the vacated box.',
    },
    debateQuestion5050: {
      ar: 'تفضّل لفريقك مهاجم يربط اللعب مثل بنزيما أم قناص صندوق مثل هالاند؟',
      en: 'For your team: a link-up false-9 like Benzema or a pure box killer like Haaland?',
    },
  },
  {
    id: 'harry-kane',
    slug: 'harry-kane',
    nameAr: 'هاري كين',
    nameEn: 'Harry Kane',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 9,
    sportsDbQuery: 'Harry Kane',
    wikiTitle: 'Harry_Kane',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'طلب الكرة في العمق دائماً رغم تكتل الدفاع وإضاعة فرصة التحول القطري',
      en: 'Asking for balls into a packed box instead of dropping to quarterback diagonal switches',
      shortCalloutAr: 'تكتل بلا حلول تمرير ❌',
      shortCalloutEn: 'STUCK AGAINST LOW BLOCK ❌',
    },
    microSkills: [
      {
        ar: 'دور المهاجم صانع اللعب بالنزول العميق واستلام الكرة بوجهه للملعب',
        en: 'Deep playmaking striker dropping into #10 zones facing forward with time',
        shortAr: 'مهاجم صانع لعب بالعمق',
        shortEn: 'Deep playmaking drop',
      },
      {
        ar: 'تمريرة قطرية طويلة تضرب المساحة خلف خط الدفاع نحو الأجنحة السريعة',
        en: 'Laser diagonal switch splitting the back line into sprinting wingers',
        shortAr: 'تمريرة قطرية خلف الدفاع',
        shortEn: 'Diagonal switch behind line',
      },
      {
        ar: 'تسديدة أرضية مخادعة تمر بين قدمي المدافع وتخفي زاوية رؤية الحارس',
        en: 'Disguised low finish threaded through the defender’s legs screening the keeper’s sightline',
        shortAr: 'تسديدة مخادعة بين القدمين',
        shortEn: 'Through-the-legs low finish',
      },
    ],
    moveSequence: ['false9_drop_space_attack', 'switch_of_play_diagonal', 'third_man_combination', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'عندما يغلق الخصم العمق في 7v7: انزل لوسط الملعب وارمِ الكرة القطرية للجناح العكسي قبل ما يتحول الدفاع.',
      en: 'Against a 7-a-side low block: drop deep as the spare passer and whip the diagonal switch to the far winger.',
    },
    debateQuestion5050: {
      ar: 'من الأكثر تكاملاً كمهاجم وصانع لعب في نفس الوقت: هاري كين أم كريم بنزيما؟',
      en: 'More complete playmaking #9: Harry Kane’s passing range or Benzema’s tight combinations?',
    },
  },
  {
    id: 'ronaldo-r9',
    slug: 'ronaldo-r9',
    nameAr: 'رونالدو الظاهرة (R9)',
    nameEn: 'Ronaldo R9',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 9,
    sportsDbQuery: 'Ronaldo Nazario',
    wikiTitle: 'Ronaldo_(Brazilian_footballer)',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'التسرع في التسديد داخل جسم الحارس بمجرد الانفراد بدلاً من إخلال توازنه',
      en: 'Smashing your 1v1 straight into the rushing keeper instead of making him commit first',
      shortCalloutAr: 'تسديد متسرع بجسم الحارس ❌',
      shortCalloutEn: 'RUSHING THE 1v1 ❌',
    },
    microSkills: [
      {
        ar: 'مراوغة مصغّرة عالية السرعة داخل الصندوق بلمسات لصيقة بالقدم',
        en: 'High-speed micro-dribble inside the box keeping the ball glued at full stride',
        shortAr: 'مراوغة مصغّرة بسرعة عالية',
        shortEn: 'High-speed box micro-dribble',
      },
      {
        ar: 'تمويه جسدي خاطف يُسقط الحارس أرضاً قبل الوصول إليه بخطوتين',
        en: 'Sharp shoulder feint dropping the rushing keeper onto the turf two yards early',
        shortAr: 'تمويه يُسقط الحارس مبكراً',
        shortEn: 'Feinting the keeper down',
      },
      {
        ar: 'تجاوز الحارس بلمسة جانبية نظيفة وإيداع الكرة في المرمى الخالي',
        en: 'Rounding the committed keeper with one clean side-touch for an empty-net finish',
        shortAr: 'مراوغة الحارس والإنهاء الهادئ',
        shortEn: 'Rounding the keeper cleanly',
      },
    ],
    moveSequence: ['fast_vertical_counter_3v2', 'decoy_run_opening_lane', 'wall_pass_give_and_go', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في الانفرادات بحجز 5v5: لا تستعجل التسديد — اعمل هزّة كتف بسيطة تسحب الحارس لجهة ثم مر من الجهة المفتوحة.',
      en: 'On 5-a-side breakaways: sell one sharp shoulder drop to commit the keeper, then glide past into the open net.',
    },
    debateQuestion5050: {
      ar: 'في قمة مستواه: هل رونالدو الظاهرة R9 أعظم مهاجم صندوق في تاريخ كرة القدم؟',
      en: 'Peak for peak: is R9 still the most unstoppable 1v1 striker in football history?',
    },
  },
  {
    id: 'thierry-henry',
    slug: 'thierry-henry',
    nameAr: 'تييري هنري',
    nameEn: 'Thierry Henry',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 14,
    sportsDbQuery: 'Thierry Henry',
    wikiTitle: 'Thierry_Henry',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'الاندفاع للزاوية الضيقة والتسديد بعشوائية بقوة زائدة خارج المرمى',
      en: 'Driving down a dead wide angle and blasting wildly over the bar instead of opening your body',
      shortCalloutAr: 'تسديد عشوائي بزاوية مغلقة ❌',
      shortCalloutEn: 'RUSHED WIDE SHOT ❌',
    },
    microSkills: [
      {
        ar: 'اختراق نصف المساحة اليسرى بزاوية 45 درجة تفتح كل المرمى أمامك',
        en: 'Entering the left half-space at a crisp 45-degree angle opening the entire far post',
        shortAr: 'دخول نصف المساحة بزاوية 45°',
        shortEn: '45° left half-space entry',
      },
      {
        ar: 'فتح الورك وإغلاق الزاوية بالتمويه لخداع الحارس والمدافع معاً',
        en: 'Opening the hips smoothly in stride to freeze both the covering CB and keeper',
        shortAr: 'فتح الورك بانسجام تام',
        shortEn: 'Open-hip stride setup',
      },
      {
        ar: 'تسديدة R2 ملتفة بباطن القدم اليمنى تستقر في الزاوية الأرضية البعيدة',
        en: 'Signature open-hip R2 finesse curler whipped cleanly into the far bottom corner',
        shortAr: 'ركنة R2 بالزاوية البعيدة',
        shortEn: 'R2 far-corner finesse curl',
      },
    ],
    moveSequence: ['underlap_inside_channel', 'inverted_winger_pin', 'blind_side_ghost_run', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في 6v6 و7v7: ادخل دائماً لنصف المساحة اليسرى ووجّه قدمك اليسرى نحو القائم البعيد ثم لف الكرة بباطن القدم.',
      en: 'In 6-a-side & 7-a-side: attack the left half-space at 45°, plant wide, and wrap an R2 curler into the far bottom corner.',
    },
    debateQuestion5050: {
      ar: 'أي ركنة R2 هي الأجمل والأكثر حسماً: زاوية هنري الأرضية أم مقوسة روبن العليا؟',
      en: 'More iconic R2 signature finish: Thierry Henry’s far bottom corner or Robben’s top corner?',
    },
  },
  {
    id: 'dimitar-berbatov',
    slug: 'dimitar-berbatov',
    nameAr: 'ديميتار برباتوف',
    nameEn: 'Dimitar Berbatov',
    positionCode: 'ST',
    positionGroup: 'ST',
    jerseyNumber: 9,
    sportsDbQuery: 'Dimitar Berbatov',
    wikiTitle: 'Dimitar_Berbatov',
    signatureVisual: 'press_escape',
    amateurMistake: {
      ar: 'تصلّب القدم لحظة استلام كرة عالية فترتد الكرة مترين ويخطفها المدافع',
      en: 'Stiffening your ankle on a driven or lofted pass so it bounces two yards straight to the defender',
      shortCalloutAr: 'لمسة أولى قاسية تضيع الكرة ❌',
      shortCalloutEn: 'HEAVY FIRST TOUCH ❌',
    },
    microSkills: [
      {
        ar: 'امتصاص سرعة الكرة العالية بسحب القدم للخلف لحظة التلامس لتتوقف ميتة',
        en: 'Killing high ball velocity by cushioning and withdrawing the foot at impact',
        shortAr: 'قتل سرعة الكرة بلمسة مخملية',
        shortEn: 'Cushioned velocity-killing touch',
      },
      {
        ar: 'تجميد المدافع بهدوء الإيقاع لجعله يخطئ بتوقيت الاندفاع',
        en: 'Freezing the rushing defender with ice-cold tempo so he lunges past thin air',
        shortAr: 'تجميد المدافع بهدوء الإيقاع',
        shortEn: 'Tempo-freeze defender bait',
      },
      {
        ar: 'تمريرة مخادعة بلمسة واحدة دون النظر نحو القادم من الخلف',
        en: 'Calm disguised no-look layoff straight into the path of an arriving runner',
        shortAr: 'تمريرة مخادعة هادئة للقادم',
        shortEn: 'Calm disguised layoff pass',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'false9_drop_space_attack', 'wall_pass_give_and_go', 'third_man_combination'],
    smallSidedTip: {
      ar: 'في الحجوزات عند التمريرة القوية: أرخِ كاحلك تماماً واسحب قدمك للخلف جزءاً من الثانية لتقف الكرة تحت رجلك فوراً.',
      en: 'In small-sided games: relax your ankle and pull your foot back on contact — dead touch buys you a full extra second.',
    },
    debateQuestion5050: {
      ar: 'صاحب أعظم لمسة أولى في تاريخ كرة القدم الحديثة: برباتوف أم زين الدين زيدان؟',
      en: 'Greatest first touch in modern football: Dimitar Berbatov or Zinedine Zidane?',
    },
  },

  // =========================================================================
  // [RW / LW — 10 Players]
  // =========================================================================
  {
    id: 'lamine-yamal',
    slug: 'lamine-yamal',
    nameAr: 'لامين يامال',
    nameEn: 'Lamine Yamal',
    positionCode: 'RW',
    positionGroup: 'Winger',
    jerseyNumber: 19,
    sportsDbQuery: 'Lamine Yamal',
    wikiTitle: 'Lamine_Yamal',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'الدخول للعمق مبكراً داخل الزحمة قبل تثبيت الظهير على الخط الجانبي',
      en: 'Cutting inside too early straight into traffic before pinning the fullback wide',
      shortCalloutAr: 'دخول مبكر وسط الزحمة ❌',
      shortCalloutEn: 'CUTTING INTO TRAFFIC ❌',
    },
    microSkills: [
      {
        ar: 'تثبيت الظهير على الخط الجانبي بأقصى عرض ثم القطع المفاجئ على اليسرى',
        en: 'Pinning the fullback wide on the touchline before snapping inside onto the left foot',
        shortAr: 'تثبيت الظهير ثم القطع لليسار',
        shortEn: 'Pin wide then cut onto left',
      },
      {
        ar: 'عرضية مقوسة بباطن اليسرى خلف قلبي الدفاع نحو القائم البعيد',
        en: 'Whipped left-footed inswinger curling behind the back line toward the far post',
        shortAr: 'تمريرة مقوسة للقائم البعيد',
        shortEn: 'Whipped back-post delivery',
      },
      {
        ar: 'تسديدة R2 ملتفة عالية تستقر في المقص البعيد فوق يد الحارس',
        en: 'Signature R2 curler lifted effortlessly into the far top corner',
        shortAr: 'ركنة R2 للمقص البعيد',
        shortEn: 'R2 top-corner finesse curler',
      },
    ],
    moveSequence: ['flank_2v1_overload', 'inverted_winger_pin', 'back_post_isolation', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في 6v6 و7v7: الصق بالخط الجانبي أولاً لتفتح نصف المساحة، ثم ادخل بلمسة حادة لليسار بين التمريرة المقوسة والـ R2.',
      en: 'In 6-a-side & 7-a-side: hug the touchline first to stretch your marker, then cut inside with both pass and R2 open.',
    },
    debateQuestion5050: {
      ar: 'أيهما أصعب على المدافع مراقبته اليوم: ذكاء وتقويس لامين يامال أم انفجار فينيسيوس؟',
      en: 'Harder winger to defend 1v1 right now: Lamine Yamal’s disguise or Vinicius Jr’s burst?',
    },
  },
  {
    id: 'vinicius-jr',
    slug: 'vinicius-jr',
    nameAr: 'فينيسيوس جونيور',
    nameEn: 'Vinicius Jr',
    positionCode: 'LW',
    positionGroup: 'Winger',
    jerseyNumber: 7,
    sportsDbQuery: 'Vinicius Junior',
    wikiTitle: 'Vin%C3%ADcius_J%C3%BAnior',
    signatureVisual: 'overlap_cross',
    amateurMistake: {
      ar: 'محاولة المراوغة وسط 3 مدافعين أو رفع عرضية عشوائية بدلاً من تمريرة الكاتباك الأرضية',
      en: 'Dribbling into 3 defenders or floating aimless crosses instead of pulling a sharp ground cutback',
      shortCalloutAr: 'مراوغة عشوائية وسط الزحمة ❌',
      shortCalloutEn: 'DRIBBLING INTO 3 DEFENDERS ❌',
    },
    microSkills: [
      {
        ar: 'طلب العزل التكتيكي 1 ضد 1 على الخط الجانبي بعيداً عن وسط الملعب',
        en: 'Demanding 1v1 touchline isolation wide to stretch the back four horizontally',
        shortAr: 'عزل تكتيكي 1 ضد 1 بالخط',
        shortEn: '1v1 touchline isolation',
      },
      {
        ar: 'تمويه للدخول للعمق ثم انفجار سرعة خاطف للخارج على خط المرمى',
        en: 'Sharp fake inside to freeze the fullback’s hips then explosive burst down the outside',
        shortAr: 'تمويه للداخل وانفجار للخارج',
        shortEn: 'Fake inside, burst outside',
      },
      {
        ar: 'تمريرة كاتباك أرضية للخلف نحو نقطة الجزاء للقادمين بدون رقابة',
        en: 'Whipped low ground cutback pulled to the penalty spot for late unmarked runners',
        shortAr: 'كاتباك أرضي لنقطة الجزاء',
        shortEn: 'Ground cutback to penalty spot',
      },
    ],
    moveSequence: ['flank_2v1_overload', 'fullback_overlap', 'half_space_cutback', 'back_post_isolation'],
    smallSidedTip: {
      ar: 'في السباعي: خداع بسيط للداخل يثبت المدافع، ثم لمسة للخارج على الخط وتمريرة أرضية للخلف — أضمن هدف بالحجز.',
      en: 'In 7-a-side: drop your shoulder inside, knock past on the outside, and pull a low cutback across the box.',
    },
    debateQuestion5050: {
      ar: 'لصناعة هدف من الطرف: الكاتباك الأرضي مثل فينيسيوس أم العرضية العالية للقائم البعيد؟',
      en: 'Higher-percentage wing assist: Vinicius’s ground cutback or a lofted back-post cross?',
    },
  },
  {
    id: 'mohamed-salah',
    slug: 'mohamed-salah',
    nameAr: 'محمد صلاح',
    nameEn: 'Mohamed Salah',
    positionCode: 'RW',
    positionGroup: 'Winger',
    jerseyNumber: 11,
    sportsDbQuery: 'Mohamed Salah',
    wikiTitle: 'Mohamed_Salah',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'الالتصاق الدائم بالخط الجانبي بعيداً عن المرمى وأخذ 3 لمسات قبل التسديد',
      en: 'Staying glued to the touchline far from goal and taking three slow touches before shooting',
      shortCalloutAr: 'بطء التسديد بعيداً عن المرمى ❌',
      shortCalloutEn: 'TOO SLOW TO SHOOT ❌',
    },
    microSkills: [
      {
        ar: 'انطلاقة قطرية للداخل من الطرف الأيمن نحو قناة قلب الدفاع والظهير',
        en: 'Relentless diagonal inside run attacking the channel between fullback and centre-back',
        shortAr: 'انطلاقة قطرية لقناة العمق',
        shortEn: 'Diagonal inside channel run',
      },
      {
        ar: 'حماية الكرة بالجسم والذراع في المساحات الضيقة داخل الصندوق دون فقدان التوازن',
        en: 'Strong low-centre shielding in tight box pockets absorbing contact without losing balance',
        shortAr: 'حماية الكرة بالجسم بالضيق',
        shortEn: 'Tight-space body shielding',
      },
      {
        ar: 'تسديدة خاطفة مبكرة (Snapshot) قبل أن يجهّز الحارس قدميه للارتماء',
        en: 'Early low snapshot struck before the goalkeeper sets his feet or spots the release',
        shortAr: 'تسديدة خاطفة قبل تموضع الحارس',
        shortEn: 'Early snapshot before GK sets',
      },
    ],
    moveSequence: ['blind_side_ghost_run', 'inverted_winger_pin', 'underlap_inside_channel', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في 6v6 و7v7: أول ما تشوف فجوة نصف متر في الصندوق، سدد فوراً بدون سحب قدمك للخلف — السرعة تفاجئ الحارس.',
      en: 'In 6-a-side & 7-a-side: don’t wait for a huge backlift — fire an early snapshot the instant you get half a yard.',
    },
    debateQuestion5050: {
      ar: 'سر استمرارية محمد صلاح التهديفية: التحرك القطري بدون كرة أم سرعة التسديد المبكر؟',
      en: 'Secret to Salah’s consistency: his diagonal off-ball runs or his early snapshot release?',
    },
  },
  {
    id: 'jeremy-doku',
    slug: 'jeremy-doku',
    nameAr: 'جيريمي دوكو',
    nameEn: 'Jeremy Doku',
    positionCode: 'LW',
    positionGroup: 'Winger',
    jerseyNumber: 11,
    sportsDbQuery: 'Jeremy Doku',
    wikiTitle: 'J%C3%A9r%C3%A9my_Doku',
    signatureVisual: 'overlap_cross',
    amateurMistake: {
      ar: 'الركض بسرعة ثابتة يسهل على المدافع مجاراتها وإغلاق المسار بسهولة',
      en: 'Dribbling at one predictable speed so the fullback matches your stride effortlessly',
      shortCalloutAr: 'سرعة ثابتة سهلة التوقع ❌',
      shortCalloutEn: 'ONE-SPEED DRIBBLING ❌',
    },
    microSkills: [
      {
        ar: 'توقف مفاجئ تام (Dead-Stop) لتنويم المدافع وقتل زخمه الدفاعي',
        en: 'Dead-stop freeze right in front of the fullback to kill his defensive momentum',
        shortAr: 'توقف مفاجئ لتنويم المدافع',
        shortEn: 'Dead-stop momentum freeze',
      },
      {
        ar: 'انطلاقة خطوة أولى انفجارية من الثبات تترك المدافع خلفك بمترين',
        en: 'Explosive zero-to-hundred first step exploding past a flat-footed defender',
        shortAr: 'خطوة أولى انفجارية من الثبات',
        shortEn: 'Explosive standing first step',
      },
      {
        ar: 'تهديد مزدوج 1 ضد 1 يميناً ويساراً يمنع المدافع من إغلاق جهة واحدة',
        en: 'Two-way 1v1 threat attacking both inside and outside equally',
        shortAr: 'اختراق مزدوج يمين ويسار',
        shortEn: 'Two-way left/right 1v1 burst',
      },
    ],
    moveSequence: ['flank_2v1_overload', 'inverted_winger_pin', 'decoy_run_opening_lane', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في الخماسي 5v5: أبطئ خطوتك فجأة كأنك توقفت، لحظة ما يثبت المدافع قدميه اضرب الكرة وانطلق بأقصى سرعة.',
      en: 'In 5-a-side: slow to a dead stop until the defender plants both heels, then explode past in one step.',
    },
    debateQuestion5050: {
      ar: 'في المواجهات 1 ضد 1: تغيير الإيقاع والتوقف المفاجئ مثل دوكو أم المهارات الاستعراضية؟',
      en: 'Best 1v1 dribble weapon: Doku’s dead-stop change of pace or flashy skill moves?',
    },
  },
  {
    id: 'bukayo-saka',
    slug: 'bukayo-saka',
    nameAr: 'بوكايو ساكا',
    nameEn: 'Bukayo Saka',
    positionCode: 'RW',
    positionGroup: 'Winger',
    jerseyNumber: 7,
    sportsDbQuery: 'Bukayo Saka',
    wikiTitle: 'Bukayo_Saka',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'محاولة تجاوز مدافعين بمفردك على الخط دون استغلال مثلث الطرف مع الظهير وصانع اللعب',
      en: 'Trying to beat a double-team alone instead of combining through the wide triangle',
      shortCalloutAr: 'فردية ضد مدافعين ❌',
      shortCalloutEn: 'FORCING 1v2 WIDE ❌',
    },
    microSkills: [
      {
        ar: 'ركضة موقّتة خلف الظهير بمجرد سحب الظهير خطوة للداخل',
        en: 'Timed outside-to-in run behind the fullback the moment he steps toward the ball',
        shortAr: 'ركضة موقّتة خلف الظهير',
        shortEn: 'Timed run behind fullback',
      },
      {
        ar: 'إسقاط الكتف للخارج بتمويه حاد ثم القطع السريع للداخل على اليسرى',
        en: 'Sharp shoulder drop faking down the line before whipping inside onto the left foot',
        shortAr: 'إسقاط كتف للخارج وقطع للداخل',
        shortEn: 'Shoulder drop out, cut inside',
      },
      {
        ar: 'مثلث الطرف المتكامل مع الظهير المتداخل ولاعب نصف المساحة',
        en: 'Fluid wide triangle combination linking the #8 and overlapping fullback',
        shortAr: 'مثلث الطرف لكسر التكتل',
        shortEn: 'Wide triangle combination',
      },
    ],
    moveSequence: ['flank_2v1_overload', 'fullback_overlap', 'inverted_winger_pin', 'underlap_inside_channel'],
    smallSidedTip: {
      ar: 'عندما يضغطك اثنان في 7v7: العب جدارية سريعة مع زميلك الأقرب واطلبها في المساحة المفتوحة خلفهم.',
      en: 'When double-teamed in 7-a-side: bounce a quick wide triangle pass and spin straight into the open half-space.',
    },
    debateQuestion5050: {
      ar: 'أفضل جناح أيمن متكامل تكتيكياً بين اللعب الجماعي والحسم: بوكايو ساكا أم محمد صلاح؟',
      en: 'Better all-round right-wing tactical blueprint: Saka’s wide triangles or Salah’s box ruthlessness?',
    },
  },
  {
    id: 'neymar',
    slug: 'neymar',
    nameAr: 'نيمار جونيور',
    nameEn: 'Neymar',
    positionCode: 'LW',
    positionGroup: 'Winger',
    jerseyNumber: 10,
    sportsDbQuery: 'Neymar',
    wikiTitle: 'Neymar',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'الاحتفاظ بالكرة للمراوغة الاستعراضية دون استغلال المساحة التي أفرغها تجمع المدافعين',
      en: 'Over-dribbling for show instead of punishing the central lane emptied by attracting two markers',
      shortCalloutAr: 'استعراض يضيع المساحة ❌',
      shortCalloutEn: 'OVER-DRIBBLING ❌',
    },
    microSkills: [
      {
        ar: 'سحب مدافعين للطرف عمداً لإفراغ الممر المركزي تماماً لزملائك',
        en: 'Drawing two defenders wide deliberately to rip open the central passing corridor',
        shortAr: 'سحب مدافعين لإفراغ العمق',
        shortEn: 'Drawing 2 markers wide',
      },
      {
        ar: 'تمويه جسدي خاطف يغيّر اتجاه الكرة في لحظة دون لمس مبالغ فيه',
        en: 'Fluid body feint snapping direction in a split second to split the double team',
        shortAr: 'تغيير اتجاه بتمويه جسدي',
        shortEn: 'Body-feint direction shift',
      },
      {
        ar: 'تمريرة بينية كاسرة لخط الدفاع بالكامل نحو المهاجم المندفع',
        en: 'Disguised line-breaking through ball sliding behind the whole back four',
        shortAr: 'بينية قاتلة تكسر الخطوط',
        shortEn: 'Line-breaking through ball',
      },
    ],
    moveSequence: ['flank_2v1_overload', 'decoy_run_opening_lane', 'third_man_combination', 'blind_side_ghost_run'],
    smallSidedTip: {
      ar: 'في الخماسي 5v5: استدرج مدافعين نحوك بالتحكم الهادئ، وبمجرد اقترابهما مرر البينية فوراً لزميلك الحر.',
      en: 'In 5-a-side: invite two pressers onto your touch, then slip the instant through ball into the empty middle.',
    },
    debateQuestion5050: {
      ar: 'نسخة نيمار الأخطر تكتيكياً: جناح برشلونة المتفجر أم صانع لعب باريس الحر؟',
      en: 'More dangerous tactical version of Neymar: explosive Barcelona winger or free #10 playmaker?',
    },
  },
  {
    id: 'arjen-robben',
    slug: 'arjen-robben',
    nameAr: 'آريين روبن',
    nameEn: 'Arjen Robben',
    positionCode: 'RW',
    positionGroup: 'Winger',
    jerseyNumber: 10,
    sportsDbQuery: 'Arjen Robben',
    wikiTitle: 'Arjen_Robben',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'القطع للداخل ببطء فيتوقع المدافع التوقيت تماماً ويغلق زاوية التسديد',
      en: 'Cutting inside slowly at one rhythm so the defender blocks the shot lane every single time',
      shortCalloutAr: 'قطع بطيء مكشوف للمدافع ❌',
      shortCalloutEn: 'PREDICTABLE CUT-IN ❌',
    },
    microSkills: [
      {
        ar: 'انطلاق خاطف على الجناح الأيمن يضطر الظهير للتراجع بسرعة قصوى',
        en: 'High-speed vertical threat down the right forcing the fullback onto his heels',
        shortAr: 'إجبار الظهير على التراجع',
        shortEn: 'High-speed cut-in setup',
      },
      {
        ar: 'إخفاء توقيت التسديد بخطوات متلاحقة تجعل المدافع يتأخر نصف ثانية',
        en: 'Disguising the exact shot trigger with rapid micro-steps so the blocker mistimes his lunge',
        shortAr: 'إخفاء لحظة التسديد بدقة',
        shortEn: 'Disguised shot-release timing',
      },
      {
        ar: 'تسديدة يسارية ملتفة مقوسة للزاوية البعيدة يستحيل إيقافها رغم معرفتها',
        en: 'Unstoppable left-foot curler bent around the defender into the far top corner',
        shortAr: 'مقوسة يسارية لا تُصد',
        shortEn: 'Signature left-foot curler',
      },
    ],
    moveSequence: ['inverted_winger_pin', 'flank_2v1_overload', 'underlap_inside_channel', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'السر في حركة روبن بالحجز ليس الإخفاء بل "توقيت اللمسة": المس الكرة عرضياً لمتر واحد وسدد فوراً قبل ما يعيد المدافع توازنه.',
      en: 'The secret to the Robben cut-in in 7-a-side is trigger timing: shift it one yard across and whip it before the defender resets.',
    },
    debateQuestion5050: {
      ar: 'أكثر حركة "معروفة ومستحيل إيقافها" في الكرة: قطع روبن للداخل أم ركنة هنري؟',
      en: 'Most unstoppable "everyone knows what’s coming" move: Robben’s cut-in or Henry’s R2?',
    },
  },
  {
    id: 'kenan-yildiz',
    slug: 'kenan-yildiz',
    nameAr: 'كينان يلدز',
    nameEn: 'Kenan Yildiz',
    positionCode: 'LW',
    positionGroup: 'Winger',
    jerseyNumber: 10,
    sportsDbQuery: 'Kenan Yildiz',
    wikiTitle: 'Kenan_Y%C4%B1ld%C4%B1z',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'استلام الكرة وظهرك للعمق على الخط فتفقد رؤية المرمى والمساحة النصفية',
      en: 'Receiving flat-footed with your back to the half-space so you can only pass backwards',
      shortCalloutAr: 'استلام مغلق الظهر للعمق ❌',
      shortCalloutEn: 'CLOSED BODY ON TOUCHLINE ❌',
    },
    microSkills: [
      {
        ar: 'الاستلام في نصف المساحة اليسرى بنصف التفاتة (Half-Turn) مباشرة للأمام',
        en: 'Receiving in the left half-space on the half-turn immediately facing goal',
        shortAr: 'استلام بنصف التفاتة بنصف المساحة',
        shortEn: 'Left half-space half-turn',
      },
      {
        ar: 'تحكم لصيق بالكرة في أضيق المساحات لتجاوز أول ضاغط بلمسة ناعمة',
        en: 'Velvet close-control dribble gliding past the first presser in tight pockets',
        shortAr: 'تحكم لصيق بالمساحات الضيقة',
        shortEn: 'Tight close-control glide',
      },
      {
        ar: 'تسديدة مفاجئة من حدود منطقة الجزاء دون تحضير طويل',
        en: 'Sudden whipped strike from the edge of the box with minimal backlift',
        shortAr: 'تسديدة مفاجئة من حدود الصندوق',
        shortEn: 'Sudden edge-of-box strike',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'inverted_winger_pin', 'underlap_inside_channel', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في 6v6: استلم الكرة بالقدم البعيدة في نصف المساحة لتدور للأمام بلمسة واحدة وتصبح في مواجهة المرمى فوراً.',
      en: 'In 6-a-side: receive across your body onto your back foot in the left half-space and shoot on touch two.',
    },
    debateQuestion5050: {
      ar: 'هل كينان يلدز أفضل كجناح أيسر يدخل للعمق أم كصانع لعب رقم 10 حر؟',
      en: 'Best role for Kenan Yildiz: inverted left winger or free-roaming #10?',
    },
  },
  {
    id: 'luis-diaz',
    slug: 'luis-diaz',
    nameAr: 'لويس دياز',
    nameEn: 'Luis Diaz',
    positionCode: 'LW',
    positionGroup: 'Winger',
    jerseyNumber: 7,
    sportsDbQuery: 'Luis Diaz',
    wikiTitle: 'Luis_D%C3%ADaz_(footballer,_born_1997)',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'التوقف عن اللعب بعد فقدان الكرة ومراقبة الهجمة من الطرف بدلاً من دخول الصندوق',
      en: 'Switching off after losing possession and ball-watching wide instead of crashing the back post',
      shortCalloutAr: 'توقف بعد الفقدان ومراقبة سلبية ❌',
      shortCalloutEn: 'SWITCHING OFF OFF-BALL ❌',
    },
    microSkills: [
      {
        ar: 'ضغط عكسي شرس فوري في أول 5 ثوانٍ بعد فقدان الكرة لاستعادتها عالياً',
        en: 'Relentless immediate 5-second counter-press hunting the ball carrier straight after turnover',
        shortAr: 'ضغط عكسي شرس بعد الفقدان',
        shortEn: 'Aggressive 5-sec counter-press',
      },
      {
        ar: 'اقتحام القائم البعيد من النقطة العمياء كلما وصلت الكرة للجناح المقابل',
        en: 'Blind-side far-post box crash attacking the space behind the opposite fullback',
        shortAr: 'اقتحام القائم البعيد بالعمياء',
        shortEn: 'Blind-side back-post crash',
      },
      {
        ar: 'حمل الكرة بجرأة لربط التحول السريع من الدفاع إلى منطقة الجزاء',
        en: 'Direct vertical ball-carry turning turnovers into instant final-third danger',
        shortAr: 'حمل كرة مباشر بالتحول',
        shortEn: 'Direct transition carry',
      },
    ],
    moveSequence: ['counter_press_5sec', 'fast_vertical_counter_3v2', 'blind_side_ghost_run', 'back_post_isolation'],
    smallSidedTip: {
      ar: 'قاعدة الحجز الذهبية: كلما كانت الكرة على اليمين، ادخل أنت كجناح أيسر عند القائم البعيد — المدافع سينساك دائماً.',
      en: 'Sunday League gold rule: whenever the ball is on the right wing, crash the back post — your marker always ball-watches.',
    },
    debateQuestion5050: {
      ar: 'أهم صفة للجناح الحديث: الضغط العكسي والقتالية مثل لويس دياز أم المهارة الصافية؟',
      en: 'More valuable in a modern winger: Luis Diaz’s counter-press intensity or pure 1v1 flair?',
    },
  },
  {
    id: 'raphinha',
    slug: 'raphinha',
    nameAr: 'رافينيا',
    nameEn: 'Raphinha',
    positionCode: 'LW',
    positionGroup: 'Winger',
    jerseyNumber: 11,
    sportsDbQuery: 'Raphinha',
    wikiTitle: 'Raphinha',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'طلب الكرة دائماً عند القدم وإبطاء المرتدة بكثرة المراوغات في الثلث الأخير',
      en: 'Always asking for the ball to feet and slowing down transitions with unnecessary touches',
      shortCalloutAr: 'إبطاء الهجمة بطلب الكرة للقدم ❌',
      shortCalloutEn: 'BALL-TO-FEET SLOWDOWN ❌',
    },
    microSkills: [
      {
        ar: 'انطلاقات متواصلة بلا كلل خلف خط الدفاع لإجباره على التراجع المستمر',
        en: 'Relentless off-the-ball sprints in behind stretching the opposition high line',
        shortAr: 'انطلاقات متواصلة خلف الدفاع',
        shortEn: 'Relentless runs in behind',
      },
      {
        ar: 'تنفيذ مباشر قليل اللمسات في الثلث الأخير بين تمريرة حاسمة أو تسديدة فورية',
        en: 'Direct low-touch final-third execution — one touch to set, second touch to punish',
        shortAr: 'حسم مباشر بأقل لمسات',
        shortEn: 'Direct low-touch execution',
      },
      {
        ar: 'ضغط قيادي عالٍ يغلق زوايا التمرير على قلبي الدفاع والحارس',
        en: 'Curved high-press trigger shutting down the centre-back’s passing lane',
        shortAr: 'ضغط عالٍ يغلق التمرير',
        shortEn: 'Curved high-press trigger',
      },
    ],
    moveSequence: ['high_line_offside_trap', 'fast_vertical_counter_3v2', 'pressing_cue_bad_backpass', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في 7v7: اركض بدون كرة خلف المدافعين حتى لو لم تصلك الكرة — ركضتك تفتح وسط الملعب لزملائك وتنهك الدفاع.',
      en: 'In 7-a-side: make relentless runs in behind every attack — one touch to control, one touch to finish.',
    },
    debateQuestion5050: {
      ar: 'أيهما يحسم المباريات الكبرى أكثر: فاعلية رافينيا بلمستين أم المراوغة المستمرة؟',
      en: 'Wins more big games: Raphinha’s ruthless 2-touch verticality or high-volume dribbling?',
    },
  },

  // =========================================================================
  // [CAM / #10 — 8 Players]
  // =========================================================================
  {
    id: 'lionel-messi',
    slug: 'lionel-messi',
    nameAr: 'ليونيل ميسي',
    nameEn: 'Lionel Messi',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 10,
    sportsDbQuery: 'Lionel Messi',
    wikiTitle: 'Lionel_Messi',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'الركض العشوائي خلف الكرة في كل مكان والوصول لمنطقة الاستلام بلا رؤية مسبقة',
      en: 'Chasing the ball aimlessly everywhere and arriving in the pocket without scanning spaces first',
      shortCalloutAr: 'ركض عشوائي بلا مسح مسبق ❌',
      shortCalloutEn: 'CHASING WITHOUT SCANNING ❌',
    },
    microSkills: [
      {
        ar: 'المشي بذكاء مع مسح بصري مستمر لرسم خريطة الفراغات قبل وصول الكرة',
        en: 'Walking scan quietly mapping every defender’s blind spot before receiving',
        shortAr: 'مشي ذكي ومسح للفراغات',
        shortEn: 'Walking scan to map spaces',
      },
      {
        ar: 'تمويه جسدي بدون لمس الكرة يُخرج المدافع من التغطية بوزن جسده فقط',
        en: 'No-touch body feint dropping a defender’s weight the wrong way before touch one',
        shortAr: 'تمويه جسدي بلا لمس للكرة',
        shortEn: 'No-touch body feint',
      },
      {
        ar: 'تمريرة قطرية مخادعة نحو القائم البعيد أو ركنة R2 بباطن اليسرى',
        en: 'Disguised diagonal through ball to the far runner or effortless left-foot R2 finish',
        shortAr: 'تمريرة قطرية مخادعة وR2',
        shortEn: 'Disguised diagonal & R2 curl',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'box_midfield_superiority', 'third_man_combination', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في 5v5 و6v6: لا تركض وراء الكرة! قف هادئاً في المساحة الميتة بين المدافعين، امسح الملعب مرتين، ثم فاجئهم بلمسة واحدة.',
      en: 'In 5-a-side & 6-a-side: stop chasing the ball — drift quietly into the dead pocket, scan twice, then punish.',
    },
    debateQuestion5050: {
      ar: 'السر الحقيقي لعبقرية ميسي التكتيكية: المسح البصري أثناء المشي أم التمويه الجسدي بلا لمس؟',
      en: 'True secret behind Messi’s genius: his walking spatial scan or his no-touch body feint?',
    },
  },
  {
    id: 'kevin-de-bruyne',
    slug: 'kevin-de-bruyne',
    nameAr: 'كيفين دي بروين',
    nameEn: 'Kevin De Bruyne',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 17,
    sportsDbQuery: 'Kevin De Bruyne',
    wikiTitle: 'Kevin_De_Bruyne',
    signatureVisual: 'overlap_cross',
    amateurMistake: {
      ar: 'انتظار المهاجم حتى يصل ثم التمرير لجسمه بدلاً من التمرير للمساحة المستقبلية',
      en: 'Waiting until the striker stops and passing to feet instead of whipping early into running space',
      shortCalloutAr: 'تمرير متأخر لقدم المهاجم ❌',
      shortCalloutEn: 'PASSING TOO LATE TO FEET ❌',
    },
    microSkills: [
      {
        ar: 'عرضية مبكرة مقوسة من نصف المساحة اليمنى في الممر الميت بين الحارس والمدافعين',
        en: 'Early whipped cross from the right half-space straight into the corridor between GK and CBs',
        shortAr: 'عرضية مبكرة بممر الحارس والدفاع',
        shortEn: 'Early whipped corridor cross',
      },
      {
        ar: 'احتلال نصف المساحة اليمنى بزاوية جسم مفتوحة ترى المرمى والمهاجمين معاً',
        en: 'Owning the right half-space with an open angle seeing both runners and goal',
        shortAr: 'السيطرة على نصف المساحة اليمنى',
        shortEn: 'Right half-space mastery',
      },
      {
        ar: 'التمرير للمساحة التي سيصلها الزميل بعد ثانية وليس لمكانه الحالي',
        en: 'Passing weighted ahead into future running space so the striker never breaks stride',
        shortAr: 'تمرير للمساحة المستقبلية',
        shortEn: 'Passing into future space',
      },
    ],
    moveSequence: ['underlap_inside_channel', 'back_post_isolation', 'switch_of_play_diagonal', 'third_man_combination'],
    smallSidedTip: {
      ar: 'في السباعي: لا تنتظر زميلك يطلبها في قدمه — ارمِ التمريرة المقوسة أمامه في المساحة الفارغة بين الحارس والمدافع.',
      en: 'In 7-a-side: whip the early pass into the corridor between keeper and defender before they even turn around.',
    },
    debateQuestion5050: {
      ar: 'من أخطر صانع أهداف من نصف المساحة في العقد الأخير: كيفين دي بروين أم ليونيل ميسي؟',
      en: 'Deadlier half-space creator of the last decade: De Bruyne’s whipped corridor crosses or Messi’s passes?',
    },
  },
  {
    id: 'jude-bellingham',
    slug: 'jude-bellingham',
    nameAr: 'جود بيلينغهام',
    nameEn: 'Jude Bellingham',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 5,
    sportsDbQuery: 'Jude Bellingham',
    wikiTitle: 'Jude_Bellingham',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'الدخول المبكر للصندوق مع المهاجم فتُراقَب بسهولة وتضيع ميزة القادم من الخلف',
      en: 'Entering the box too early next to your striker so defenders mark both of you easily',
      shortCalloutAr: 'دخول مبكر يقتل المفاجأة ❌',
      shortCalloutEn: 'ARRIVING TOO EARLY ❌',
    },
    microSkills: [
      {
        ar: 'الوصول المتأخر للصندوق بمجرد انسحاب المدافعين للخلف مع المهاجم',
        en: 'Timed late box arrival ghosting into the penalty spot after defenders drop deep',
        shortAr: 'وصول متأخر قاتل للصندوق',
        shortEn: 'Late box arrival timing',
      },
      {
        ar: 'حماية بدنية صلبة للكرة في العمق وسط الضغط مع دوران سريع للأمام',
        en: 'Physical central ball shielding holding off midfielders before driving forward',
        shortAr: 'حماية بدنية قوية بالعمق',
        shortEn: 'Physical central shielding',
      },
      {
        ar: 'الإنهاء الحاسم بلمسة أولى على الكرات المرتدة والكاتباك',
        en: 'Composed first-time finish punishing cutbacks and second balls inside the D',
        shortAr: 'حسم الكاتباك بلمسة أولى',
        shortEn: 'First-time cutback finish',
      },
    ],
    moveSequence: ['false9_drop_space_attack', 'decoy_run_opening_lane', 'half_space_cutback', 'back_post_isolation'],
    smallSidedTip: {
      ar: 'في 7v7: توقف عند حدود المنطقة ثانيتين ليتراجع المدافعون مع المهاجم، ثم اقتحم نقطة الجزاء متأخراً بدون أي رقيب.',
      en: 'In 7-a-side: pause on the edge of the box until defenders drop with the striker, then arrive late completely unmarked.',
    },
    debateQuestion5050: {
      ar: 'أفضل مركز يبرز قوة جود بيلينغهام الحقيقية: لاعب 10 قادم للصندوق أم وسط 8 شامل؟',
      en: 'Best role for Jude Bellingham: shadow-striker #10 crashing the box or box-to-box #8?',
    },
  },
  {
    id: 'cole-palmer',
    slug: 'cole-palmer',
    nameAr: 'كول بالمر',
    nameEn: 'Cole Palmer',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 20,
    sportsDbQuery: 'Cole Palmer',
    wikiTitle: 'Cole_Palmer',
    signatureVisual: 'r2_curl',
    amateurMistake: {
      ar: 'التوتر والتسرع في الثلث الأخير بركل الكرة بأقصى قوة دون رؤية الزاوية المفتوحة',
      en: 'Panicking in the final third and blasting shots wildly instead of taking half a beat to place it',
      shortCalloutAr: 'توتر وتسرع بالثلث الأخير ❌',
      shortCalloutEn: 'PANIC IN FINAL THIRD ❌',
    },
    microSkills: [
      {
        ar: 'برود أعصاب كامل في الثلث الأخير يكسبك نصف ثانية إضافية لقراءة الحارس',
        en: 'Ice-cold final-third composure buying an extra half-second while defenders panic',
        shortAr: 'برود أعصاب كامل بالثلث الأخير',
        shortEn: 'Ice-cold final-third composure',
      },
      {
        ar: 'فتح الجسم للتمويه بالتمرير لليسار ثم سحب تمريرة مخادعة للعمق',
        en: 'Open-body pass disguise hiding the central reverse ball until the final millisecond',
        shortAr: 'إخفاء زاوية التمرير بفتح الجسم',
        shortEn: 'Open-body pass disguise',
      },
      {
        ar: 'وضع الكرة بدقة متناهية في الزاوية السفلى بهدوء دون استعجال',
        en: 'Clinical low-corner placement tucked calmly past the keeper with zero rush',
        shortAr: 'وضع الكرة بالزاوية بهدوء',
        shortEn: 'Calm clinical corner placement',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'box_midfield_superiority', 'third_man_combination', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في الحجز: الجميع يتسرع أمام المرمى — خذ لمسة تهدئة واحدة فقط واركن الكرة بالزاوية الأرضية بكل هدوء.',
      en: 'In Sunday League: everyone panics in the box — pause half a beat, read the keeper’s dive, and roll it cleanly into the corner.',
    },
    debateQuestion5050: {
      ar: 'أيهما أهم لصانع اللعب داخل الصندوق: الهدوء الجليدي مثل بالمر أم السرعة الانفجارية؟',
      en: 'More decisive for a #10 in the box: Cole Palmer’s ice-cold composure or explosive pace?',
    },
  },
  {
    id: 'bruno-fernandes',
    slug: 'bruno-fernandes',
    nameAr: 'برونو فيرنانديز',
    nameEn: 'Bruno Fernandes',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 8,
    sportsDbQuery: 'Bruno Fernandes',
    wikiTitle: 'Bruno_Fernandes',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'التمرير العرضي الآمن المتكرر أثناء توازن الدفاع وإضاعة نافذة التحول السريع',
      en: 'Recycling safe sideways passes while the defence resets and missing the 1-second vertical window',
      shortCalloutAr: 'تمرير عرضي بطيء يقتل المرتدة ❌',
      shortCalloutEn: 'MISSING THE VERTICAL WINDOW ❌',
    },
    microSkills: [
      {
        ar: 'تمريرة جريئة من لمسة واحدة تكسر خطين قبل أن يعيد الخصم تنظيمه',
        en: 'High-risk one-touch line-breaking pass punishing disorganized back lines instantly',
        shortAr: 'تمريرة جريئة من لمسة واحدة',
        shortEn: 'One-touch line-breaking pass',
      },
      {
        ar: 'قيادة إشارة الضغط العالي وتوجيه الزملاء لإغلاق زوايا بناء الخصم',
        en: 'Leading the high-press trigger and herding the opponent into a touchline trap',
        shortAr: 'قيادة إشارة الضغط العالي',
        shortEn: 'Leading high-press triggers',
      },
      {
        ar: 'تمريرة ساقطة سريعة خلف خط الدفاع فور ملاحظة انطلاق الجناح',
        en: 'Instant clipped ball over the high line the moment a runner darts behind',
        shortAr: 'كرة ساقطة خلف خط الدفاع',
        shortEn: 'Instant clipped ball behind',
      },
    ],
    moveSequence: ['pressing_cue_bad_backpass', 'fast_vertical_counter_3v2', 'switch_of_play_diagonal', 'third_man_combination'],
    smallSidedTip: {
      ar: 'في 7v7: لحظة افتكاك الكرة، انظر للأمام أولاً قبل الاستلام — تمريرة واحدة مباشرة تسجل قبل رجوع الخصم.',
      en: 'In 7-a-side: the instant you win possession, look vertical first — one first-time pass beats four recovering defenders.',
    },
    debateQuestion5050: {
      ar: 'تفضّل صانع لعب يغامر بتمريرة حاسمة مثل برونو أم يحافظ على الاستحواذ بلا مخاطرة؟',
      en: 'Prefer a high-risk vertical #10 like Bruno Fernandes or a zero-risk ball retainer?',
    },
  },
  {
    id: 'martin-odegaard',
    slug: 'martin-odegaard',
    nameAr: 'مارتن أوديغارد',
    nameEn: 'Martin Odegaard',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 8,
    sportsDbQuery: 'Martin Odegaard',
    wikiTitle: 'Martin_%C3%98degaard',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'الوقوف خلف خط وسط الخصم في ظل التغطية وعدم فتح ممر تمرير على حدود الصندوق',
      en: 'Hiding behind the opponent’s midfield cover shadow instead of combining on the edge of the box',
      shortCalloutAr: 'اختباء بظل التغطية بين الخطوط ❌',
      shortCalloutEn: 'STUCK IN COVER SHADOW ❌',
    },
    microSkills: [
      {
        ar: 'الاستلام بين الخطوط بنصف التفاتة مفتوحة لليسار لربط الجناح والمهاجم',
        en: 'Receiving between the lines on the half-turn immediately scanning the right pocket',
        shortAr: 'استلام بين الخطوط بنصف التفاتة',
        shortEn: 'Between-the-lines half-turn',
      },
      {
        ar: 'جدارية خاطفة (Give-and-Go) على حدود الصندوق تفتح ممر التسديد أو البينية',
        en: 'Sharp edge-of-box give-and-go shifting defenders half a yard to unlock the slip pass',
        shortAr: 'جدارية حدود الصندوق لفتح الممر',
        shortEn: 'Edge-of-box give-and-go',
      },
      {
        ar: 'إشارات توجيه الضغط الجماعي وقطع زوايا التمرير العمودية',
        en: 'Orchestrating compact press traps to shut down central progression',
        shortAr: 'توجيه الضغط وإغلاق العمق',
        shortEn: 'Press coordination & lane cut',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'wall_pass_give_and_go', 'box_midfield_superiority', 'third_man_combination'],
    smallSidedTip: {
      ar: 'في 6v6 و7v7 أمام تكتل: العب "خذ وهات" سريعة على قوس الصندوق — نصف خطوة حركة من المدافع تكفي لفتح زاوية التمرير.',
      en: 'Against a 6-a-side low block: run a rapid give-and-go on the edge of the D to pry open the slip pass.',
    },
    debateQuestion5050: {
      ar: 'أفضل قائد ومهندس هجمات بين الخطوط حالياً: مارتن أوديغارد أم برونو فيرنانديز؟',
      en: 'Better between-the-lines orchestrator today: Martin Odegaard or Bruno Fernandes?',
    },
  },
  {
    id: 'jamal-musiala',
    slug: 'jamal-musiala',
    nameAr: 'جمال موسيالا',
    nameEn: 'Jamal Musiala',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 42,
    sportsDbQuery: 'Jamal Musiala',
    wikiTitle: 'Jamal_Musiala',
    signatureVisual: 'press_escape',
    amateurMistake: {
      ar: 'التوقف والعودة للخلف بمجرد محاصرة مدافعين داخل منطقة الجزاء',
      en: 'Freezing up and recycling backwards the instant two defenders close you down inside the box',
      shortCalloutAr: 'استسلام للمحاصرة بالضيق ❌',
      shortCalloutEn: 'TRAPPED IN TIGHT POCKETS ❌',
    },
    microSkills: [
      {
        ar: 'مراوغة انسيابية (Slalom) بلمسات قصيرة متلاحقة بين 3 مدافعين في متر واحد',
        en: 'Tight-space close-control slalom gliding between three defenders inside a phone box',
        shortAr: 'تسلل انسيابي بين 3 مدافعين',
        shortEn: 'Tight-space slalom vs 3',
      },
      {
        ar: 'تغيير اتجاه خاطف داخل منطقة الجزاء بلمسة خارج وباطن القدم',
        en: 'Rapid inside-box direction shift rolling the ball past lunging tackles',
        shortAr: 'تغيير اتجاه خاطف بالصندوق',
        shortEn: 'Rapid inside-box shift',
      },
      {
        ar: 'فتح زاوية التسديد لنفسك خلال نصف ثانية دون حاجة لمساحة واسعة',
        en: 'Creating half a yard of shooting separation in crowded box traffic',
        shortAr: 'خلق زاوية تسديد بالزحمة',
        shortEn: 'Self-created tight shot lane',
      },
    ],
    moveSequence: ['box_midfield_superiority', 'decoy_run_opening_lane', 'wall_pass_give_and_go', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في الخماسي 5v5: استعمل باطن وخارج نفس القدم بلمسات قصيرة جداً — المدافع يتوقع اندفاعك فيتجاوزه توازنه.',
      en: 'In 5-a-side: keep touches whisper-short using inside-outside of the same foot to slip straight through tight traps.',
    },
    debateQuestion5050: {
      ar: 'أبرع لاعب شاب في المراوغة داخل أضيق المساحات: جمال موسيالا أم لامين يامال؟',
      en: 'Best young tight-space dribbler in world football: Jamal Musiala or Lamine Yamal?',
    },
  },
  {
    id: 'zinedine-zidane',
    slug: 'zinedine-zidane',
    nameAr: 'زين الدين زيدان',
    nameEn: 'Zinedine Zidane',
    positionCode: 'CAM',
    positionGroup: 'CAM',
    jerseyNumber: 5,
    sportsDbQuery: 'Zinedine Zidane',
    wikiTitle: 'Zinedine_Zidane',
    signatureVisual: 'press_escape',
    amateurMistake: {
      ar: 'التخلص العشوائي من الكرة تحت الضغط العالي وفقدان سيطرة الفريق على الإيقاع',
      en: 'Panicking under a high press and smashing the ball away instead of shielding and escaping cleanly',
      shortCalloutAr: 'تشتيت متوتر تحت الضغط ❌',
      shortCalloutEn: 'PANIC UNDER HIGH PRESS ❌',
    },
    microSkills: [
      {
        ar: 'دوران اللمسة الأولى (الروليت) للهروب من الضغط العالي وحماية الكرة بالجسم',
        en: 'First-touch press-escape turn and roulette shielding the ball away from the lunge',
        shortAr: 'دوران اللمسة الأولى لفك الضغط',
        shortEn: 'First-touch roulette escape',
      },
      {
        ar: 'التحكم بإيقاع المباراة وسط الفوضى بتهدئة اللعب ثم التسريع في اللحظة المثالية',
        en: 'Dictating match tempo amidst chaos — slowing the storm then accelerating cleanly',
        shortAr: 'ترويض الإيقاع وسط الفوضى',
        shortEn: 'Controlling tempo in chaos',
      },
      {
        ar: 'استلام الكرات الصعبة بتوازن كامل يفتح كل الملعب بتمريرة واحدة',
        en: 'Effortless spatial control turning heavy passes into instant attacking launches',
        shortAr: 'استلام متوازن يفتح الملعب',
        shortEn: 'Balanced press-breaking pass',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'box_midfield_superiority', 'switch_of_play_diagonal', 'third_man_combination'],
    smallSidedTip: {
      ar: 'في 5v5 و6v6 تحت الضغط: ضع جسمك بين الكرة والخصم أثناء الاستلام واستخدم باطن القدم للدوران للجهة المفتوحة.',
      en: 'In 5-a-side under heavy press: shield with your hip on touch one and roll out into the opposite lane.',
    },
    debateQuestion5050: {
      ar: 'أفضل لاعب وسط للسيطرة على إيقاع نهائي كبير تحت الضغط: زيدان أم أندريس إنييستا؟',
      en: 'Ultimate big-final midfield controller under pressure: Zinedine Zidane or Andres Iniesta?',
    },
  },

  // =========================================================================
  // [CM / CDM — 10 Players]
  // =========================================================================
  {
    id: 'pedri',
    slug: 'pedri',
    nameAr: 'بيدري',
    nameEn: 'Pedri',
    positionCode: 'CM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 8,
    sportsDbQuery: 'Pedri',
    wikiTitle: 'Pedri',
    signatureVisual: 'press_escape',
    amateurMistake: {
      ar: 'التمرير المتسرع فور وصول الكرة قبل استدراج اللاعب الضاغط وإفراغ المساحة خلفه',
      en: 'Rushing the pass immediately without baiting the presser first to open the lane behind him',
      shortCalloutAr: 'تمرير متسرع بلا استدراج ❌',
      shortCalloutEn: 'RUSHING WITHOUT LA PAUSA ❌',
    },
    microSkills: [
      {
        ar: 'قاعدة "لا باوزا" (تأخير نصف ثانية) لاستدراج الضاغط وكشف الممر خلفه',
        en: '"La Pausa" — holding half a second to bait the presser and expose the lane behind him',
        shortAr: 'لا باوزا: تأخير نصف ثانية',
        shortEn: 'La Pausa half-second bait',
      },
      {
        ar: 'مسح 360 درجة على الكتفين مرتين قبل وصول الكرة لمعرفة كل خياراتك',
        en: '360-degree pre-scan over both shoulders before the ball ever arrives',
        shortAr: 'مسح 360° قبل الاستلام',
        shortEn: '360° pre-reception scan',
      },
      {
        ar: 'التفاف باللمسة الأولى عكس اتجاه اندفاع الضاغط للخروج للمساحة الفارغة',
        en: 'First-touch turn away from pressure gliding cleanly out of the press trap',
        shortAr: 'التفاف اللمسة الأولى عكس الضغط',
        shortEn: 'First-touch press-escape turn',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'box_midfield_superiority', 'third_man_combination', 'wall_pass_give_and_go'],
    smallSidedTip: {
      ar: 'في 6v6 و7v7: لا تتسرع بالتمرير! انتظر نصف ثانية حتى يخطو الخصم نحوك، ثم مرر الكرة في المكان الذي تركه فارغاً.',
      en: 'In 6-a-side & 7-a-side: pause half a second until the presser commits a step, then slide the pass right behind him.',
    },
    debateQuestion5050: {
      ar: 'أفضل لاعب وسط شاب للتحكم بإيقاع اللعب اليوم: بيدري أم فيتينيا؟',
      en: 'Best young tempo controller in world football right now: Pedri or Vitinha?',
    },
  },
  {
    id: 'toni-kroos',
    slug: 'toni-kroos',
    nameAr: 'توني كروس',
    nameEn: 'Toni Kroos',
    positionCode: 'CM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 8,
    sportsDbQuery: 'Toni Kroos',
    wikiTitle: 'Toni_Kroos',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'استلام الكرة بظهرك لمرمى الخصم والعودة للخلف فتفقد التقدم وتسمح للتكتل بالترتيب',
      en: 'Receiving with a closed back-to-goal stance and passing sideways while the low block stays compact',
      shortCalloutAr: 'استلام مغلق يعيدك للخلف ❌',
      shortCalloutEn: 'CLOSED STANCE SIDEWAYS ❌',
    },
    microSkills: [
      {
        ar: 'فتح الجسد بزاوية 45 درجة قبل الاستلام للعب للأمام من اللمسة الأولى',
        en: '45-degree open body orientation before receiving so touch one plays straight forward',
        shortAr: 'فتح الجسد 45° قبل الاستلام',
        shortEn: '45° open-body pre-orientation',
      },
      {
        ar: 'تغيير اللعب بتمريرة قطرية طويلة تكسر التكتل الدفاعي وتفتح الجهة العكسية',
        en: 'Pinpoint diagonal switch shifting the play to break a compact low block',
        shortAr: 'تمريرة قطرية تكسر التكتل',
        shortEn: 'Diagonal switch vs low block',
      },
      {
        ar: 'إدارة الإيقاع بتمريرات قصيرة وطويلة دقيقة تحرم الخصم من الضغط المنظم',
        en: 'Surgical tempo control dictating every phase without ever needing sprint pace',
        shortAr: 'تحكم جراحي بإيقاع اللعب',
        shortEn: 'Surgical match tempo control',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'switch_of_play_diagonal', 'split_cb_buildup', 'third_man_combination'],
    smallSidedTip: {
      ar: 'في السباعي 7v7: افتح جسمك 45 درجة قبل وصول التمريرة، وبلمسة واحدة اقلب اللعب للطرف الفارغ خلف دفاعهم.',
      en: 'In 7-a-side: open your hips 45° before the pass arrives and switch to the weak-side flank in one crisp motion.',
    },
    debateQuestion5050: {
      ar: 'أعظم مهندس تمريرات وإيقاع في آخر 15 سنة: توني كروس أم لوكا مودريتش؟',
      en: 'Greater midfield tempo master of the last 15 years: Toni Kroos or Luka Modric?',
    },
  },
  {
    id: 'luka-modric',
    slug: 'luka-modric',
    nameAr: 'لوكا مودريتش',
    nameEn: 'Luka Modric',
    positionCode: 'CM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 10,
    sportsDbQuery: 'Luka Modric',
    wikiTitle: 'Luka_Modri%C4%87',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'الالتفاف البطيء على القدم المفضلة فيسرق الضاغط الكرة قبل فتح زاوية التمرير',
      en: 'Taking extra touches to set up your strong foot while the presser closes down the passing lane',
      shortCalloutAr: 'تأخر لضبط القدم المفضلة ❌',
      shortCalloutEn: 'EXTRA TOUCHES UNDER PRESS ❌',
    },
    microSkills: [
      {
        ar: 'تمويه جسدي كاسر للضغط يرسل الضاغط في الاتجاه الخاطئ دون مجهود',
        en: 'Press-breaking hip feint sending the oncoming presser the wrong way effortlessly',
        shortAr: 'تمويه جسدي يكسر الضغط',
        shortEn: 'Press-breaking body feint',
      },
      {
        ar: 'تمريرة خارج القدم (Trivela) تنحني حول المدافع نحو مسار المهاجم مباشرة',
        en: 'Signature outside-foot trivela bending around the defender into the runner’s stride',
        shortAr: 'تمريرة تريفيلا بخارج القدم',
        shortEn: 'Outside-foot trivela pass',
      },
      {
        ar: 'استغلال الجيب الفارغ خلف خط وسط الخصم لربط الهجمة بسلاسة',
        en: 'Exploiting the pocket behind the opponent’s midfield to accelerate transitions',
        shortAr: 'استغلال الفراغ خلف الوسط',
        shortEn: 'Exploiting space behind midfield',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'box_midfield_superiority', 'third_man_combination', 'switch_of_play_diagonal'],
    smallSidedTip: {
      ar: 'في 6v6 و7v7: عندما يغلق المدافع زاوية باطن القدم، استخدم خارج القدم (تريفيلا) لتمرير الكرة حول جسمه دون تأخير.',
      en: 'In 6-a-side & 7-a-side: when the defender blocks your inside lane, whip an outside-foot trivela straight around him.',
    },
    debateQuestion5050: {
      ar: 'أفضل استخدام لتمريرة التريفيلا بخارج القدم: كسر خطوط الوسط أم صناعة الأهداف من الطرف؟',
      en: 'Best use of Modric’s outside-foot trivela: splitting midfield lines or curving final assists?',
    },
  },
  {
    id: 'andres-iniesta',
    slug: 'andres-iniesta',
    nameAr: 'أندريس إنييستا',
    nameEn: 'Andres Iniesta',
    positionCode: 'CM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 8,
    sportsDbQuery: 'Andres Iniesta',
    wikiTitle: 'Andr%C3%A9s_Iniesta',
    signatureVisual: 'press_escape',
    amateurMistake: {
      ar: 'المراوغة مبكراً قبل اقتراب المدافع فيقرأ الحركة ويقطع المسار بسهولة',
      en: 'Triggering your dribble move too early before the defender commits his weight',
      shortCalloutAr: 'مراوغة مبكرة بلا توقيت ❌',
      shortCalloutEn: 'EARLY TELEGRAPHED MOVE ❌',
    },
    microSkills: [
      {
        ar: 'حركة "لا كروكيتا" في آخر جزء من الثانية بمجرد مدّ المدافع لقدمه',
        en: '"La Croqueta" triggered in the final millisecond the instant the tackler lunges',
        shortAr: 'لا كروكيتا بآخر جزء ثانية',
        shortEn: 'Last-millisecond La Croqueta',
      },
      {
        ar: 'استدراج الضاغط للطرف ثم الاختراق المباشر في العمق المفتوح خلفه',
        en: 'Baiting the presser wide toward the touchline then driving straight through the centre',
        shortAr: 'استدراج للطرف واختراق بالعمق',
        shortEn: 'Bait wide, drive through middle',
      },
      {
        ar: 'تسليم واستلام في المثلثات الضيقة مع تسريع اللعب بعد كسر أول خط',
        en: 'Gliding through tight triangles to connect the final pass after breaking line one',
        shortAr: 'مثلثات ضيقة بعد كسر الخط',
        shortEn: 'Tight triangle press break',
      },
    ],
    moveSequence: ['box_midfield_superiority', 'cover_shadow_escape', 'wall_pass_give_and_go', 'underlap_inside_channel'],
    smallSidedTip: {
      ar: 'في الخماسي 5v5: انتظر حتى يقترب المدافع لنصف متر، ثم انقل الكرة بسرعة من قدمك اليمنى لليسرى (لا كروكيتا) وتجاوزه فوراً.',
      en: 'In 5-a-side: wait until the defender is half a yard away, then flick side-to-side (La Croqueta) past his planted foot.',
    },
    debateQuestion5050: {
      ar: 'أذكى لاعب وسط في فك الضغط بالمساحات الضيقة: أندريس إنييستا أم لوكا مودريتش؟',
      en: 'Smarter tight-space press breaker: Andres Iniesta’s La Croqueta or Luka Modric’s feints?',
    },
  },
  {
    id: 'rodri',
    slug: 'rodri',
    nameAr: 'رودري',
    nameEn: 'Rodri',
    positionCode: 'CDM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 16,
    sportsDbQuery: 'Rodri',
    wikiTitle: 'Rodri_(footballer,_born_1996)',
    signatureVisual: 'cover_shadow',
    amateurMistake: {
      ar: 'الاندفاع المتهور لافتكاك الكرة أو السقوط أرضاً وترك ظهر الوسط مكشوفاً للمرتدة',
      en: 'Diving recklessly into tackles and leaving the central zone wide open for counters',
      shortCalloutAr: 'اندفاع متهور يكشف العمق ❌',
      shortCalloutEn: 'DIVING IN & EXPOSING MIDDLE ❌',
    },
    microSkills: [
      {
        ar: 'إغلاق زوايا التمرير بظل التغطية (Cover Shadow) فتدافع ضد لاعبين معاً',
        en: 'Blocking passing lanes with your cover shadow so you neutralize two opponents at once',
        shortAr: 'إغلاق التمرير بظل التغطية',
        shortEn: 'Cover-shadow lane blocking',
      },
      {
        ar: 'البقاء على القدمين بلا تسرع وتأمين الدفاع المتبقي (Rest Defense) ضد المرتدات',
        en: 'Staying on your feet (zero reckless diving) locking rest defense before counters start',
        shortAr: 'ثبات القدمين وتأمين المرتدة',
        shortEn: 'Stay on feet + rest defense',
      },
      {
        ar: 'التمركز على قوس الصندوق لاقتناص الكرة الثانية والتسديد الحاسم',
        en: 'Anchoring the edge of the box to recycle second balls or rifle low edge-of-box strikes',
        shortAr: 'قوس الصندوق والتسديد الحاسم',
        shortEn: 'Second-ball anchor & box strike',
      },
    ],
    moveSequence: ['central_channel_lock', 'rest_defense_pivot_anchor', 'double_pivot_screen', 'rest_defense_4man_wall'],
    smallSidedTip: {
      ar: 'في السباعي 7v7: قف في منتصف الملعب دائماً وأغلق بظهرك زاوية التمرير لمهاجمهم — لا تنزلق أبداً إلا عند الضرورة القصوى.',
      en: 'In 7-a-side: screen the striker in your cover shadow, stay upright, and kill counters before they ever cross halfway.',
    },
    debateQuestion5050: {
      ar: 'أفضل محور ارتكاز متكامل في العصر الحديث: رودري أم سيرجيو بوسكيتس؟',
      en: 'Greatest modern holding #6 blueprint: Rodri’s physical dominance or Busquets’ deception?',
    },
  },
  {
    id: 'sergio-busquets',
    slug: 'sergio-busquets',
    nameAr: 'سيرجيو بوسكيتس',
    nameEn: 'Sergio Busquets',
    positionCode: 'CDM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 5,
    sportsDbQuery: 'Sergio Busquets',
    wikiTitle: 'Sergio_Busquets',
    signatureVisual: 'press_escape',
    amateurMistake: {
      ar: 'النظر مباشرة للزميل الذي ستمرر له قبل التمرير فيقرأ الخصم الكرة ويقطعها فوراً',
      en: 'Staring straight at your passing target so the opponent reads and intercepts the ball easily',
      shortCalloutAr: 'نظرة مكشوفة تكشف التمريرة ❌',
      shortCalloutEn: 'TELEGRAPHED PASS EYES ❌',
    },
    microSkills: [
      {
        ar: 'تمويه بالعينين والجسم نحو جهة ثم تمرير الكرة للجهة المعاكسة تماماً',
        en: 'Eye-fake pass disguise looking wide to shift the presser before slicing centrally',
        shortAr: 'تمويه بالعينين لإخفاء التمريرة',
        shortEn: 'Eye-fake pass disguise',
      },
      {
        ar: 'استدراج الضاغط نحوك عمداً ثم تمرير الكرة من لمسة واحدة خلف ظهره مباشرة',
        en: 'Baiting the presser toward you then firing a crisp one-touch pass straight behind him',
        shortAr: 'استدراج الضاغط والتمرير خلفه',
        shortEn: 'Bait presser, pass behind',
      },
      {
        ar: 'سحب الكرة بباطن القدم (Pull-back) ببطء قاتل يُخرج الضاغط من اللعبة',
        en: 'Calm sole pull-back shifting the ball away from the lunge without breaking stride',
        shortAr: 'سحب هادئ يُخرج الضاغط',
        shortEn: 'Calm sole pull-back escape',
      },
    ],
    moveSequence: ['cover_shadow_escape', 'split_cb_buildup', 'third_man_combination', 'rest_defense_pivot_anchor'],
    smallSidedTip: {
      ar: 'في 5v5 و6v6: انظر لزميلك على اليمين ليقفز الخصم نحوه، وبنفس الثانية مرر بباطن القدم للمساحة المفتوحة على اليسار.',
      en: 'In 5-a-side & 6-a-side: look right to pull the presser one step, then bounce a one-touch pass right behind his heels.',
    },
    debateQuestion5050: {
      ar: 'هل يمكن للاعب ارتكاز بلا سرعة أن يحكم الوسط اليوم بذكاء بوسكيتس؟',
      en: 'Can a zero-pace #6 still dominate modern football purely with Busquets’ IQ and eye-fakes?',
    },
  },
  {
    id: 'federico-valverde',
    slug: 'federico-valverde',
    nameAr: 'فيديريكو فالفيردي',
    nameEn: 'Federico Valverde',
    positionCode: 'CM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 8,
    sportsDbQuery: 'Federico Valverde',
    wikiTitle: 'Federico_Valverde',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'الركض للهجوم مع الظهير وترك الطرف الخلفي مفتوحاً تماماً لهجمة مرتدة سهلة',
      en: 'Bombing forward alongside your fullback and leaving the entire flank wide open on turnover',
      shortCalloutAr: 'ترك ظهر الظهير مكشوفاً ❌',
      shortCalloutEn: 'EXPOSED FULLBACK CHANNEL ❌',
    },
    microSkills: [
      {
        ar: 'سبرنت التغطية العكسية خلف الظهير المتقدم لإغلاق المرتدة قبل تشكلها',
        en: 'Relentless recovery sprint sliding behind an advancing fullback to kill transitions',
        shortAr: 'تغطية سريعة خلف الظهير',
        shortEn: 'Recovery cover behind fullback',
      },
      {
        ar: 'حمل الكرة بقوة في التحول السريع لتجاوز خطين خلال 3 ثوانٍ',
        en: 'Explosive transition ball-carrying eating up 30 yards to break two pressing lines',
        shortAr: 'حمل الكرة السريع بالتحول',
        shortEn: 'Explosive transition carry',
      },
      {
        ar: 'تسديدة صاروخية منخفضة من خارج الصندوق تمنع الخصم من التراجع المبالغ فيه',
        en: 'Driven long-range strike from outside the box punishing any deep low block',
        shortAr: 'تسديدة صاروخية من خارج المنطقة',
        shortEn: 'Driven long-range strike',
      },
    ],
    moveSequence: ['fullback_overlap', 'double_pivot_screen', 'fast_vertical_counter_3v2', 'rest_defense_pivot_anchor'],
    smallSidedTip: {
      ar: 'في السباعي 7v7: كلما صعد ظهيرك للهجوم، انزل فوراً لتغطية منطقته — التوازن يفوزك بكل المباريات الصعبة.',
      en: 'In 7-a-side: whenever your fullback overlaps, slide straight into his channel to stop counters cold.',
    },
    debateQuestion5050: {
      ar: 'لمباراة إقصائية كبرى: تفضّل محرك وتغطية فالفيردي أم هدوء وإيقاع بيدري؟',
      en: 'Big knockout tie: Valverde’s box-to-box coverage & transitions or Pedri’s La Pausa control?',
    },
  },
  {
    id: 'vitinha',
    slug: 'vitinha',
    nameAr: 'فيتينيا',
    nameEn: 'Vitinha',
    positionCode: 'CM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 17,
    sportsDbQuery: 'Vitinha',
    wikiTitle: 'Vitinha_(footballer,_born_February_2000)',
    signatureVisual: 'press_escape',
    amateurMistake: {
      ar: 'الخوف من طلب الكرة تحت الضغط العالي وترك قلبي الدفاع يشتتون الكرة بعشوائية',
      en: 'Hiding from the ball under a high press so your centre-backs are forced to hoof it long',
      shortCalloutAr: 'الاختباء من الضغط العالي ❌',
      shortCalloutEn: 'HIDING FROM THE HIGH PRESS ❌',
    },
    microSkills: [
      {
        ar: 'هروب 360 درجة من الضغط بلفّة خفيفة منخفضة المركز تُفقد الضاغط توازنه',
        en: '360-degree press escape with a low-centre spin leaving pressers grasping thin air',
        shortAr: 'هروب 360° من الضغط العالي',
        shortEn: '360° press-escape spin',
      },
      {
        ar: 'بناء مثلثات تمرير سريعة مع قلبي الدفاع والحارس لكسر الضغط بهدوء',
        en: 'Rapid build-up triangles with CBs and keeper calmly bypassing the high press',
        shortAr: 'مثلثات بناء سريعة وهادئة',
        shortEn: 'Rapid build-up triangles',
      },
      {
        ar: 'تسريع مفاجئ للكرة بعد كسر الخط الأول نحو الأجنحة في المساحات',
        en: 'Instant vertical punch into attacking pockets the second the first line is beaten',
        shortAr: 'تسريع الهجمة بعد كسر الخط',
        shortEn: 'Vertical punch after press break',
      },
    ],
    moveSequence: ['split_cb_buildup', 'cover_shadow_escape', 'diamond_rotation_121', 'third_man_combination'],
    smallSidedTip: {
      ar: 'في 5v5 و6v6: تحرك دائماً لصناعة مثلث مع حامل الكرة — تمريرة مثلث سريعة تفك أي ضغط عالٍ بدون مجهود.',
      en: 'In 5-a-side & 6-a-side: always form a quick build-up triangle — two one-touch passes dismantle any high press.',
    },
    debateQuestion5050: {
      ar: 'أكثر لاعب وسط تطوراً في كسر الضغط العالي بأوروبا حالياً: فيتينيا أم بيدري؟',
      en: 'Best press-resistant tempo midfielder in Europe right now: Vitinha or Pedri?',
    },
  },
  {
    id: 'dominik-szoboszlai',
    slug: 'dominik-szoboszlai',
    nameAr: 'دومينيك سوبوسلاي',
    nameEn: 'Dominik Szoboszlai',
    positionCode: 'CM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 8,
    sportsDbQuery: 'Dominik Szoboszlai',
    wikiTitle: 'Dominik_Szoboszlai',
    signatureVisual: 'low_driven',
    amateurMistake: {
      ar: 'التردد خارج منطقة الجزاء أمام دفاع متكتل أو التهاون في الضغط العكسي',
      en: 'Hesitating outside a packed box instead of striking cleanly or failing to track runners back',
      shortCalloutAr: 'تردد خارج الصندوق ❌',
      shortCalloutEn: 'HESITATING AT BOX EDGE ❌',
    },
    microSkills: [
      {
        ar: 'تسديدة صاروخية بخطوة أخيرة متوازنة من خارج الصندوق تخترق التكتل',
        en: 'Late-stride power strike from outside the box keeping the chest over the ball',
        shortAr: 'تسديدة قوية من خارج المنطقة',
        shortEn: 'Late-stride power strike',
      },
      {
        ar: 'تغطية ضغط شاملة من الصندوق للصندوق تُغلق المساحات في وسط الملعب',
        en: 'Relentless box-to-box pressing coverage closing down lanes from box to box',
        shortAr: 'ضغط شامل من الصندوق للصندوق',
        shortEn: 'Relentless box-to-box press',
      },
      {
        ar: 'كرات ثابتة وتمريرات طويلة موجهة بدقة لقلب اتجاه اللعب فوراً',
        en: 'Whipped set-piece deliveries and driven switches breaking organized blocks',
        shortAr: 'كرات ثابتة وتمريرات حاسمة',
        shortEn: 'Driven switches & set pieces',
      },
    ],
    moveSequence: ['counter_press_5sec', 'free_kick_decoy_wall', 'switch_of_play_diagonal', 'fast_vertical_counter_3v2'],
    smallSidedTip: {
      ar: 'في 7v7 أمام تكتل: لا تدخل وسط 4 مدافعين — ثبت صدرك فوق الكرة وسدد أرضية قوية من خارج القوس.',
      en: 'Against a 7-a-side low block: keep your chest over the ball and drive a low power strike from the edge of the D.',
    },
    debateQuestion5050: {
      ar: 'الأخطر كوسط هجومي شامل بين الضغط والتسديد البعيد: سوبوسلاي أم فالفيردي؟',
      en: 'More dangerous box-to-box engine & long-range threat: Szoboszlai or Valverde?',
    },
  },
  {
    id: 'andrea-pirlo',
    slug: 'andrea-pirlo',
    nameAr: 'أندريا بيرلو',
    nameEn: 'Andrea Pirlo',
    positionCode: 'CDM',
    positionGroup: 'CM_CDM',
    jerseyNumber: 21,
    sportsDbQuery: 'Andrea Pirlo',
    wikiTitle: 'Andrea_Pirlo',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'مجاراة سرعة الخصم والاندفاع البدني في صراعات خاسرة بدلاً من فرض إيقاعك بالتمرير',
      en: 'Getting dragged into frantic sprint duels instead of controlling the match with calm passing angles',
      shortCalloutAr: 'انجرار لفوضى السرعة ❌',
      shortCalloutEn: 'DRAGGED INTO CHAOS ❌',
    },
    microSkills: [
      {
        ar: 'التحكم بإيقاع المباراة من مركز الريجيستا العميق دون الحاجة لأي سرعة بدنية',
        en: 'Deep-lying playmaker (Regista) dictating tempo from deep with zero reliance on pace',
        shortAr: 'قيادة الإيقاع من العمق بلا سرعة',
        shortEn: 'Deep-lying Regista control',
      },
      {
        ar: 'تمريرة ساقطة قوسية (Lob) فوق خط الدفاع المتقدم تهبط مباشرة أمام المهاجم',
        en: 'Signature lofted lob dropped softly over a high defensive line straight into stride',
        shortAr: 'تمريرة ساقطة فوق خط الدفاع',
        shortEn: 'Lofted lob over high line',
      },
      {
        ar: 'تحرك خطوة واحدة خارج الضغط لاستلام الكرة دائماً بزاوية رؤية كاملة للملعب',
        en: 'Drifting one yard clear of pressure to keep a panoramic view of every runner',
        shortAr: 'خطوة ذكية لرؤية الملعب كاملاً',
        shortEn: 'One-yard drift for full vision',
      },
    ],
    moveSequence: ['split_cb_buildup', 'high_line_offside_trap', 'switch_of_play_diagonal', 'rest_defense_pivot_anchor'],
    smallSidedTip: {
      ar: 'في 7v7: قف خلف الوسط بهدوء؛ بمجرد اندفاع دفاع الخصم للضغط، ارمِ الكرة الساقطة اللينة خلف ظهرهم لزميلك المنطلق.',
      en: 'In 7-a-side: anchor deep behind midfield; the second their defenders step up, clip a soft lob right over their heads.',
    },
    debateQuestion5050: {
      ar: 'أفضل صانع لعب متأخر (Regista) في التاريخ الحديث: أندريا بيرلو أم توني كروس؟',
      en: 'Greater deep-lying orchestrator: Andrea Pirlo’s lofted artistry or Toni Kroos’ precision?',
    },
  },

  // =========================================================================
  // [CB / FB — 9 Players]
  // =========================================================================
  {
    id: 'virgil-van-dijk',
    slug: 'virgil-van-dijk',
    nameAr: 'فيرجيل فان دايك',
    nameEn: 'Virgil van Dijk',
    positionCode: 'CB',
    positionGroup: 'CB_FB',
    jerseyNumber: 4,
    sportsDbQuery: 'Virgil van Dijk',
    wikiTitle: 'Virgil_van_Dijk',
    signatureVisual: 'cover_shadow',
    amateurMistake: {
      ar: 'الاندفاع الأعمى لخطف الكرة في 1 ضد 1 فتُمرَّر الكرة من جانبك وتنفرد بالمرمى',
      en: 'Diving in recklessly 1v1 so the attacker knocks it past you into an open run on goal',
      shortCalloutAr: 'اندفاع أعمى 1 ضد 1 ❌',
      shortCalloutEn: 'DIVING IN 1v1 ❌',
    },
    microSkills: [
      {
        ar: 'القاعدة الذهبية: لا تندفع أبداً — حافظ على توازنك ومسافة ذراع عن المهاجم',
        en: 'Never dive in — stay balanced on your toes maintaining disciplined arm’s-length distance',
        shortAr: 'لا تندفع أبداً في 1 ضد 1',
        shortEn: 'Never dive in 1v1',
      },
      {
        ar: 'توجيه جانبي متحكم فيه (Jockeying) يُجبر المهاجم على قدمه الضعيفة والزاوية الضيقة',
        en: 'Controlled side-on jockeying forcing the attacker onto his weak foot and narrow angle',
        shortAr: 'توجيه للقدم الضعيفة والزاوية الضيقة',
        shortEn: 'Jockeying onto weak foot',
      },
      {
        ar: 'توقيت التدخل في اللحظة الوحيدة التي تطول فيها لمسة المهاجم',
        en: 'Patience until the attacker takes one heavy touch — then step in cleanly',
        shortAr: 'انتظار اللمسة الطويلة والقطع',
        shortEn: 'Punishing the heavy touch',
      },
    ],
    moveSequence: ['central_channel_lock', 'touchline_pressing_trap', 'mid_block_compact_shift', 'rest_defense_4man_wall'],
    smallSidedTip: {
      ar: 'في 5v5 و6v6 و7v7: امشِ بجانب المهاجم بوضعية مائلة وأغلق العمق تماماً؛ أجبِره للطرف ولقدمه الضعيفة وسيخطئ وحده.',
      en: 'In 5-a-side & 7-a-side: stay side-on, block the middle, and show him outside onto his weak foot — never dive in.',
    },
    debateQuestion5050: {
      ar: 'المدرسة الدفاعية الأنجح اليوم: هدوء وتوجيه فان دايك أم شراسة واستباق سيرجيو راموس؟',
      en: 'Better CB defending style: Van Dijk’s patient jockeying or Sergio Ramos’ front-foot aggression?',
    },
  },
  {
    id: 'paolo-maldini',
    slug: 'paolo-maldini',
    nameAr: 'باولو مالديني',
    nameEn: 'Paolo Maldini',
    positionCode: 'CB',
    positionGroup: 'CB_FB',
    jerseyNumber: 3,
    sportsDbQuery: 'Paolo Maldini',
    wikiTitle: 'Paolo_Maldini',
    signatureVisual: 'cover_shadow',
    amateurMistake: {
      ar: 'مراقبة الكرة فقط ونسيان المهاجم المتسلل خلفك، ثم الاضطرار لتدخل انزلاقي متأخر',
      en: 'Ball-watching while the runner slips behind you, forcing a desperate last-ditch slide tackle',
      shortCalloutAr: 'مراقبة الكرة ونسيان المهاجم ❌',
      shortCalloutEn: 'BALL-WATCHING ERROR ❌',
    },
    microSkills: [
      {
        ar: 'قراءة زاوية جسد الممرر لقطع التمريرة قبل أن تغادر قدمه أصلاً',
        en: 'Reading the passer’s hips to anticipate and intercept the pass before it’s even played',
        shortAr: 'قراءة التمريرة قبل لعبها',
        shortEn: 'Reading the pass early',
      },
      {
        ar: 'افتكاك نظيف وأنت واقف على قدميك دون الحاجة للانزلاق المتهور',
        en: 'Clean upright interception without sliding — "if I have to tackle, I already made a mistake"',
        shortAr: 'قطع نظيف دون انزلاق',
        shortEn: 'Interception without sliding',
      },
      {
        ar: 'مراقبة انطلاقة المهاجم بنظرة متكررة على الكتف بدلاً من التحديق بالكرة',
        en: 'Tracking the runner’s shoulder continuously instead of getting hypnotized by the ball',
        shortAr: 'مراقبة المهاجم لا الكرة فقط',
        shortEn: 'Track the runner, not the ball',
      },
    ],
    moveSequence: ['mid_block_compact_shift', 'central_channel_lock', 'rest_defense_4man_wall', 'double_pivot_screen'],
    smallSidedTip: {
      ar: 'في الحجز: إذا اضطررت للانزلاق فقد تأخرت بخطوتين! راقب المهاجم بنظرة خاطفة كل ثانيتين واقطع التمريرة واقفاً.',
      en: 'In Sunday League: glance at your runner every two seconds so you intercept standing up before the pass reaches him.',
    },
    debateQuestion5050: {
      ar: 'هل مقولة مالديني صحيحة: "إذا اضطررت للانزلاق فأنت أخطأت في التمركز مسبقاً"؟',
      en: 'Was Maldini right: "If I have to make a tackle, I’ve already made a mistake"?',
    },
  },
  {
    id: 'sergio-ramos',
    slug: 'sergio-ramos',
    nameAr: 'سيرجيو راموس',
    nameEn: 'Sergio Ramos',
    positionCode: 'CB',
    positionGroup: 'CB_FB',
    jerseyNumber: 4,
    sportsDbQuery: 'Sergio Ramos',
    wikiTitle: 'Sergio_Ramos',
    signatureVisual: 'cover_shadow',
    amateurMistake: {
      ar: 'التراجع السلبي وإعطاء المهاجم مساحة مريحة للاستلام والدوران بوجهه للمرمى',
      en: 'Backing off passively and letting the striker turn comfortably facing your goal',
      shortCalloutAr: 'تراجع سلبي يسمح بالدوران ❌',
      shortCalloutEn: 'LETTING STRIKER TURN ❌',
    },
    microSkills: [
      {
        ar: 'دفاع استباقي على القدم الأمامية لقطع الكرة قبل أن يستدير المهاجم',
        en: 'Front-foot proactive defending stepping in front to steal before the striker can turn',
        shortAr: 'استباق هجومي قبل دوران المهاجم',
        shortEn: 'Front-foot proactive intercept',
      },
      {
        ar: 'توقيت قفزة هوائية حاسمة في الكرات الثابتة الدفاعية والهجومية',
        en: 'Dominant aerial timing attacking the first contact on both defensive and attacking set pieces',
        shortAr: 'هيمنة هوائية بالكرات الثابتة',
        shortEn: 'Aerial set-piece dominance',
      },
      {
        ar: 'شجاعة في كسر الخط الأول بالتمرير الأمامي فور افتكاك الكرة',
        en: 'Brave progressive passing launching attacks immediately after winning the duel',
        shortAr: 'تمرير أمامي فوري بعد الافتكاك',
        shortEn: 'Immediate progressive launch',
      },
    ],
    moveSequence: ['pressing_cue_bad_backpass', 'corner_near_post_flick', 'central_channel_lock', 'rest_defense_4man_wall'],
    smallSidedTip: {
      ar: 'في 6v6 و7v7: عندما يستلم المهاجم وظهره لك، اقترب منه فوراً وامنع دورانه — إذا خطفتها بالاستباق صنعت مرتدة فورية.',
      en: 'In 6-a-side & 7-a-side: when the striker receives back-to-goal, step onto the front foot and deny the turn.',
    },
    debateQuestion5050: {
      ar: 'أفضل شريك لقلب دفاع في التاريخ الحديث: أسلوب راموس الاستباقي أم فان دايك الهادئ؟',
      en: 'Deadlier CB mentality in big finals: Sergio Ramos’ front-foot aggression or Van Dijk’s calm?',
    },
  },
  {
    id: 'william-saliba',
    slug: 'william-saliba',
    nameAr: 'ويليام ساليبا',
    nameEn: 'William Saliba',
    positionCode: 'CB',
    positionGroup: 'CB_FB',
    jerseyNumber: 2,
    sportsDbQuery: 'William Saliba',
    wikiTitle: 'William_Saliba',
    signatureVisual: 'cover_shadow',
    amateurMistake: {
      ar: 'الالتصاق المبالغ فيه بمهاجم سريع فينقلب عليك بلمسة واحدة أو ترتكب خطأ مجانياً',
      en: 'Getting touch-tight to a rapid striker with high space behind and conceding a cheap foul or red card',
      shortCalloutAr: 'التصاق خاطئ بمهاجم سريع ❌',
      shortCalloutEn: 'NO SAFETY CUSHION ❌',
    },
    microSkills: [
      {
        ar: 'بناء لعب هادئ تحت الضغط العالي بتمريرات نظيفة تخترق خط المهاجمين',
        en: 'Composed build-up under high press threading clean passes through the first wave',
        shortAr: 'بناء لعب هادئ تحت الضغط',
        shortEn: 'Composed press-resistant build-up',
      },
      {
        ar: 'مسافة أمان ذكية ومطابقة سرعة المهاجمين السريعين بزاوية ركض مائلة',
        en: 'Smart safety cushion matching rapid strikers stride-for-stride on a curved recovery line',
        shortAr: 'مسافة أمان ومطابقة السرعة',
        shortEn: 'Smart safety distance & recovery',
      },
      {
        ar: 'تغطية الكتف بالكتف بذكاء بدني دون ارتكاب أخطاء حول منطقة الجزاء',
        en: 'Clean shoulder-to-shoulder shielding winning possession with zero reckless fouls',
        shortAr: 'افتكاك نظيف بالكتف دون أخطاء',
        shortEn: 'Clean foul-free shielding',
      },
    ],
    moveSequence: ['split_cb_buildup', 'mid_block_compact_shift', 'central_channel_lock', 'rest_defense_4man_wall'],
    smallSidedTip: {
      ar: 'أمام مهاجم سريع في 7v7: اترك مسافة متر ونصف قبل الانطلاق وابدأ الركض بزاوية مائلة للداخل لتسبقه للكرة بدون فاول.',
      en: 'Vs a rapid 7-a-side striker: hold a two-yard cushion and open your hips early so you beat him cleanly without fouling.',
    },
    debateQuestion5050: {
      ar: 'أفضل قلب دفاع شاب يجمع الهدوء والسرعة في العالم اليوم: ويليام ساليبا أم روديغر؟',
      en: 'Better modern CB to lock down elite pace: William Saliba’s composure or Rudiger’s intensity?',
    },
  },
  {
    id: 'antonio-rudiger',
    slug: 'antonio-rudiger',
    nameAr: 'أنطونيو روديغر',
    nameEn: 'Antonio Rudiger',
    positionCode: 'CB',
    positionGroup: 'CB_FB',
    jerseyNumber: 22,
    sportsDbQuery: 'Antonio Rudiger',
    wikiTitle: 'Antonio_R%C3%BCdiger',
    signatureVisual: 'cover_shadow',
    amateurMistake: {
      ar: 'ترك مترين راحة لمهاجم الصندوق القوي فيستلم ويدور ويسدد بأريحية تامة',
      en: 'Giving a lethal #9 two free yards to control, turn, and pick his corner inside the box',
      shortCalloutAr: 'ترك مساحة راحة للمهاجم ❌',
      shortCalloutEn: 'TOO MUCH SPACE FOR #9 ❌',
    },
    microSkills: [
      {
        ar: 'رقابة بدنية لصيقة (Touch-Marking) تحرم المهاجم من أي مساحة للدوران',
        en: 'Tight physical touch-marking denying the striker any room to turn or breathe',
        shortAr: 'رقابة لصيقة تمنع الدوران',
        shortEn: 'Tight physical touch-marking',
      },
      {
        ar: 'تضييق زوايا المواجهة 1 ضد 1 بسرعة إغلاق المسافة قبل التسديد',
        en: 'Rapidly narrowing 1v1 angles to choke off the striker’s shooting lane',
        shortAr: 'تضييق فوري لزوايا التسديد',
        shortEn: 'Narrowing 1v1 shot angles',
      },
      {
        ar: 'حسم الكرات المشتركة بشراسة نظيفة تكسر ثقة المهاجم طوال المباراة',
        en: 'Winning first-contact duels early to disrupt the striker’s rhythm all match',
        shortAr: 'حسم الالتحام الأول بقوة',
        shortEn: 'Early first-contact dominance',
      },
    ],
    moveSequence: ['central_channel_lock', 'touchline_pressing_trap', 'rest_defense_4man_wall', 'counter_press_5sec'],
    smallSidedTip: {
      ar: 'في 5v5 و6v6 ضد أفضل هداف بالملعب: لا تعطه متراً ليستلم براحته — كن قريباً على ظهره قبل وصول التمريرة.',
      en: 'In 5-a-side against the opposing star #9: stay touch-tight before the pass arrives so he can never turn toward goal.',
    },
    debateQuestion5050: {
      ar: 'لإيقاف إيرلينغ هالاند في نهائي: الرقابة اللصيقة مثل روديغر أم المساحة المحسوبة مثل فان دايك؟',
      en: 'To pocket Erling Haaland in a final: Rudiger’s touch-tight marking or Van Dijk’s spacing?',
    },
  },
  {
    id: 'federico-dimarco',
    slug: 'federico-dimarco',
    nameAr: 'فيديريكو ديماركو',
    nameEn: 'Federico Dimarco',
    positionCode: 'LB',
    positionGroup: 'CB_FB',
    jerseyNumber: 32,
    sportsDbQuery: 'Federico Dimarco',
    wikiTitle: 'Federico_Dimarco',
    signatureVisual: 'overlap_cross',
    amateurMistake: {
      ar: 'الجري دائماً على الخط الجانبي وانتظار ترويض الكرة بلمستين قبل العرضية فيتجمع الدفاع',
      en: 'Hugging the touchline blindly and taking two slow touches before crossing into a set defence',
      shortCalloutAr: 'عرضية متأخرة بعد تكتل الدفاع ❌',
      shortCalloutEn: 'SLOW TELEGRAPHED CROSS ❌',
    },
    microSkills: [
      {
        ar: 'اختراق داخلي لنصف المساحة (Underlap) بدلاً من الالتصاق الدائم بالخط',
        en: 'Smart underlapping run into the left half-space instead of always hugging the touchline',
        shortAr: 'أندرلاب ذكي لنصف المساحة',
        shortEn: 'Half-space underlapping run',
      },
      {
        ar: 'عرضية مقوسة مبكرة من اللمسة الأولى قبل تمركز قلبي الدفاع',
        en: 'First-time early whipped cross delivered before the centre-backs can set their feet',
        shortAr: 'عرضية مقوسة من لمسة واحدة',
        shortEn: 'First-time early whipped cross',
      },
      {
        ar: 'توقيت الوصول للزاوية البعيدة لتسديد الكرات العكسية بيسراه القوية',
        en: 'Arriving late on the back side to strike switches first-time with the left foot',
        shortAr: 'وصول عكسي وتسديد فوري',
        shortEn: 'Back-side switch volley/strike',
      },
    ],
    moveSequence: ['underlap_inside_channel', 'fullback_overlap', 'back_post_isolation', 'switch_of_play_diagonal'],
    smallSidedTip: {
      ar: 'في 7v7: عندما يثبت جناحك على الخط، ادخل أنت من الداخل (أندرلاب) والعب العرضية الأرضية من لمسة واحدة.',
      en: 'In 7-a-side: when your winger pins wide, underlap inside into the half-space and whip the cross first-time.',
    },
    debateQuestion5050: {
      ar: 'أخطر سلاح للظهير العصري: أندرلاب وعرضية لمسة واحدة مثل ديماركو أم سرعة الخط مثل حكيمي؟',
      en: 'Deadlier fullback weapon: Dimarco’s half-space underlap & first-time cross or Hakimi’s overlap speed?',
    },
  },
  {
    id: 'achraf-hakimi',
    slug: 'achraf-hakimi',
    nameAr: 'أشرف حكيمي',
    nameEn: 'Achraf Hakimi',
    positionCode: 'RB',
    positionGroup: 'CB_FB',
    jerseyNumber: 2,
    sportsDbQuery: 'Achraf Hakimi',
    wikiTitle: 'Achraf_Hakimi',
    signatureVisual: 'overlap_cross',
    amateurMistake: {
      ar: 'الانطلاق المبكر على الخط فتُغلق زاوية التمرير، أو التباطؤ بالرجوع عند فقدان الكرة',
      en: 'Overlapping too early into offside traffic, or jogging back lazily after a turnover',
      shortCalloutAr: 'أوفرلاب متسرع ورجوع بطيء ❌',
      shortCalloutEn: 'MISTIMED OVERLAP ❌',
    },
    microSkills: [
      {
        ar: 'أوفرلاب موقّت خلف الجناح لحظة دخوله للداخل لخلق تفوق 2 ضد 1 على الطرف',
        en: 'Timed overlap surging behind the tucked-in winger to create a lethal 2v1 wide',
        shortAr: 'أوفرلاب موقّت خلف الجناح',
        shortEn: 'Timed overlap behind winger',
      },
      {
        ar: 'سبرنت ارتداد دفاعي فائق السرعة لإنقاذ المرتدات وإغلاق ظهر الدفاع',
        en: 'High-speed recovery sprint racing back to extinguish counter-attacks down the flank',
        shortAr: 'ارتداد دفاعي فائق السرعة',
        shortEn: 'High-speed transition recovery',
      },
      {
        ar: 'تمريرة أرضية سريعة أو إنهاء مباشر عند اختراق العمق من الطرف الأيمن',
        en: 'Direct low cutback or clinical far-post finish arriving at top speed',
        shortAr: 'اختراق وحسم بأقصى سرعة',
        shortEn: 'High-speed cutback & finish',
      },
    ],
    moveSequence: ['fullback_overlap', 'flank_2v1_overload', 'fast_vertical_counter_3v2', 'half_space_cutback'],
    smallSidedTip: {
      ar: 'في السباعي 7v7: انطلق بالـ Overlap لحظة دخول زميلك للداخل، وبمجرد فقدان الكرة اركض بأقصى سرعة لخط دفاعك أولاً.',
      en: 'In 7-a-side: trigger your overlap the second your winger cuts inside — and sprint back first if the move breaks down.',
    },
    debateQuestion5050: {
      ar: 'أفضل ظهير أيمن في العالم حالياً: سرعة وأوفرلاب أشرف حكيمي أم صناعة ترينت؟',
      en: 'Best right-back blueprint: Achraf Hakimi’s overlap & recovery pace or Trent’s inverted playmaking?',
    },
  },
  {
    id: 'trent-alexander-arnold',
    slug: 'trent-alexander-arnold',
    nameAr: 'ترينت ألكسندر-أرنولد',
    nameEn: 'Trent Alexander-Arnold',
    positionCode: 'RB',
    positionGroup: 'CB_FB',
    jerseyNumber: 66,
    sportsDbQuery: 'Trent Alexander-Arnold',
    wikiTitle: 'Trent_Alexander-Arnold',
    signatureVisual: 'through_ball',
    amateurMistake: {
      ar: 'الوقوف معزولاً على الخط الأيمن تحت ضغط الجناح وفقدان الكرة بالبناء القصير',
      en: 'Staying pinned on the right touchline inside a press trap instead of stepping into midfield',
      shortCalloutAr: 'محاصرة الظهير على الخط ❌',
      shortCalloutEn: 'TRAPPED ON TOUCHLINE ❌',
    },
    microSkills: [
      {
        ar: 'الدخول للوسط كظهير عكسي (Inverted Fullback) لصناعة تفوق عددي بالعمق',
        en: 'Inverting into central midfield as an extra playmaker to build a box-midfield overload',
        shortAr: 'دخول الوسط كصانع لعب إضافي',
        shortEn: 'Inverted midfield playmaker',
      },
      {
        ar: 'تغيير اللعب بتمريرة قطرية طويلة تكسر الضغط العالي وتضرب الطرف الأيسر',
        en: 'Laser diagonal switch bypassing the entire high press straight to the far winger',
        shortAr: 'قطرية طويلة تكسر الضغط العالي',
        shortEn: 'Long diagonal press-breaker',
      },
      {
        ar: 'تمريرات مبكرة مقوسة من العمق خلف دفاع متقدم لا يتوقع التمريرة',
        en: 'Early whipped passes from deep catching high defensive lines flat-footed',
        shortAr: 'تمريرة مبكرة خلف خط متقدم',
        shortEn: 'Early deep whipped delivery',
      },
    ],
    moveSequence: ['box_midfield_superiority', 'switch_of_play_diagonal', 'split_cb_buildup', 'back_post_isolation'],
    smallSidedTip: {
      ar: 'في 7v7: عندما يضغط الخصم طرفك، ادخل خطوتين للعمق بجانب الارتكاز وافتح اللعب بتمريرة قطرية للجهة الفارغة.',
      en: 'In 7-a-side: step inside beside your pivot to create a midfield overload, then whip the diagonal switch wide.',
    },
    debateQuestion5050: {
      ar: 'هل الأفضل توظيف ترينت ألكسندر-أرنولد كظهير عكسي يدخل الوسط أم لاعب وسط صريح؟',
      en: 'Better tactical role for Trent: inverted fullback stepping inside or full-time central midfielder?',
    },
  },
  {
    id: 'alphonso-davies',
    slug: 'alphonso-davies',
    nameAr: 'ألفونسو ديفيز',
    nameEn: 'Alphonso Davies',
    positionCode: 'LB',
    positionGroup: 'CB_FB',
    jerseyNumber: 19,
    sportsDbQuery: 'Alphonso Davies',
    wikiTitle: 'Alphonso_Davies',
    signatureVisual: 'overlap_cross',
    amateurMistake: {
      ar: 'اليأس والتوقف عند ضرب خط الدفاع بكرة طويلة أو التمرير الخلفي الخائف تحت الضغط',
      en: 'Giving up once a through ball splits your high line, or passing backwards when a vertical lane opens',
      shortCalloutAr: 'استسلام للمرتدة خلف الخط ❌',
      shortCalloutEn: 'GIVING UP ON RECOVERY ❌',
    },
    microSkills: [
      {
        ar: 'سبرنت ارتداد إنقاذي بزاوية قطرية نحو المرمى لإيقاف المرتدة القاتلة',
        en: 'High-speed diagonal recovery sprint curving goal-side to rescue counter-attacks',
        shortAr: 'سبرنت ارتداد ينقذ المرتدة',
        shortEn: 'High-speed recovery rescue',
      },
      {
        ar: 'حمل الكرة عمودياً بالسرعة لكسر خط الضغط الأول وإرباك تنظيم الخصم',
        en: 'Vertical ball-carry exploding straight past the first pressing line',
        shortAr: 'حمل عمودي يكسر خط الضغط',
        shortEn: 'Vertical carry breaking press',
      },
      {
        ar: 'دعم الجناح بالـ Overlap السريع لفتح عرضية أرضية حاسمة',
        en: 'Blistering outside overlap creating instant numerical superiority on the left',
        shortAr: 'أوفرلاب خاطف بالطرف الأيسر',
        shortEn: 'Blistering left-flank overlap',
      },
    ],
    moveSequence: ['fast_vertical_counter_3v2', 'fullback_overlap', 'flank_2v1_overload', 'rest_defense_4man_wall'],
    smallSidedTip: {
      ar: 'في 7v7: عند المرتدة اركض بأقصر خط نحو مرماك (وليس خلف المهاجم مباشرة) لتسبقه وتقطع زاوية التسديد.',
      en: 'In 7-a-side recovery runs: sprint on the shortest line toward your own penalty spot to cut across the attacker’s path.',
    },
    debateQuestion5050: {
      ar: 'أهم ميزة لظهير يلعب مع خط دفاع متقدم: سرعة الارتداد مثل ديفيز أم دقة التمرير مثل ديماركو؟',
      en: 'More essential for a high-line LB: Davies’ recovery speed or Dimarco’s passing precision?',
    },
  },

  // =========================================================================
  // [GK — 4 Players]
  // =========================================================================
  {
    id: 'manuel-neuer',
    slug: 'manuel-neuer',
    nameAr: 'مانويل نوير',
    nameEn: 'Manuel Neuer',
    positionCode: 'GK',
    positionGroup: 'GK',
    jerseyNumber: 1,
    sportsDbQuery: 'Manuel Neuer',
    wikiTitle: 'Manuel_Neuer',
    signatureVisual: 'sweeper_angle',
    amateurMistake: {
      ar: 'الالتصاق بخط المرمى مع خط دفاع متقدم وترك مساحة ضخمة خلف المدافعين للمهاجم',
      en: 'Staying glued to your goal line behind a high defence leaving a 30-yard runway for through balls',
      shortCalloutAr: 'حارس ملتصق بخط المرمى ❌',
      shortCalloutEn: 'GLUED TO THE GOAL LINE ❌',
    },
    microSkills: [
      {
        ar: 'دور الحارس القشاش (Sweeper-Keeper) بالخروج المبكر لتنظيف الكرات خلف الدفاع',
        en: 'Sweeper-keeper starting high to sweep through balls behind a high defensive line',
        shortAr: 'حارس قشاش ينظف خلف الدفاع',
        shortEn: 'Sweeper-keeper behind high line',
      },
      {
        ar: 'اللعب كمدافع إضافي (+1) بتمريرات دقيقة تكسر خط الضغط الأول للخصم',
        en: 'Acting as the +1 spare man threading calm line-breaking build-up passes',
        shortAr: 'حارس +1 يكسر خط الضغط',
        shortEn: 'GK +1 line-breaking build-up',
      },
      {
        ar: 'حماية الزاوية القريبة بوضعية النجمة (Block) عند الانفراد القريب',
        en: 'Decisive step-out spreading shape closing the near angle on close-range 1v1s',
        shortAr: 'إغلاق الزاوية بالخروج الحاسم',
        shortEn: 'Decisive 1v1 spread block',
      },
    ],
    moveSequence: ['goalkeeper_plus_one', 'split_cb_buildup', 'high_line_offside_trap', 'switch_of_play_diagonal'],
    smallSidedTip: {
      ar: 'في الخماسي والسداسي والسباعي: تقدم خطوتين خارج خط المرمى مع هجوم فريقك لتقطع أي كرة طويلة وتبدأ الهجمة كمدافع إضافي.',
      en: 'In 5-a-side & 7-a-side: step two yards off your line when your team attacks — sweep long balls and act as the spare passer.',
    },
    debateQuestion5050: {
      ar: 'أعظم حارس مرمى متكامل غيّر قواعد المركز بالتاريخ: مانويل نوير أم جيانلويجي بوفون؟',
      en: 'Greatest all-time goalkeeper blueprint: Neuer’s sweeper revolution or Buffon’s pure shot-stopping?',
    },
  },
  {
    id: 'thibaut-courtois',
    slug: 'thibaut-courtois',
    nameAr: 'تيبو كورتوا',
    nameEn: 'Thibaut Courtois',
    positionCode: 'GK',
    positionGroup: 'GK',
    jerseyNumber: 1,
    sportsDbQuery: 'Thibaut Courtois',
    wikiTitle: 'Thibaut_Courtois',
    signatureVisual: 'sweeper_angle',
    amateurMistake: {
      ar: 'البقاء متراجعاً داخل خط المرمى فيرى المهاجم كل المرمى مفتوحاً والتردد في العرضيات',
      en: 'Sitting deep on your line giving the striker the whole goal, and hesitating on high crosses',
      shortCalloutAr: 'تراجع يفتح زوايا المرمى ❌',
      shortCalloutEn: 'TOO DEEP ON THE LINE ❌',
    },
    microSkills: [
      {
        ar: 'إغلاق زوايا الانفراد 1 ضد 1 بالتقدم المحسوب خطوتين وتضييق رؤية المرمى',
        en: 'Closing 1v1 shooting angles with a calculated step-out cutting the goal down to size',
        shortAr: 'تضييق زاوية الانفراد بالتقدم',
        shortEn: 'Step-out 1v1 angle closure',
      },
      {
        ar: 'السيطرة الواثقة على الكرات العرضية العالية لإنهاء الضغط قبل التسديد',
        en: 'Commanding high crosses cleanly at the highest point to kill box danger immediately',
        shortAr: 'سيطرة حاسمة على العرضيات',
        shortEn: 'Commanding high crosses',
      },
      {
        ar: 'تثبيت الوقفة المتوازنة قبل التسديدة مباشرة لردة فعل سريعة للزاويتين',
        en: 'Set-stance lock the exact split second before contact for explosive reach both ways',
        shortAr: 'ثبات الوقفة لحظة التسديد',
        shortEn: 'Explosive set-stance timing',
      },
    ],
    moveSequence: ['goalkeeper_plus_one', 'central_channel_lock', 'back_post_isolation', 'corner_near_post_flick'],
    smallSidedTip: {
      ar: 'في الحجز: عند الانفراد تقدم خطوتين نحو الكرة وتوقف ثابتاً قبل التسديد بنصف ثانية — ستصغّر المرمى للنصف تلقائياً.',
      en: 'In 6-a-side & 7-a-side: step two yards out toward the shooter and lock your set stance right before he strikes.',
    },
    debateQuestion5050: {
      ar: 'من الأصعب التسجيل في مرماه في المباريات النهائية: تيبو كورتوا أم أليسون بيكر؟',
      en: 'Harder keeper to beat in a Champions League final: Thibaut Courtois or Alisson Becker?',
    },
  },
  {
    id: 'alisson-becker',
    slug: 'alisson-becker',
    nameAr: 'أليسون بيكر',
    nameEn: 'Alisson Becker',
    positionCode: 'GK',
    positionGroup: 'GK',
    jerseyNumber: 1,
    sportsDbQuery: 'Alisson Becker',
    wikiTitle: 'Alisson_Becker',
    signatureVisual: 'sweeper_angle',
    amateurMistake: {
      ar: 'الارتماء المبكر على الأرض قبل أن يسدد المهاجم فيرفعها المهاجم فوقك بسهولة',
      en: 'Diving early onto the turf before the striker shoots so he easily chips or rolls it past you',
      shortCalloutAr: 'ارتماء مبكر بالانفراد ❌',
      shortCalloutEn: 'DIVING EARLY IN 1v1 ❌',
    },
    microSkills: [
      {
        ar: 'البقاء واقفاً حتى آخر لحظة في الانفرادات 1 ضد 1 (لا ترتمِ مبكراً أبداً)',
        en: 'Staying upright until the absolute final millisecond in 1v1s (never commit early)',
        shortAr: 'الثبات واقفاً حتى آخر لحظة',
        shortEn: 'Stay upright in 1v1s',
      },
      {
        ar: 'إطلاق الهجمة المرتدة الفورية بتمريرة يد أو قدم دقيقة خلال ثانيتين من التصدي',
        en: 'Launching instant counter-attacks with laser throws or side-volleys within 2 seconds',
        shortAr: 'إطلاق مرتدة فورية بعد التصدي',
        shortEn: 'Instant counter-attack release',
      },
      {
        ar: 'هدوء كامل بالقدمين تحت ضغط المهاجم لتمرير الكرة للظهير الحر',
        en: 'Ice-cold composure on the ball under pressure finding the spare wide outlet',
        shortAr: 'هدوء كامل بالقدم تحت الضغط',
        shortEn: 'Calm build-up under press',
      },
    ],
    moveSequence: ['goalkeeper_plus_one', 'fast_vertical_counter_3v2', 'switch_of_play_diagonal', 'split_cb_buildup'],
    smallSidedTip: {
      ar: 'قاعدة حارس 5v5 و7v7: ابقَ واقفاً في الانفراد واجعل المهاجم يتحرك أولاً، وبعد التصدي ارمِ الكرة فوراً لجناحك المنطلق.',
      en: '5-a-side & 7-a-side GK rule: stay tall in 1v1s until the striker commits, then launch an instant throw on the break.',
    },
    debateQuestion5050: {
      ar: 'أفضل حارس في العالم في مواجهات الانفراد 1 ضد 1: أليسون بيكر أم تيبو كورتوا؟',
      en: 'Best 1v1 goalkeeper in world football: Alisson Becker’s patience or Courtois’ reach?',
    },
  },
  {
    id: 'gianluigi-buffon',
    slug: 'gianluigi-buffon',
    nameAr: 'جيانلويجي بوفون',
    nameEn: 'Gianluigi Buffon',
    positionCode: 'GK',
    positionGroup: 'GK',
    jerseyNumber: 1,
    sportsDbQuery: 'Gianluigi Buffon',
    wikiTitle: 'Gianluigi_Buffon',
    signatureVisual: 'sweeper_angle',
    amateurMistake: {
      ar: 'الصمت التام داخل المرمى وترك الدفاع يتفكك ثم انتظار التسديدة دون قراءة جسد المهاجم',
      en: 'Staying silent while your defenders lose runners, then reacting late without reading the striker’s hips',
      shortCalloutAr: 'صمت دفاعي وردة فعل متأخرة ❌',
      shortCalloutEn: 'SILENT GOALKEEPER ❌',
    },
    microSkills: [
      {
        ar: 'توجيه خط الدفاع بصوت واضح وحاسم قبل وصول الكرة للثلث الأخير بثوانٍ',
        en: 'Vocal defensive line organization calling out runners seconds before danger develops',
        shortAr: 'قيادة وتوجيه خط الدفاع مبكراً',
        shortEn: 'Vocal early line organization',
      },
      {
        ar: 'قراءة وضعية جسد وورك المهاجم لتوقع زاوية التسديد قبل انطلاق الكرة',
        en: 'Reading the striker’s plant foot and hip angle to anticipate the target corner early',
        shortAr: 'قراءة جسد المهاجم وتوقع الزاوية',
        shortEn: 'Reading striker’s body shape',
      },
      {
        ar: 'تمركز مثالي يغطي منتصف زاوية التصويب فيجعل التصديات الصعبة تبدو سهلة',
        en: 'Textbook angle bisecting making impossible saves look effortless',
        shortAr: 'تمركز مثالي يبسط التصدي',
        shortEn: 'Textbook shot-angle bisecting',
      },
    ],
    moveSequence: ['rest_defense_4man_wall', 'mid_block_compact_shift', 'central_channel_lock', 'goalkeeper_plus_one'],
    smallSidedTip: {
      ar: 'في كل مباراة حجز: أنت الوحيد الذي يرى الملعب كاملاً — وجّه مدافعيك بصوتك لمنع التسديدة قبل أن تصل لمرماك أصلاً.',
      en: 'In every Sunday League game: you’re the only one who sees the whole pitch — organize your defenders early to prevent shots.',
    },
    debateQuestion5050: {
      ar: 'الأهم لحارس المرمى: توجيه الدفاع ومنع الفرص مثل بوفون أم اللعب بالقدمين مثل نوير؟',
      en: 'More valuable in a goalkeeper: Buffon’s defensive organization & reading or Neuer’s ball-playing?',
    },
  },
];

export function getPlayerById(id: string): WorldClassPlayerDNA | undefined {
  return WORLD_CLASS_PLAYERS_DB.find((p) => p.id === id);
}

export function filterPlayers(
  group: 'ALL' | PlayerPositionGroup,
  searchQuery: string
): WorldClassPlayerDNA[] {
  const q = searchQuery.trim().toLowerCase();
  return WORLD_CLASS_PLAYERS_DB.filter((p) => {
    if (group !== 'ALL' && p.positionGroup !== group) return false;
    if (!q) return true;
    return (
      p.nameAr.toLowerCase().includes(q) ||
      p.nameEn.toLowerCase().includes(q) ||
      p.positionCode.toLowerCase().includes(q) ||
      String(p.jerseyNumber) === q ||
      p.microSkills.some((m) => m.ar.toLowerCase().includes(q) || m.en.toLowerCase().includes(q))
    );
  });
}

export function getSamePositionPeers(player: WorldClassPlayerDNA): WorldClassPlayerDNA[] {
  return WORLD_CLASS_PLAYERS_DB.filter(
    (p) => p.positionGroup === player.positionGroup && p.id !== player.id
  );
}
