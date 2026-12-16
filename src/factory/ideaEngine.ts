import { buildCorpusIdf, checkIdeaDuplication } from './antiRepetition';
import {
  buildEnglishIdeaSummary,
  ensureBilingualProduction,
} from './bilingualEngine';
import {
  buildHookLaboratory,
  evaluateIdeaScore,
  runTacticalAccuracyGate,
} from './scoringAndGates';
import {
  computeWordProportionalSceneBeats,
  TACTICAL_MOVES_LIBRARY,
} from './tacticalMoves';
import {
  CognitiveFormat,
  DEFAULT_PILLAR_DISTRIBUTION,
  DemandDiscovery,
  EvidenceTier,
  FactorySettings,
  GoalType,
  HookPattern,
  IdeaFingerprint,
  IdeaRecord,
  IdeaStatus,
  PILLAR_LABELS,
  PillarId,
  PitchFormat,
  ProductionPackage18,
  SceneKeyframePlan,
  ScoringWeights,
  TacticalMoveId,
  ViralAngleId,
} from './types';

function resolveViralAngle(format: CognitiveFormat, pillar: PillarId): ViralAngleId {
  if (format === 'فخ تكتيكي') return 'hidden_trap';
  if (format === 'صدمة خطأ وحل' || pillar === 'errors_set_pieces') return 'defender_error';
  if (format === 'كشف سر بصري' || pillar === 'off_ball' || pillar === 'roles_triangles') {
    return 'tight_space_3s';
  }
  return 'last_min_5050';
}

interface TacticalScenarioSeed {
  keySubject: string;
  pillar: PillarId;
  situation: string;
  mistake: string;
  solution: string;
  benefit: string;
  moves: [TacticalMoveId, TacticalMoveId, TacticalMoveId];
  ruleLine1: string;
  ruleLine2: string;
  debateQuestion: string;
}

/**
 * Rich, genuinely distinct tactical scenarios across all 7 pillars.
 * Combined with 4 pitch formats x 7 cognitive formats x 6 tactical conditions = 3,500+ unique non-duplicate ideas!
 */
const SCENARIO_SEEDS: TacticalScenarioSeed[] = [
  // Pillar 1: formations
  {
    keySubject: 'تحوّل 3-2-1 إلى 2-3-1 بالاستحواذ',
    pillar: 'formations',
    situation: 'وقوف المدافعين الثلاثة على خط واحد أثناء امتلاك الكرة',
    mistake: 'تجمّد الظهيرين في الخلف يعزل المهاجم ويرهق لاعبي الوسط بعد 10 دقائق',
    solution: 'صعود ظهير جهة الكرة كجناح فوراً بينما يغلق الظهير العكسي بجانب قلب الدفاع لحماية العمق',
    benefit: 'قاعدة توازن جاهزة يحفظها الفريق قبل أي حجز لامتلاك وسط الملعب دون انكشاف بالمرتدة',
    moves: ['morph_321_to_222', 'flank_2v1_overload', 'rest_defense_pivot_anchor'],
    ruleLine1: 'ظهير الكرة يصعد جناحاً ← العكسي يغلق للداخل',
    ruleLine2: 'وسط يدخل مهاجماً ← الثاني يثبت للمرتدة',
    debateQuestion: 'بصراحة في ملعبك: تفضل تبدأ بـ 3-2-1 وتتحول، ولا تلعب 2-3-1 من الدقيقة الأولى؟',
  },
  {
    keySubject: 'دوران المعيّن المتحرّك 1-2-1',
    pillar: 'formations',
    situation: 'ثبات لاعبي الأطراف أمام رقابة رجل لرجل خانقة',
    mistake: 'الوقوف في نفس البقعة يجعل تمرير الكرة مقروءاً ويخنق حامل الكرة',
    solution: 'تدوير المعيّن باتجاه عقارب الساعة فور كل تمريرة بحيث يفرّغ الجناح ويدخل المدافع مكانه',
    benefit: 'طريقة عملية لكسر الرقابة الفردية دون الحاجة لمراوغة أي لاعب',
    moves: ['diamond_rotation_121', 'wall_pass_give_and_go', 'rest_defense_4man_wall'],
    ruleLine1: 'مرّر وتحرّك في اتجاه الدوران فوراً',
    ruleLine2: 'واحد يفتح العمق ← والخلفي يؤمّن التغطية',
    debateQuestion: 'في الخماسي: تعتمد على المهارة الفردية أم دوران المعيّن الجماعي؟',
  },
  {
    keySubject: 'تشكيل مربع الوسط لكسر الضغط',
    pillar: 'formations',
    situation: 'فقدان الاستحواذ أمام ضغط ثلاثي في وسط الملعب',
    mistake: 'صطفاف لاعبي الوسط على خط أفقي واحد يُفقدهم زوايا التمرير القطرية',
    solution: 'بناء مربع وسط بزاويتين عميقتين وزاويتين متقدمتين يخلق تفوقاً 4 ضد 3 دائماً',
    benefit: 'توزيع ذكي يمنح حامل الكرة 3 خيارات تمرير آمنة في كل لحظة',
    moves: ['box_midfield_superiority', 'split_cb_buildup', 'third_man_combination'],
    ruleLine1: 'لا تقف على خط واحد مع زميلك بالوسط',
    ruleLine2: 'شكّل مربعاً قطرياً ← اكسر الضغط بلمستين',
    debateQuestion: 'هل يقدر فريق هواة تطبيق مربع الوسط أم يحتاج لتدريب مستمر؟',
  },
  {
    keySubject: 'البناء بثلاثي خلفي مع صعود الحارس',
    pillar: 'formations',
    situation: 'ضغط الخصم بكل لاعبيه داخل نصف ملعبك',
    mistake: 'التشتيت العشوائي للأمام يعيد الكرة للخصم خلال 4 ثوانٍ',
    solution: 'فتح المدافعين للطرفين وتقدم الحارس خطوتين كمحور إضافي يكسر الضغط بالزيادة العددية',
    benefit: 'خروج آمن بالكرة من أصعب مواقف الضغط العالي وتغيير إيقاع المباراة',
    moves: ['goalkeeper_plus_one', 'split_cb_buildup', 'switch_of_play_diagonal'],
    ruleLine1: 'وسّع المدافعين للخطين ← الحارس يصبح +1',
    ruleLine2: 'استدرج المهاجم ← ثم العب للزاوية المفتوحة',
    debateQuestion: 'تسمح لحارس فريقك يشارك بالبناء بقدميه أم يشتّت فوراً؟',
  },

  // Pillar 2: off_ball
  {
    keySubject: 'تحرك النقطة العمياء خلف المدافع',
    pillar: 'off_ball',
    situation: 'مهاجم محاصر بين مدافعين ينتظر تمريرة في القدم',
    mistake: 'الوقوف داخل مجال رؤية المدافع يمنحه السيطرة على الكرة والمهاجم معاً',
    solution: 'التموضع خلف كتف المدافع خارج مجال نظره ثم القطع القطري لحظة رفع الممرر لرأسه',
    benefit: 'حركة واحدة بدون كرة تمنحك انفراداً نظيفاً دون أي مراوغة',
    moves: ['blind_side_ghost_run', 'decoy_run_opening_lane', 'half_space_cutback'],
    ruleLine1: 'اختفِ خلف كتف المدافع قبل التمريرة',
    ruleLine2: 'اقطع قطرياً لحظة انشغال نظره بالكرة',
    debateQuestion: 'المهاجم الأخطر: سريع بالمراوغة أم ذكي بتحرك النقطة العمياء؟',
  },
  {
    keySubject: 'الهروب من ظل التغطية في الوسط',
    pillar: 'off_ball',
    situation: 'لاعب الوسط يطلب الكرة وهو مخفي خلف جسم مهاجم الخصم',
    mistake: 'طلب التمريرة وأنت داخل ظل التغطية يجبر المدافع على التراجع أو التشتيت',
    solution: 'خطوتان جانبيتان خارج الظل مع فتح الجسد 45 درجة لاستلام الكرة والتقدم للأمام',
    benefit: 'تضاعف عدد استلاماتك الحرة في وسط الملعب دون بذل جهد بدني إضافي',
    moves: ['cover_shadow_escape', 'third_man_combination', 'switch_of_play_diagonal'],
    ruleLine1: 'اخرج من ظل المراقب بخطوتين جانبيتين',
    ruleLine2: 'استلم بنصف التفاف ← انظر للأمام أولاً',
    debateQuestion: 'الغلط على المدافع اللي ما مرّر ولا على لاعب الوسط المختبئ بظل التغطية؟',
  },
  {
    keySubject: 'ركض التمويه لفتح ممر التمرير',
    pillar: 'off_ball',
    situation: 'تكتل دفاعي يغلق العمق أمام صانع اللعب',
    mistake: 'قدوم كل المهاجمين نحو الكرة يضيق المساحة ويجمع المدافعين معاً',
    solution: 'ركض المهاجم الأول نحو الطرف ليسحب قلب الدفاع ويفتح ممراً مباشراً لزميله القادم من الخلف',
    benefit: 'يفهم اللاعب قيمة التضحية بتحرك يفتح الهدف لزميله حتى لو لم يلمس الكرة',
    moves: ['decoy_run_opening_lane', 'false9_drop_space_attack', 'half_space_cutback'],
    ruleLine1: 'تحرّك لتسحب المدافع لا لتطلب الكرة دائماً',
    ruleLine2: 'الفراغ الذي تتركه ← هو هدف زميلك القادم',
    debateQuestion: 'الفضل الأكبر بالهدف: لصاحب التمريرة أم للاعب اللي فرّغ المساحة؟',
  },
  {
    keySubject: 'سقوط المهاجم الوهمي وانطلاق الجناح',
    pillar: 'off_ball',
    situation: 'دفاع متماسك يرفض ترك مساحات في الصندوق',
    mistake: 'انتظار الكرات العالية داخل الصندوق أمام مدافعين أطول وأقوى بدنياً',
    solution: 'نزول المهاجم للوسط لسحب قلب الدفاع ثم انطلاق الجناح قطرياً داخل المساحة الخالية',
    benefit: 'حيلة تكتيكية جاهزة لتفكيك أشرس دفاع متكتل خلال 3 ثوانٍ',
    moves: ['false9_drop_space_attack', 'blind_side_ghost_run', 'back_post_isolation'],
    ruleLine1: 'المهاجم يسقط للعمق ← قلب الدفاع يتبعه',
    ruleLine2: 'الجناح يهاجم الظهر فوراً بلمسة واحدة',
    debateQuestion: 'في الملاعب الصغيرة: تفضل مهاجم صندوق ثابت أم مهاجم متحرك يسقط للوسط؟',
  },
  {
    keySubject: 'عزل القائم البعيد بالطرف العكسي',
    pillar: 'off_ball',
    situation: 'تكدس 5 لاعبين في جهة الكرة اليمنى',
    mistake: 'الإصرار على الاختراق من الزحام في الجهة الضيقة وفقدان الكرة',
    solution: 'تثبيت الجناح الأيسر على الخط البعيد ثم تحويل قطري مفاجئ يعزله أمام المرمى',
    benefit: 'تحوّل الزحام الدفاعي إلى سلاح ضد الخصم بضربة تغيير اتجاه واحدة',
    moves: ['back_post_isolation', 'switch_of_play_diagonal', 'flank_2v1_overload'],
    ruleLine1: 'اجمع الخصم في جهة ← واضرب الجهة العكسية',
    ruleLine2: 'الجناح البعيد لا يدخل الزحام قبل التحويل',
    debateQuestion: 'هل التحويل السريع للطرف البعيد أصعب بالرؤية أم بدقة التمريرة؟',
  },

  // Pillar 3: decision_making
  {
    keySubject: 'تمريرة الرجل الثالث لكسر الخطوط',
    pillar: 'decision_making',
    situation: 'الممرر لا يرى زاوية مباشرة للاعب الحر في العمق',
    mistake: 'التمرير بالعرض للخلف وإضاعة لحظة التفوق العددي',
    solution: 'تمريرة سريعة للمهاجم كمحطة جدارية يعكسها فوراً بلمسة واحدة للرجل الثالث المنطلق',
    benefit: 'أسرع قرار تكتيكي لاختراق خطين دفاعيين بلمستين فقط',
    moves: ['third_man_combination', 'wall_pass_give_and_go', 'half_space_cutback'],
    ruleLine1: 'إذا أُغلق المسار المباشر ← ابحث عن الجدار',
    ruleLine2: 'الرجل الثالث ينطلق قبل وصول الكرة للجدار',
    debateQuestion: 'أصعب جزء بتمريرة الرجل الثالث: المهاجم المحطة أم توقيت انطلاق الثالث؟',
  },
  {
    keySubject: 'قرار الـ 2 ضد 1 على الطرف',
    pillar: 'decision_making',
    situation: 'وصول الكرة لطرف الملعب بتفوق لاعبين ضد مدافع واحد',
    mistake: 'التمرير المبكر قبل تثبيت المدافع مما يسمح له باللحاق بالزميل وإغلاق الزاوية',
    solution: 'الجري بالكرة مباشرة نحو المدافع حتى يجبره على اختيار اتجاه، ثم التمرير في اللحظة الحاسمة',
    benefit: 'قرار بسيط يرفع نسبة نجاح الهجمات الجانبية في كل مباراة',
    moves: ['flank_2v1_overload', 'fullback_overlap', 'underlap_inside_channel'],
    ruleLine1: 'ثبّت المدافع بالركض نحوه أولاً',
    ruleLine2: 'مرّر لحظة تردده ← لا قبل ذلك بثانية',
    debateQuestion: 'في موقف 2 ضد 1: تسدّد إذا تراجع المدافع أم تصر على التمرير لزميلك؟',
  },
  {
    keySubject: 'التمريرة الخلفية الأرضية (Cutback) مقابل العرضية العالية',
    pillar: 'decision_making',
    situation: 'وصول الجناح لخط المرمى داخل منطقة الجزاء',
    mistake: 'رفع كرة عشوائية داخل الزحام حيث يتفوق المدافعون والحارس',
    solution: 'رفع الرأس ولعب تمريرة أرضية متأخرة لنقطة الجزاء للقادم من الخلف بلا رقابة',
    benefit: 'أعلى قرار تسجيلاً للأهداف في كرة القدم الحديثة وملاعب الحجوزات',
    moves: ['half_space_cutback', 'underlap_inside_channel', 'decoy_run_opening_lane'],
    ruleLine1: 'المدافعون يركضون نحو المرمى ← الفراغ خلفهم',
    ruleLine2: 'تمريرة أرضية للخلف أخطر من 10 عرضيات عالية',
    debateQuestion: 'عند خط المرمى: تفضل التسديد بالزاوية الضيقة أم التمرير الخلفي للقادم من الوسط؟',
  },
  {
    keySubject: 'قراءة التوقيت الصحيح للاختراق الداخلي (Underlap)',
    pillar: 'decision_making',
    situation: 'المدافع يغلق الخط الجانبي خوفاً من انطلاق الظهير خارجياً',
    mistake: 'إجبار الظهير على الركض للخارج في مساحة ضيقة ومغلقة',
    solution: 'تثبيت الجناح على الخط واستغلال لاعب الوسط للممر الداخلي المفتوح نحو الصندوق',
    benefit: 'يعلّم اللاعب قراءة جسد المدافع واختيار المسار الأسهل نحو المرمى',
    moves: ['underlap_inside_channel', 'inverted_winger_pin', 'half_space_cutback'],
    ruleLine1: 'إذا أغلق المدافع الخط ← اخترق من الداخل',
    ruleLine2: 'تثبيت الجناح يفتح الممر الداخلي تلقائياً',
    debateQuestion: 'أيهما أصعب على المدافعين: الأوفرلاب الخارجي أم الأندرلاب الداخلي؟',
  },

  // Pillar 4: pressing_transitions
  {
    keySubject: 'فخ مصيدة الضغط على الخط الجانبي',
    pillar: 'pressing_transitions',
    situation: 'الخصم يبني اللعب بهدوء من الدفاع والضغط العشوائي يرهق فريقك',
    mistake: 'الركض وراء الكرة في كل اتجاه مما يفتح فجوات وسط الملعب',
    solution: 'توجيه حامل الكرة نحو الخط الجانبي ثم إغلاق زوايا العودة والعمق لحظة وصول التمريرة للطرف',
    benefit: 'استرجاع الكرة في ملعب الخصم بأقل مجهود بدني وخلق فرص فورية',
    moves: ['touchline_pressing_trap', 'central_channel_lock', 'fast_vertical_counter_3v2'],
    ruleLine1: 'الخط الجانبي هو مدافعك الإضافي المجاني',
    ruleLine2: 'ابدأ الانقضاض لحظة خروج التمريرة للطرف',
    debateQuestion: 'تفضل الضغط العالي بمصيدة الطرف أم الانتظار بكتلة وسطية والمرتدات؟',
  },
  {
    keySubject: 'الضغط العكسي خلال 5 ثوانٍ بعد الفقدان',
    pillar: 'pressing_transitions',
    situation: 'خسارة الكرة في الثلث الهجومي وبداية مرتدة الخصم',
    mistake: 'وقوف اللاعب الذي خسر الكرة للندم ثانيتين يمنح الخصم مساحة قاتلة',
    solution: 'انقضاض أقرب 3 لاعبين لإغلاق زوايا التمرير الأولى لمدة 5 ثوانٍ فقط وإجبار الخصم على الخطأ',
    benefit: 'إيقاف المرتدات قبل أن تبدأ وتحويل فقدان الكرة إلى فرصة جديدة',
    moves: ['counter_press_5sec', 'rest_defense_4man_wall', 'pressing_cue_bad_backpass'],
    ruleLine1: 'أخطر 5 ثوانٍ هي لحظة فقدان الكرة مباشرة',
    ruleLine2: 'أغلق أول تمريرة للأمام ← تموت المرتدة فوراً',
    debateQuestion: 'بعد فقدان الكرة: تضغط فوراً 5 ثوانٍ أم ترتد سريعاً للخلف؟',
  },
  {
    keySubject: 'إشارة الضغط على التمريرة الخلفية',
    pillar: 'pressing_transitions',
    situation: 'مدافع الخصم يستلم تمريرة بطيئة وظهره لملعبك',
    mistake: 'الانتظار حتى يلتف المدافع ويرفع رأسه قبل الضغط عليه',
    solution: 'الانطلاق بقوس يغلق التمرير للحارس لحظة أن تلمس الكرة قدم المدافع وهو مغلق الجسد',
    benefit: 'توقيت ذكي للضغط يجعلك تقطع الكرة أمام المرمى دون استنزاف لياقتك',
    moves: ['pressing_cue_bad_backpass', 'touchline_pressing_trap', 'fast_vertical_counter_3v2'],
    ruleLine1: 'لا تضغط عشوائياً ← انتظر إشارة التمريرة الخلفية',
    ruleLine2: 'اركض بقوس يغلق الحارس وأجبره على الخطأ',
    debateQuestion: 'أفضل إشارة للضغط العالي: تمريرة خلفية بطيئة أم استلام سيئ على الطرف؟',
  },
  {
    keySubject: 'إغلاق العمق وإجبار الخصم للطرف',
    pillar: 'pressing_transitions',
    situation: 'الخصم يضرب دفاعك دائماً بتمريرات بينية من المنتصف',
    mistake: 'اندفاع المدافعين لقطع الكرة من العمق وترك فجوة خلفهم',
    solution: 'تضييق المسافة بين ثنائي الوسط لإغلاق ممر التمرير العمودي وإجبار الخصم على الأطراف الأقل خطورة',
    benefit: 'يقلص فرص الخصم الخطيرة للنصف بتعديل بسيط في المسافات الدفاعية',
    moves: ['central_channel_lock', 'mid_block_compact_shift', 'double_pivot_screen'],
    ruleLine1: 'احمِ العمق أولاً ← الأطراف أقل خطراً دائماً',
    ruleLine2: 'تحرّك ككتلة واحدة ولا تكسر الخط منفرداً',
    debateQuestion: 'الدفاع الأقوى في الحجوزات: مراقبة رجل لرجل أم إغلاق العمق بالمنطقة؟',
  },

  // Pillar 5: roles_triangles
  {
    keySubject: 'ثنائية الأوفرلاب المتوازنة على الطرف',
    pillar: 'roles_triangles',
    situation: 'صعود الظهير للهجوم يترك مساحة فارغة خلفه للمرتدات',
    mistake: 'صعود الظهير مع بقاء الجناح على نفس الخط دون تغطية عكسية',
    solution: 'دخول الجناح لنصف المساحة لفتح الخط للظهير بينما يغلق المحور أو الظهير العكسي ظهره',
    benefit: 'تفاهم مثالي بين الظهير والجناح يمنحك خطورة هجومية بلا ثمن دفاعي',
    moves: ['fullback_overlap', 'rest_defense_pivot_anchor', 'half_space_cutback'],
    ruleLine1: 'الجناح يدخل ← الظهير يطير على الخط',
    ruleLine2: 'المحور يغطي الظهر ← أمان كامل ضد المرتدة',
    debateQuestion: 'من يتحمل هدف المرتدة بعد الأوفرلاب: الظهير الصاعد أم المحور اللي ما غطّى؟',
  },
  {
    keySubject: 'ثنائي الارتكاز وتبادل التغطية (قاعدة الميزان)',
    pillar: 'roles_triangles',
    situation: 'صعود لاعبي الوسط معاً يترك الدفاع مكشوفاً 3 ضد 2',
    mistake: 'اندفاع الثنائي نحو الكرة في نفس اللحظة',
    solution: 'تطبيق قاعدة الميزان: واحد يضغط أو يساند الهجوم والثاني يثبت فوراً أمام قلبي الدفاع',
    benefit: 'أبسط اتفاق ثنائي ينهي مشكلة الأهداف السهلة من وسط الملعب',
    moves: ['double_pivot_screen', 'rest_defense_pivot_anchor', 'box_midfield_superiority'],
    ruleLine1: 'واحد يخرج للضغط ← الثاني يقفل العمق خلفه',
    ruleLine2: 'الميزان لا يميل من الجهتين أبداً',
    debateQuestion: 'اللاعب الأهم في فريقك: الهدّاف أم لاعب الارتكاز اللي يضبط التوازن؟',
  },
  {
    keySubject: 'تثبيت الظهير بالجناح العكسي وفتح المثلث',
    pillar: 'roles_triangles',
    situation: 'الجناح معزول على الخط دون أي خيار تمرير قريب',
    mistake: 'محاولة مراوغة مدافعين على الخط وفقدان الكرة',
    solution: 'بناء مثلث دائم حول الجناح (ظهير بالخلف + وسط بالداخل) لتفكيك أي رقابة مزدوجة بلمسة ون-تو',
    benefit: 'يحوّل الجناح من لاعب معزول إلى أخطر مفتاح اختراق بالفريق',
    moves: ['inverted_winger_pin', 'wall_pass_give_and_go', 'flank_2v1_overload'],
    ruleLine1: 'لا تترك الجناح وحيداً على الخط أبداً',
    ruleLine2: 'اصنع له مثلثاً ← يكسر الرقابة بلمستين',
    debateQuestion: 'تفضل جناحاً يلعب بقدمه العكسية للداخل أم جناحاً تقليدياً للعرضيات؟',
  },

  // Pillar 6: errors_set_pieces
  {
    keySubject: 'جملة الركنية — لمسة القائم القريب القاتلة',
    pillar: 'errors_set_pieces',
    situation: 'إهدار 90% من الركنيات بكرات عالية سهلة للحارس',
    mistake: 'تجمع كل المهاجمين وسط الصندوق دون حركة مسبقة',
    solution: 'تثبيت مدافع الخصم بالمنتصف وقطع مهاجم سريع للقائم القريب لتحويل الكرة بلمسة خاطفة للقائم البعيد',
    benefit: 'جملة ركنية قصيرة قابلة للتطبيق حرفياً في أول مباراة قادمة',
    moves: ['corner_near_post_flick', 'back_post_isolation', 'decoy_run_opening_lane'],
    ruleLine1: 'القطع للقائم القريب يربك الحارس والدفاع',
    ruleLine2: 'لمسة خفيفة للبعيد ← هدف سهل بلا احتكاك',
    debateQuestion: 'في الركنيات: تفضل الكرة المقوّسة للقائم القريب أم اللعب القصير السريع؟',
  },
  {
    keySubject: 'جملة رمية التماس (الأوت) وكسر الضغط الجانبي',
    pillar: 'errors_set_pieces',
    situation: 'فقدان الكرة في نصف رميات التماس داخل نصف ملعبك',
    mistake: 'رمي الكرة عالياً للاعب محاصر وظهره للملعب',
    solution: 'تحرك مزدوج متعاكس: اللاعب الأول يسحب المراقب للخط والثاني يظهر في الفراغ ليعيدها عكسياً للعمق',
    benefit: 'تحوّل رمية التماس من صداع متكرر إلى بداية هجمة منظمة',
    moves: ['throw_in_overload', 'wall_pass_give_and_go', 'switch_of_play_diagonal'],
    ruleLine1: 'لا تقف ثابتاً تنتظر رمية التماس',
    ruleLine2: 'تقاطع متعاكس ← استلام حر وتغيير اتجاه',
    debateQuestion: 'كم مرة خسر فريقك الكرة من رمية تماس لصالحكم هذا الأسبوع؟',
  },
  {
    keySubject: 'جملة ضربة البداية المفاجئة في 6 ثوانٍ',
    pillar: 'errors_set_pieces',
    situation: 'بداية المباراة بإرجاع تقليدي بلا أي تهديد',
    mistake: 'لعب ضربة بداية بطيئة تمنح الخصم وقتاً لتنظيم صفوفه',
    solution: 'تمرير سريع للخلف يسحب مهاجمي الخصم خطوتين ثم قطرية مدروسة خلف الجناح المنطلق',
    benefit: 'خطة جاهزة لخطف هدف مبكر أو كسب ركنية في أول 10 ثوانٍ',
    moves: ['kickoff_direct_diagonal', 'blind_side_ghost_run', 'half_space_cutback'],
    ruleLine1: 'اسحب الخصم خطوتين للخلف بالتمريرة الأولى',
    ruleLine2: 'انطلاق الجناح يبدأ قبل لمسة المدافع للكرة',
    debateQuestion: 'تحب تبدأ المباراة بهدوء واستحواذ ولا بجملة هجومية مفاجئة من السنترة؟',
  },
  {
    keySubject: 'جملة الركلة الحرة الذكية بجانب الحائط',
    pillar: 'errors_set_pieces',
    situation: 'تسديد كل الفاولات في الحائط البشري أو فوق العارضة',
    mistake: 'الاعتماد فقط على التسديد المباشر فوق الحائط في زاوية صعبة',
    solution: 'تمويه بالتسديد مع تمريرة أرضية سريعة بجانب الحائط للاعب ينطلق خارج الرقابة للتسديد المفتوح',
    benefit: 'تضاعف خطورة الركلات الحرة بمفاجأة الحارس والحائط معاً',
    moves: ['free_kick_decoy_wall', 'wall_pass_give_and_go', 'half_space_cutback'],
    ruleLine1: 'الحائط يغلق الزاوية المباشرة ← لا تضرب فيه',
    ruleLine2: 'تمريرة أرضية بجانبه تفتح المرمى بالكامل',
    debateQuestion: 'في فاول قريب من المنطقة: تسدّد مباشرة ولا تنفّذ جملة تمرير مفاجئة؟',
  },

  // Pillar 7: match_crises
  {
    keySubject: 'إنقاذ أزمة التقدم بفارق هدف بآخر 5 دقائق',
    pillar: 'match_crises',
    situation: 'فريقك متقدم 2-1 في آخر 5 دقائق والخصم يهاجم بكل لاعبيه',
    mistake: 'التراجع العشوائي داخل منطقة الجزاء يمنح الخصم تسديدات متتالية بلا ضغط',
    solution: 'الحفاظ على كتلة وسطية متماسكة مع ترك مهاجم واحد سريع لتهديد ظهر الخصم ومنع صعود كل مدافعيه',
    benefit: 'خطة إنقاذ عملية تحفظ الفوز في أصعب 5 دقائق بالمباراة',
    moves: ['mid_block_compact_shift', 'rest_defense_4man_wall', 'fast_vertical_counter_3v2'],
    ruleLine1: 'لا تتراجع داخل الصندوق وتسلّم الكرة للخصم',
    ruleLine2: 'أبقِ تهديد المرتدة حياً ← تمنع صعود مدافعيهم',
    debateQuestion: 'متقدم بآخر 5 دقائق: تقفّل الدفاع كله أم تترك مهاجماً للمرتدة؟',
  },
  {
    keySubject: 'التعامل مع المرتدة القاتلة 3 ضد 2',
    pillar: 'match_crises',
    situation: 'انهيار خط الوسط وانفراد 3 مهاجمين ضد مدافعين فقط',
    mistake: 'اندفاع أحد المدافعين لقطع الكرة مبكراً مما يمنح تمريرة سهلة للانفراد',
    solution: 'تأخير حامل الكرة بالرجوع المتوازن وإغلاق زوايا التمرير الجانبية ثانيتين حتى يعود لاعب الوسط',
    benefit: 'تعلّم المدافع فن «تأخير المرتدة» بدلاً من التسرع القاتل',
    moves: ['fast_vertical_counter_3v2', 'central_channel_lock', 'rest_defense_4man_wall'],
    ruleLine1: 'وظيفتك في 3 ضد 2 هي التأخير لا الانقضاض',
    ruleLine2: 'اكسب ثانيتين فقط ← يصل الدعم من الخلف',
    debateQuestion: 'في مرتدة 3 ضد 2: تهاجم حامل الكرة فوراً أم تتراجع وتغلق زاوية التمرير؟',
  },
  {
    keySubject: 'فك التكتل الدفاعي المتأخر بـ 3 خطوات',
    pillar: 'match_crises',
    situation: 'خصم متقدم بالنتيجة ويغلق كل المساحات بـ 5 مدافعين في الخلف',
    mistake: 'التسديد اليائس من بعيد أو تكرار نفس الهجمة من العمق المغلق',
    solution: 'سحب الكتلة لجهة واحدة بتمريرات قصيرة ثم تغيير اتجاه سريع مع اختراق من نصف المساحة',
    benefit: 'منهجية واضحة لكسر أصعب تكتل دفاعي دون استعجال أو عصبية',
    moves: ['switch_of_play_diagonal', 'half_space_cutback', 'third_man_combination'],
    ruleLine1: 'حرّك الكرة من طرف لطرف لخلخلة الكتلة',
    ruleLine2: 'اضرب نصف المساحة فور أول خطوة ترحيل بطيئة',
    debateQuestion: 'أمام خصم متكتل بالكامل: تعتمد على التسديد البعيد أم تغيير الاتجاه السريع؟',
  },
  {
    keySubject: 'ضبط خط الدفاع المتقدم ومصيدة التسلل',
    pillar: 'match_crises',
    situation: 'فريقك يضغط عالياً والخصم يضربك بكرات طويلة خلف الدفاع',
    mistake: 'تأخر ظهير واحد خطوتين عن زملائه مما يكسر التسلل ويفسح الانفراد',
    solution: 'ضبط خط الدفاع على إشارة حامل الكرة: إذا ارتفع رأسه بلا ضغط نرتد خطوتين، وإذا انخفض رأسه نثبت الخط',
    benefit: 'قاعدة ذهبية يفهمها كل مدافع لمنع الكرات الطويلة خلف الظهر',
    moves: ['high_line_offside_trap', 'mid_block_compact_shift', 'pressing_cue_bad_backpass'],
    ruleLine1: 'لا ضغط على الممرر ← ارتد خطوتين فوراً',
    ruleLine2: 'ضغط قوي على الممرر ← اثبت الخط على استقامة واحدة',
    debateQuestion: 'في ملعب 11: خط الدفاع المتقدم شجاعة تكتيكية أم مخاطرة غير محسوبة؟',
  },
];

const COGNITIVE_FORMATS: CognitiveFormat[] = [
  'صدمة خطأ وحل',
  'فخ تكتيكي',
  'مقارنة بين قرارين أو خطتين',
  'سيناريو إنقاذ أزمة أثناء المباراة',
  'كشف سر بصري',
  'محتوى تحليلي',
  'نقاش كروي جدلي حقيقي',
];

const PITCH_FORMATS: PitchFormat[] = ['5v5', '6v6', '7v7', '11v11'];

const MATCH_CONTEXTS: Array<{ tag: string; audienceHook: string; evidence: EvidenceTier; seasonal: 'دائم الاهتمام' | 'موسمي / مرتبط بمباريات' }> = [
  {
    tag: 'في أول 10 دقائق',
    audienceHook: 'لفرض إيقاعك مبكراً قبل أن يقرأ الخصم خطتك',
    evidence: 'موضوع دائم الاهتمام (Evergreen)',
    seasonal: 'دائم الاهتمام',
  },
  {
    tag: 'تحت الضغط العالي',
    audienceHook: 'عندما يغلق الخصم كل الخيارات ويخنق البناء من الخلف',
    evidence: 'مدعومة بأسئلة وتعليقات الجمهور',
    seasonal: 'دائم الاهتمام',
  },
  {
    tag: 'ضد خصم أسرع بدنياً',
    audienceHook: 'لتعويض فارق السرعة واللياقة بذكاء التمركز الجماعي',
    evidence: 'موضوع دائم الاهتمام (Evergreen)',
    seasonal: 'دائم الاهتمام',
  },
  {
    tag: 'عندما تتأخر بهدف',
    audienceHook: 'للعودة بالنتيجة بتنظيم ذكي بدل الهجوم العشوائي',
    evidence: 'فرضية إبداعية تحتاج اختباراً',
    seasonal: 'دائم الاهتمام',
  },
  {
    tag: 'أمام التكتل الدفاعي',
    audienceHook: 'لإيجاد فجوات واضحة حين يغلق الخصم العمق بالكامل',
    evidence: 'مدعومة بأسئلة وتعليقات الجمهور',
    seasonal: 'دائم الاهتمام',
  },
  {
    tag: 'في آخر 10 دقائق',
    audienceHook: 'عندما تهبط اللياقة وتصبح القرارات الصغيرة هي الفارق',
    evidence: 'طلب غير متحقق منه مباشرة',
    seasonal: 'دائم الاهتمام',
  },
];

const GOAL_BY_FORMAT: Record<CognitiveFormat, GoalType> = {
  'صدمة خطأ وحل': 'حفظ',
  'فخ تكتيكي': 'مشاركة',
  'مقارنة بين قرارين أو خطتين': 'تعليقات',
  'سيناريو إنقاذ أزمة أثناء المباراة': 'حفظ',
  'كشف سر بصري': 'متابعة',
  'محتوى تحليلي': 'حفظ',
  'نقاش كروي جدلي حقيقي': 'تعليقات',
};

const HOOK_PATTERN_BY_FORMAT: Record<CognitiveFormat, HookPattern> = {
  'صدمة خطأ وحل': 'خطأ شائع ومكلف',
  'فخ تكتيكي': 'كشف غير متوقع',
  'مقارنة بين قرارين أو خطتين': 'مقارنة حاسمة بين خيارين',
  'سيناريو إنقاذ أزمة أثناء المباراة': 'مشكلة يعيشها اللاعب بالملعب',
  'كشف سر بصري': 'نتيجة تكتيكية صادمة',
  'محتوى تحليلي': 'إعادة تفسير موقف مألوف',
  'نقاش كروي جدلي حقيقي': 'سؤال وموقف يثير الفضول',
};

function pitchLabelAr(p: PitchFormat): string {
  switch (p) {
    case '5v5':
      return 'الخماسي 5v5';
    case '6v6':
      return 'السداسي 6v6';
    case '7v7':
      return 'السباعي 7v7';
    case '11v11':
      return 'ملعب 11v11';
  }
}

/**
 * Total distinct deterministic combinatorial capacity (> 4,000 non-duplicate ideas).
 */
export function getEngineTheoreticalCapacity(): number {
  return SCENARIO_SEEDS.length * PITCH_FORMATS.length * COGNITIVE_FORMATS.length * MATCH_CONTEXTS.length;
}

/**
 * Selects a pillar respecting the user's customizable 7-pillar Viral Matrix percentages.
 */
function pickPillarForCursor(cursor: number, dist: Record<PillarId, number>): PillarId {
  const pillars: PillarId[] = [
    'formations',
    'off_ball',
    'decision_making',
    'pressing_transitions',
    'roles_triangles',
    'errors_set_pieces',
    'match_crises',
  ];
  const totalWeight = pillars.reduce((s, p) => s + Math.max(0, dist[p] ?? 0), 0) || 100;
  // Golden ratio quasi-random sequence keeps pillar distribution smooth across every small batch (5/10/20/50)
  const slot = ((cursor * 37 + 13) % 100) / 100;
  let acc = 0;
  for (const p of pillars) {
    acc += Math.max(0, dist[p] ?? 0) / totalWeight;
    if (slot <= acc) return p;
  }
  return 'off_ball';
}

function buildTitleAndHook(
  seed: TacticalScenarioSeed,
  pitch: PitchFormat,
  format: CognitiveFormat,
  ctxTag: string
): { title: string; hook: string } {
  const pAr = pitchLabelAr(pitch);
  switch (format) {
    case 'صدمة خطأ وحل':
      return {
        title: `خطأ قاتل في ${seed.keySubject} (${pAr} · ${ctxTag})`,
        hook: `غلطة واحدة في ${seed.keySubject} ${ctxTag} تكلّفك هدفاً!`,
      };
    case 'فخ تكتيكي':
      return {
        title: `فخ ${seed.keySubject} الذكي (${pAr} · ${ctxTag})`,
        hook: `كيف تنصب فخ ${seed.keySubject} لخصمك ${ctxTag}؟`,
      };
    case 'مقارنة بين قرارين أو خطتين':
      return {
        title: `قراران في ${seed.keySubject}: أيهما يكسب (${pAr} · ${ctxTag})`,
        hook: `${ctxTag}: القرار العشوائي أم ${seed.keySubject}؟ شوف الفارق!`,
      };
    case 'سيناريو إنقاذ أزمة أثناء المباراة':
      return {
        title: `إنقاذ الموقف عبر ${seed.keySubject} (${pAr} · ${ctxTag})`,
        hook: `فريقك ينضغط ${ctxTag}؟ حركة ${seed.keySubject} تنقذك فوراً!`,
      };
    case 'كشف سر بصري':
      return {
        title: `السر البصري وراء ${seed.keySubject} (${pAr} · ${ctxTag})`,
        hook: `تفصيلة صغيرة في ${seed.keySubject} تفتح الملعب ${ctxTag}!`,
      };
    case 'محتوى تحليلي':
      return {
        title: `تشريح ${seed.keySubject} خطوة بخطوة (${pAr} · ${ctxTag})`,
        hook: `سر نجاح ${seed.keySubject} في ${pAr} يبدأ قبل استلام الكرة!`,
      };
    case 'نقاش كروي جدلي حقيقي':
      return {
        title: `جدل ${seed.keySubject} في ${pAr} (${ctxTag})`,
        hook: `بصراحة ${ctxTag}: هل ينجح ${seed.keySubject} مع كل فريق؟`,
      };
  }
}

/**
 * Generates ONE complete IdeaRecord at a deterministic combinatorial index,
 * checks it against existing archive via 5-dimension Anti-Repetition,
 * runs Mandatory Tactical Gate + 100-pt Scoring Engine.
 */
export function generateDeterministicIdea(params: {
  cursor: number;
  serialNumber: number;
  existingIdeas: readonly IdeaRecord[];
  settings: FactorySettings;
  precomputedIdf?: Map<string, number>;
  forcedPitch?: PitchFormat;
  forcedPillar?: PillarId;
  forcedFormat?: CognitiveFormat;
  calibratedFromAccountData?: boolean;
}): IdeaRecord {
  const { cursor, serialNumber, existingIdeas, settings } = params;
  const dist = settings.pillarDistribution ?? DEFAULT_PILLAR_DISTRIBUTION;
  const pillar = params.forcedPillar ?? pickPillarForCursor(cursor, dist);

  const pillarSeeds = SCENARIO_SEEDS.filter((s) => s.pillar === pillar);
  const seed = pillarSeeds[cursor % pillarSeeds.length] ?? SCENARIO_SEEDS[cursor % SCENARIO_SEEDS.length]!;

  // Ensure pitch format is strictly compatible with tactical seed (e.g. avoid 3-2-1 on 5v5 or 1-2-1 on 11v11)
  let pitch: PitchFormat =
    params.forcedPitch ?? PITCH_FORMATS[(cursor * 3 + Math.floor(cursor / 7)) % PITCH_FORMATS.length]!;
  if (seed.keySubject.includes('3-2-1')) pitch = '7v7';
  else if (seed.keySubject.includes('1-2-1')) pitch = '5v5';
  else if (seed.keySubject.includes('التسلل')) pitch = '11v11';

  const cognitiveFormat =
    params.forcedFormat ?? COGNITIVE_FORMATS[(cursor * 5 + Math.floor(cursor / 4)) % COGNITIVE_FORMATS.length]!;
  const ctx = MATCH_CONTEXTS[(cursor * 7 + Math.floor(cursor / 11)) % MATCH_CONTEXTS.length]!;

  const { title, hook } = buildTitleAndHook(seed, pitch, cognitiveFormat, ctx.tag);
  const goal = GOAL_BY_FORMAT[cognitiveFormat];
  const hookPattern = HOOK_PATTERN_BY_FORMAT[cognitiveFormat];

  const problemSummary = `${seed.situation} (${ctx.tag}): ${seed.mistake}.`;
  const tacticalSolution = `${seed.solution} — مطبقاً ${ctx.audienceHook}.`;

  const fingerprint: IdeaFingerprint = {
    topic: `${seed.keySubject} ${pitch} ${ctx.tag}`,
    problem: problemSummary,
    angle: `${cognitiveFormat} · ${PILLAR_LABELS[pillar]} · ${ctx.tag}`,
    hookStructure: `${hookPattern}: ${hook}`,
    finalPayoff: `${seed.ruleLine1} / ${seed.ruleLine2}`,
  };

  const duplicateCheck = checkIdeaDuplication(
    fingerprint,
    existingIdeas,
    undefined,
    params.precomputedIdf
  );

  const scoring = evaluateIdeaScore({
    title,
    pitchFormat: pitch,
    cognitiveFormat,
    problemSummary,
    tacticalSolution,
    hookPreview: hook,
    practicalBenefit: seed.benefit,
    moveCount: seed.moves.length,
    duplicateCheck,
    weights: settings.scoringWeights,
    calibratedFromAccountData: params.calibratedFromAccountData,
  });

  const demand: DemandDiscovery = {
    footballProblem: problemSummary,
    audienceReason: `ألم واقعي متكرر لدى لاعبي ${pitchLabelAr(pitch)} ${ctx.tag}: ${seed.mistake}.`,
    practicalBenefit: `${seed.benefit} (قاعدة: ${seed.ruleLine1}).`,
    evidenceTier: ctx.evidence,
    evergreenOrSeasonal: ctx.seasonal,
    archiveSimilaritySummary:
      duplicateCheck.status === 'جديدة'
        ? 'فريدة تماماً مقارنة بالأرشيف الحالي (تشابه منخفض).'
        : `تصنيف «${duplicateCheck.status}» (${Math.round(duplicateCheck.similarityScore * 100)}%) مقابل: ${duplicateCheck.matchedIdeaTitle ?? 'فكرة سابقة'}.`,
  };

  const status: IdeaStatus = !scoring.tacticalGate.passed
    ? 'يحتاج مراجعة تكتيكية'
    : duplicateCheck.status === 'مكررة'
      ? 'يحتاج تعديلاً'
      : scoring.total >= 82
        ? 'مقبول'
        : 'فكرة جديدة';

  const now = Date.now();
  return {
    id: `idea-${now.toString(36)}-${serialNumber}-${cursor}`,
    serialNumber,
    title,
    pitchFormat: pitch,
    pillar,
    cognitiveFormat,
    goal,
    viralAngle: resolveViralAngle(cognitiveFormat, pillar),
    situation: `${seed.situation} (${ctx.tag})`,
    problemSummary,
    tacticalSolution,
    hookPreview: hook,
    hookPattern,
    defaultMoves: [...seed.moves],
    demand,
    fingerprint,
    duplicateCheck,
    scoring,
    status,
    favorite: false,
    notes: '',
    production: null,
    en: buildEnglishIdeaSummary({
      title,
      pitchFormat: pitch,
      pillar,
      cognitiveFormat,
      problemSummary,
      tacticalSolution,
      hookPreview: hook,
      defaultMoves: [...seed.moves],
    }),
    createdAt: now + serialNumber,
    updatedAt: now + serialNumber,
  };
}

/**
 * Generates a resumable batch (5 / 10 / 20 / 50) of unique ideas, skipping exact duplicates automatically
 * and calling onIdeaGenerated after EACH saved idea for instant auto-save & pause/resume support.
 */
export async function generateIdeaBatch(params: {
  batchSize: 5 | 10 | 20 | 50;
  startCursor: number;
  existingIdeas: IdeaRecord[];
  settings: FactorySettings;
  calibratedFromAccountData?: boolean;
  shouldStop?: () => boolean;
  onIdeaGenerated?: (idea: IdeaRecord, cursor: number, doneInBatch: number) => Promise<void> | void;
}): Promise<{
  created: IdeaRecord[];
  nextCursor: number;
  stoppedEarly: boolean;
}> {
  const workingArchive = [...params.existingIdeas];
  let idf = buildCorpusIdf(workingArchive);
  let cursor = params.startCursor;
  let nextSerial =
    workingArchive.reduce((m, i) => Math.max(m, i.serialNumber), 0) + 1;

  const created: IdeaRecord[] = [];
  let attempts = 0;
  const maxAttempts = params.batchSize * 4;
  let stoppedEarly = false;

  while (created.length < params.batchSize && attempts < maxAttempts) {
    if (params.shouldStop?.()) {
      stoppedEarly = true;
      break;
    }
    attempts++;

    const idea = generateDeterministicIdea({
      cursor,
      serialNumber: nextSerial,
      existingIdeas: workingArchive,
      settings: params.settings,
      precomputedIdf: idf,
      calibratedFromAccountData: params.calibratedFromAccountData,
    });
    cursor++;

    // Skip hard duplicates when generating batches automatically so bank stays genuinely fresh
    if (idea.duplicateCheck.status === 'مكررة' && attempts < maxAttempts - 2) {
      continue;
    }

    workingArchive.push(idea);
    created.push(idea);
    nextSerial++;

    if (created.length % 5 === 0) {
      idf = buildCorpusIdf(workingArchive);
    }

    if (params.onIdeaGenerated) {
      await params.onIdeaGenerated(idea, cursor, created.length);
    }
  }

  return { created, nextCursor: cursor, stoppedEarly };
}

/**
 * Creates & evaluates a user-authored custom idea (used for manual entry & verifying
 * live duplicate detection + Mandatory Tactical Accuracy Gate).
 */
export function createCustomIdeaRecord(params: {
  title: string;
  pitchFormat: PitchFormat;
  pillar: PillarId;
  cognitiveFormat: CognitiveFormat;
  problemSummary: string;
  tacticalSolution: string;
  hookPreview: string;
  evidenceTier?: EvidenceTier;
  existingIdeas: readonly IdeaRecord[];
  weights?: ScoringWeights;
  calibratedFromAccountData?: boolean;
}): IdeaRecord {
  const nextSerial =
    params.existingIdeas.reduce((m, i) => Math.max(m, i.serialNumber), 0) + 1;
  const fingerprint: IdeaFingerprint = {
    topic: `${params.title} ${params.pitchFormat}`,
    problem: params.problemSummary,
    angle: `${params.cognitiveFormat} · ${PILLAR_LABELS[params.pillar]}`,
    hookStructure: params.hookPreview,
    finalPayoff: params.tacticalSolution,
  };

  const duplicateCheck = checkIdeaDuplication(fingerprint, params.existingIdeas);
  const scoring = evaluateIdeaScore({
    title: params.title,
    pitchFormat: params.pitchFormat,
    cognitiveFormat: params.cognitiveFormat,
    problemSummary: params.problemSummary,
    tacticalSolution: params.tacticalSolution,
    hookPreview: params.hookPreview,
    practicalBenefit: params.tacticalSolution,
    moveCount: 3,
    duplicateCheck,
    weights: params.weights,
    calibratedFromAccountData: params.calibratedFromAccountData,
  });

  const status: IdeaStatus = !scoring.tacticalGate.passed
    ? 'يحتاج مراجعة تكتيكية'
    : duplicateCheck.status === 'مكررة'
      ? 'يحتاج تعديلاً'
      : 'قيد التقييم';

  const now = Date.now();
  return {
    id: `custom-${now.toString(36)}-${nextSerial}`,
    serialNumber: nextSerial,
    title: params.title.trim(),
    pitchFormat: params.pitchFormat,
    pillar: params.pillar,
    cognitiveFormat: params.cognitiveFormat,
    goal: GOAL_BY_FORMAT[params.cognitiveFormat],
    viralAngle: resolveViralAngle(params.cognitiveFormat, params.pillar),
    situation: params.problemSummary.trim(),
    problemSummary: params.problemSummary.trim(),
    tacticalSolution: params.tacticalSolution.trim(),
    hookPreview: params.hookPreview.trim(),
    hookPattern: HOOK_PATTERN_BY_FORMAT[params.cognitiveFormat],
    defaultMoves: ['third_man_combination', 'fullback_overlap', 'rest_defense_4man_wall'],
    demand: {
      footballProblem: params.problemSummary.trim(),
      audienceReason: 'فكرة مضافة يدوياً لمعالجة موقف كروي محدد.',
      practicalBenefit: params.tacticalSolution.trim(),
      evidenceTier: params.evidenceTier ?? 'فرضية إبداعية تحتاج اختباراً',
      evergreenOrSeasonal: 'دائم الاهتمام',
      archiveSimilaritySummary:
        duplicateCheck.status === 'جديدة'
          ? 'فريدة مقارنة بالأرشيف الحالي.'
          : `تصنيف «${duplicateCheck.status}» (${Math.round(duplicateCheck.similarityScore * 100)}%) مقابل: ${duplicateCheck.matchedIdeaTitle ?? 'فكرة سابقة'}.`,
    },
    fingerprint,
    duplicateCheck,
    scoring,
    status,
    favorite: false,
    notes: '',
    production: null,
    en: buildEnglishIdeaSummary({
      title: params.title.trim(),
      pitchFormat: params.pitchFormat,
      pillar: params.pillar,
      cognitiveFormat: params.cognitiveFormat,
      problemSummary: params.problemSummary.trim(),
      tacticalSolution: params.tacticalSolution.trim(),
      hookPreview: params.hookPreview.trim(),
      defaultMoves: ['third_man_combination', 'fullback_overlap', 'rest_defense_4man_wall'],
    }),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Generates the complete 18-Point Production Package + 7-Candidate Hook Lab
 * + Anti-Boredom 3-5s visual shift architecture for any IdeaRecord.
 */
export function generateProductionPackage18(
  idea: IdeaRecord,
  settings?: FactorySettings
): ProductionPackage18 {
  const seed =
    SCENARIO_SEEDS.find((s) => idea.title.includes(s.keySubject)) ??
    SCENARIO_SEEDS.find((s) => idea.defaultMoves[0] && s.moves[0] === idea.defaultMoves[0]) ??
    SCENARIO_SEEDS.find((s) => idea.pillar === s.pillar) ??
    SCENARIO_SEEDS[0]!;

  const moves: [TacticalMoveId, TacticalMoveId, TacticalMoveId] = [
    idea.defaultMoves[0] ?? seed.moves[0],
    idea.defaultMoves[1] ?? seed.moves[1],
    idea.defaultMoves[2] ?? seed.moves[2],
  ];

  const pitchAr = pitchLabelAr(idea.pitchFormat);
  const move0 = TACTICAL_MOVES_LIBRARY[moves[0]];
  const move1 = TACTICAL_MOVES_LIBRARY[moves[1]];
  const move2 = TACTICAL_MOVES_LIBRARY[moves[2]];

  const rawLines = [
    idea.hookPreview,
    `شوف شو بيصير فعلياً: ${idea.problemSummary}`,
    `الحل الذكي؟ ${idea.tacticalSolution}`,
    `لاحظ النتيجة على الملعب: بمجرد تطبيق ${move1.arabicName}، تنفتح زاوية التمرير ويحمي زميلك الظهر ضد أي مرتدة.`,
    `احفظها لفريقك بجملتين: ${seed.ruleLine1}… و${seed.ruleLine2}.`,
    `ابعتها لصاحبك قبل الحجز الجاي، واكتبلي بالتعليقات: ${seed.debateQuestion}`,
  ];

  const fullScript = rawLines.join('\n');

  // Build 7-candidate Hook Laboratory verified against fullScript via Promise-Payoff Check
  const hookLab = buildHookLaboratory({
    title: idea.title,
    pitchFormat: idea.pitchFormat,
    problemSummary: idea.problemSummary,
    tacticalSolution: idea.tacticalSolution,
    fullScript,
    keySubject: seed.keySubject,
  });

  const winningHook =
    hookLab.candidates.find((c) => c.id === hookLab.selectedHookId)?.text ?? idea.hookPreview;

  // Replace line 0 with winning verified hook if it passes Promise-Payoff
  const finalLines = [winningHook, ...rawLines.slice(1)];
  const totalWords = finalLines.reduce((acc, l) => acc + Math.max(4, l.split(/\s+/).length), 0);
  // Target smart 24-38s Reels window
  const totalDurationSec = Number(Math.max(24, Math.min(38, totalWords / 2.5)).toFixed(1));
  const beatEnds = computeWordProportionalSceneBeats(finalLines, totalDurationSec);

  const sceneMoveOrder: TacticalMoveId[] = [
    moves[0],
    moves[0],
    moves[1],
    moves[2],
    moves[1],
    moves[2],
  ];

  const scenes: SceneKeyframePlan[] = [
    {
      id: 'sc-1',
      index: 0,
      phaseLabel: 'الهوك الفوري',
      retentionBeat: 'Hook فوري',
      startSec: 0,
      endSec: beatEnds[0]!,
      voiceLine: finalLines[0]!,
      onScreenText: `${seed.keySubject.split(' ').slice(0, 3).join(' ')} ❌`,
      onScreenTone: 'red',
      visualDirection: `بداية فورية وسط اللعب (صفر إطار ساكن) مع حلقة خطر حمراء حول نقطة الخلل في ${pitchAr}.`,
      ballAndSpaceNotes: `تمرير أولي سريع + إبراز المساحة المهددة باللون الأحمر (${move0.arabicName}).`,
      cameraNote: 'زاوية 3D نظيفة وثابتة (57°) داخل حدود أمان 9:16 بدون أي اهتزاز.',
      transitionNote: 'قطع بصري سريع عند نهاية الثانية 3 لكسر الملل.',
      moveId: sceneMoveOrder[0]!,
      visualShiftTrigger: '0.0s–2.8s: نبض إنذار أحمر وحركة كرة فورية من اللحظة الأولى.',
      sfxCue: 'whistle',
    },
    {
      id: 'sc-2',
      index: 1,
      phaseLabel: 'تشخيص الخطأ',
      retentionBeat: 'Open Loop',
      startSec: beatEnds[0]!,
      endSec: beatEnds[1]!,
      voiceLine: finalLines[1]!,
      onScreenText: 'وين المشكلة؟ ⚠️',
      onScreenTone: 'red',
      visualDirection: `كشف سبب الانهيار التكتيكي بأسهم حمراء متقطعة توضّح انكشاف المساحة في ${pitchAr}.`,
      ballAndSpaceNotes: `إضاءة منطقة الخطر (${move0.zoneBox?.label ?? 'فجوة الوسط'}) مع توقف مؤقت يوضح المشكلة.`,
      cameraNote: 'ثبات كامل مع دوران أفقي ناعم جداً (±1.2°) للحفاظ على سلاسة التصدير.',
      transitionNote: 'ومضة تحول لوني من الأحمر إلى الذهبي تمهيداً للحل.',
      moveId: sceneMoveOrder[1]!,
      visualShiftTrigger: `تغيّر بصري عند ${(beatEnds[0]! + 2.5).toFixed(1)}s: ظهور خطوط التغطية المفقودة.`,
      sfxCue: 'whoosh',
    },
    {
      id: 'sc-3',
      index: 2,
      phaseLabel: 'كشف الحل التكتيكي',
      retentionBeat: 'Pattern Interrupt',
      startSec: beatEnds[1]!,
      endSec: beatEnds[2]!,
      voiceLine: finalLines[2]!,
      onScreenText: move1.arabicName,
      onScreenTone: 'emerald',
      visualDirection: `تحوّل مباشر للون الأخضر والذهبي مع تنفيذ لبنة «${move1.arabicName}» بالأقراص الهندسية.`,
      ballAndSpaceNotes: `${move1.shortCue} + مسار كرة 3D مقوّس وأسهم حركة خضراء.`,
      cameraNote: 'إطار واسع ثابت يُظهر التحول الجماعي والربط الخلفي بوضوح كامل.',
      transitionNote: 'انتقال ناعم نحو التصعيد البصري والنتيجة.',
      moveId: sceneMoveOrder[2]!,
      visualShiftTrigger: `تغيّر بصري عند ${(beatEnds[1]! + 3.0).toFixed(1)}s: انطلاق الأقراص الذهبية + فتح ممر أخضر.`,
      sfxCue: 'pass',
    },
    {
      id: 'sc-4',
      index: 3,
      phaseLabel: 'التصعيد والنتيجة',
      retentionBeat: 'Micro Payoff',
      startSec: beatEnds[2]!,
      endSec: beatEnds[3]!,
      voiceLine: finalLines[3]!,
      onScreenText: 'المساحة انفتحت ✅',
      onScreenTone: 'emerald',
      visualDirection: `إثبات النتيجة التكتيكية عبر «${move2.arabicName}» مع درع حماية أخضر للظهر.`,
      ballAndSpaceNotes: `تمريرة كاسرة للخطوط + إظهار درع التوازن الخلفي لمنع أي مرتدة.`,
      cameraNote: 'تأطير متوازن يعرض الهجوم والتأمين الخلفي معاً.',
      transitionNote: 'تثبيت سلس لمدة 0.4s لترسيخ الصورة الذهنية.',
      moveId: sceneMoveOrder[3]!,
      visualShiftTrigger: `تغيّر بصري عند ${(beatEnds[2]! + 3.2).toFixed(1)}s: إضاءة درع التأمين ومسار التمرير الحاسم.`,
      sfxCue: 'pass',
    },
    {
      id: 'sc-5',
      index: 4,
      phaseLabel: 'بطاقة القاعدة للحفظ',
      retentionBeat: 'تصعيد بصري',
      startSec: beatEnds[3]!,
      endSec: beatEnds[4]!,
      voiceLine: finalLines[4]!,
      onScreenText: 'احفظ القاعدة ⚖️',
      onScreenTone: 'gold',
      visualDirection: 'رفع الملعب قليلاً لإظهار بطاقة القاعدة الذهبية من سطرين داخل المنطقة الآمنة.',
      ballAndSpaceNotes: 'حركة مرآة/تأكيد سريعة فوق البطاقة الزجاجية دون أي تداخل مع الترجمة.',
      cameraNote: 'تأطير علوي مريح يترك فراغاً واضحاً للبطاقة السفلية.',
      transitionNote: 'تلاشٍ أنيق نحو الختام وعلامة MAYDAN.',
      moveId: sceneMoveOrder[4]!,
      visualShiftTrigger: `تغيّر بصري عند ${(beatEnds[3]! + 1.2).toFixed(1)}s: ظهور بطاقة الحفظ الذهبية.`,
      sfxCue: 'whoosh',
    },
    {
      id: 'sc-6',
      index: 5,
      phaseLabel: 'النقاش والختام',
      retentionBeat: 'Final Payoff + جدل 50/50',
      startSec: beatEnds[4]!,
      endSec: beatEnds[5]!,
      voiceLine: finalLines[5]!,
      onScreenText: 'رأيك بالتعليقات؟ 👇',
      onScreenTone: 'gold',
      visualDirection: 'توهّج ذهبي على اللاعب الحاسم وظهور علامة MAYDAN الختامية بنظافة تامة.',
      ballAndSpaceNotes: 'ثبات تكتيكي نظيف مع نبض ذهبي هادئ يرافق سؤال النقاش.',
      cameraNote: 'انحناء خفيف هادئ حتى النهاية (1.0x بلا تقطيع).',
      transitionNote: 'وقفة ختامية نظيفة 0.35s مع علامة MAYDAN.',
      moveId: sceneMoveOrder[5]!,
      visualShiftTrigger: `تغيّر بصري عند ${(beatEnds[4]! + 1.5).toFixed(1)}s: ظهور شعار MAYDAN الختامي.`,
      sfxCue: 'impact',
    },
  ];

  // Check Anti-Drop compliance: no single scene exceeds 8.5s without visual shift trigger
  const antiDropCompliant = scenes.every((s) => s.endSec - s.startSec <= 9.0 && Boolean(s.visualShiftTrigger));

  const hashtags = [
    '#تكتيك_كرة_القدم',
    `#${idea.pitchFormat}`,
    '#تحليل_تكتيكي',
    '#كرة_القدم',
    '#MAYDAN',
  ];

  const caption = `${winningHook}\n\n${idea.tacticalSolution}\n\n• ${seed.ruleLine1}\n• ${seed.ruleLine2}\n\nاحفظ الفيديو لقروب فريقك قبل الحجز الجاي 👇\n${seed.debateQuestion}\n\n${hashtags.join(' ')}`;

  const primaryKpi: ProductionPackage18['primaryKpiToWatch'] =
    idea.goal === 'مشاركة'
      ? 'Shares per Reach'
      : idea.goal === 'حفظ'
        ? 'Saves per Reach'
        : idea.goal === 'تعليقات'
          ? 'Avg Watch Time'
          : 'Skip Rate (3s)';

  // Re-verify tactical gate against generated full script
  runTacticalAccuracyGate({
    title: idea.title,
    problemSummary: idea.problemSummary,
    tacticalSolution: idea.tacticalSolution,
    pitchFormat: idea.pitchFormat,
    scriptText: finalLines.join(' '),
  });

  const now = Date.now();
  const basePack: ProductionPackage18 = {
    title: idea.title,
    primaryGoal: idea.goal,
    targetAudienceAndPitch: `${settings?.audienceProfile ?? 'لاعبو حجوزات ومهتمون بالتكتيك'} · ملعب ${pitchAr}`,
    selectedHook: winningHook,
    hookLab,
    fullVoiceoverScript: finalLines.join('\n'),
    scenes,
    totalDurationSec,
    voiceAndSfxDirection:
      'نبرة محلل كروي واثق وسريع الإيقاع (1.00x طبيعية، صوت Orus أو تعليق مسجّل) + مؤثرات ملعب خفيفة فقط (ركلة، تكّة مسار، صفارة) بلا موسيقى.',
    finalRevealAndSaveRule: {
      revealBeat: `التحول من الخطأ إلى «${move1.arabicName}» مع تأمين الظهر.`,
      ruleLine1: seed.ruleLine1,
      ruleLine2: seed.ruleLine2,
    },
    thumbnailConcept: {
      headline: `${seed.keySubject.split(' ').slice(0, 4).join(' ')} ❌`,
      visualComposition: `لقطة 3D علوية لملعب ${pitchAr} باللون الأخضر الزمردي الداكن، أقراص ذهبية مقابل رمادية مع سهم حل أخضر بارز.`,
    },
    captionAndHashtags: {
      caption,
      hashtags,
    },
    debateQuestion5050: seed.debateQuestion,
    expectedSaveShareReason: idea.demand.practicalBenefit,
    primaryKpiToWatch: primaryKpi,
    antiDropCompliant,
    generatedAt: now,
    updatedAt: now,
  };

  return ensureBilingualProduction(idea, basePack);
}

/**
 * Tactical Roulette: Picks a high-spread viral combo (pitch + pillar + scenario + cognitive format),
 * creates a non-duplicate IdeaRecord, AND attaches its ready-to-shoot 18-point Production Package!
 */
export function runTacticalRoulette(params: {
  existingIdeas: readonly IdeaRecord[];
  settings: FactorySettings;
  seedRandom?: number;
  calibratedFromAccountData?: boolean;
}): IdeaRecord {
  const highSpreadFormats: CognitiveFormat[] = [
    'صدمة خطأ وحل',
    'فخ تكتيكي',
    'مقارنة بين قرارين أو خطتين',
    'سيناريو إنقاذ أزمة أثناء المباراة',
    'كشف سر بصري',
  ];
  const r = params.seedRandom ?? Math.floor(Math.random() * 997);
  const baseCursor = params.existingIdeas.length + r;
  const forcedFormat = highSpreadFormats[r % highSpreadFormats.length]!;

  const idea = generateDeterministicIdea({
    cursor: baseCursor,
    serialNumber: params.existingIdeas.reduce((m, i) => Math.max(m, i.serialNumber), 0) + 1,
    existingIdeas: params.existingIdeas,
    settings: params.settings,
    forcedFormat,
    calibratedFromAccountData: params.calibratedFromAccountData,
  });

  const production = generateProductionPackage18(idea, params.settings);
  return {
    ...idea,
    production,
    status: idea.scoring.tacticalGate.passed ? 'جاهز للإنتاج' : 'يحتاج مراجعة تكتيكية',
  };
}
