import { UNAVAILABLE_FREE_MOCAP_GAPS } from '../animationLibrary';
import { PlayerRole, ProductionViewportAspect } from '../types';
import { DirectorLanguage } from './sceneGraph';

export type TacticalConceptId =
  | 'winger-cut-inside-finish'
  | 'third-man-penetration'
  | 'fullback-overlap-cross'
  | 'pressing-trap-counter'
  | 'high-line-recovery'
  | 'one-two-wall-pass'
  | 'central-switch-and-shoot'
  | 'press-escape-231'
  | 'press-escape-222'
  | 'goalkeeper-save-sequence'
  | 'defender-tackle-sequence'
  | 'aerial-header-finish';

export interface AnalyzedRoleSpec {
  id: string;
  label: string;
  jerseyNumber: number;
  team: 'home' | 'away';
  role: PlayerRole;
  tacticalDutyAr: string;
  tacticalDutyEn: string;
}

export interface AnalyzedMovementBeat {
  beatOrder: number;
  phaseKey: 'setup' | 'progression' | 'penetration' | 'finish' | 'transition';
  titleAr: string;
  titleEn: string;
  narrationAr: string;
  narrationEn: string;
  captionAr: string;
  captionEn: string;
  explanationAr: string;
  explanationEn: string;
  durationShare: number;
  keyEvents: Array<{
    actorId: string;
    action: 'dribble' | 'move' | 'pass' | 'receive' | 'shoot' | 'press' | 'intercept' | 'cover' | 'recover'
      | 'set' | 'save' | 'claim' | 'punch' | 'tackle' | 'block' | 'clear' | 'header';
    targetActorId?: string;
    pace?: 'walk' | 'jog' | 'sprint' | 'jockey' | 'backward';
    direction?: 'left' | 'right' | 'center' | 'high' | 'low';
    summaryEn: string;
  }>;
}

export interface FootballProductionPlan {
  id: string;
  sourceScript: string;
  language: DirectorLanguage;
  targetDurationSec: number;
  aspect: ProductionViewportAspect;
  conceptId: TacticalConceptId;
  conceptLabelAr: string;
  conceptLabelEn: string;
  teachingObjectiveAr: string;
  teachingObjectiveEn: string;
  homeFormation: string;
  awayFormation: string;
  interpretationConfidence: 'high' | 'moderate' | 'conservative-fallback';
  uncertainties: string[];
  unsupportedRequests: string[];
  analysisSource: 'deterministic-parser' | 'gemini-server-validated';
  roles: AnalyzedRoleSpec[];
  beats: AnalyzedMovementBeat[];
}

const UNSUPPORTED_ACTION_DETECTORS: Array<{
  pattern: RegExp;
  labelEn: string;
  labelAr: string;
}> = [
  {
    pattern: /sliding\s*tackle|slide\s*tackle|\btackle\b|زحلقة|زاحف|زحف/i,
    labelEn: 'Sliding tackle uses MAYDAN procedural approximation (not an authored optical mocap clip)',
    labelAr: 'التدخل الزاحف ينفذ بحركة إجرائية خاصة بـ MAYDAN وليس بمقطع التقاط حركي بصري جاهز',
  },
  {
    pattern: /bicycle|overhead\s+kick|مقصية|دبل\s+كيك|scorpion/i,
    labelEn: 'Acrobatic overhead kick (unsupported; adapted to standard instep strike)',
    labelAr: 'ركلة مقصية (غير مدعومة؛ تم تكييفها لتسديدة مباشرة بالقدم)',
  },
];

function detectFormation(text: string): { home: string; away: string } {
  const match = text.match(/\b(4-3-3|4-2-3-1|4-4-2|3-5-2|3-4-3|4-1-4-1|5-3-2|3-2-1|2-3-1|2-2-2)\b/);
  const home = match?.[1] ?? '4-3-3';
  const away =
    home === '2-2-2' || home === '2-3-1' || home === '3-2-1'
      ? '2-3-1'
      : home === '4-4-2'
        ? '4-3-3'
        : '4-4-2';
  return { home, away };
}

function detectConcept(text: string): {
  conceptId: TacticalConceptId;
  confidence: FootballProductionPlan['interpretationConfidence'];
  uncertainties: string[];
} {
  const lower = text.toLowerCase();
  const actionableLower = lower
    .replace(/without\s+(?:a\s+)?(?:sliding\s+)?tackle/gi, ' ')
    .replace(/without\s+(?:a\s+)?slide\s+tackle/gi, ' ')
    .replace(/no\s+(?:sliding\s+)?tackle/gi, ' ')
    .replace(/بدون\s+(?:أي\s+)?تدخل(?:\s+(?:دفاعي|زاحف))?/g, ' ')
    .replace(/دون\s+(?:أي\s+)?تدخل(?:\s+(?:دفاعي|زاحف))?/g, ' ')
    .replace(/بلا\s+(?:أي\s+)?تدخل(?:\s+(?:دفاعي|زاحف))?/g, ' ');
  const uncertainties: string[] = [];

  if (/goalkeeper|goal\s*keeper|\bgk\b|keeper|حارس|حارس\s*المرمى|تصد[يّ]\s*الحارس|ارتماء\s*الحارس|التقاط\s*الحارس/i.test(lower)) {
    return { conceptId: 'goalkeeper-save-sequence', confidence: 'high', uncertainties };
  }
  if (/sliding\s*tackle|slide\s*tackle|\btackle\b|defender\s*block|block\s*the\s*shot|زحلقة|زاحف|زحف|تدخل|يتدخل|افتكاك|يفتك|قطع\s*الكرة|استخلاص\s*الكرة|استخلص|صد\s*التسديدة/i.test(actionableLower)) {
    return { conceptId: 'defender-tackle-sequence', confidence: 'high', uncertainties };
  }
  if (/(?:^|[\s(])2-2-2(?=$|[\s),.،])/i.test(lower)) {
    return { conceptId: 'press-escape-222', confidence: 'high', uncertainties };
  }
  if (/(?:^|[\s(])2-3-1(?=$|[\s),.،])|سباعيات|7-a-side|كسر\s*الضغط|الخروج\s*من\s*الضغط|فك\s*الضغط|escape\s*(high\s*)?press|break\s*(the\s*)?press/i.test(lower)) {
    return { conceptId: 'press-escape-231', confidence: 'high', uncertainties };
  }
  if (/third[\s-]*man|اللاعب الثالث|جدارية.*عمق|up[\s-]*back[\s-]*through|بين الخطوط/i.test(lower)) {
    return { conceptId: 'third-man-penetration', confidence: 'high', uncertainties };
  }
  if (/header|head the ball|aerial finish|رأسية|بالرأس|ضربة رأس|يرتقي.*يضرب/i.test(lower) && !/press|pressing|ضغط|مصيدة|فخ|كسر الضغط|الخروج من الضغط/i.test(lower)) {
    return { conceptId: 'aerial-header-finish', confidence: 'high', uncertainties };
  }
  if (/overlap|over[\s-]*lap|تداخل|الظهير.*خلف|ظهير متداخل|عرضية|cross|cutback/i.test(lower)) {
    return { conceptId: 'fullback-overlap-cross', confidence: 'high', uncertainties };
  }
  if (/press|pressing|trap|counter[\s-]*press|ضغط|مصيدة|فخ|قطع التمريرة|ارتداد هجومي|تحول/i.test(lower)) {
    return { conceptId: 'pressing-trap-counter', confidence: 'high', uncertainties };
  }
  if (/high\s*line|offside|ارتداد|تغطية دفاعية|خط الدفاع|back\s*four|تراجع|مراقبة/i.test(lower)) {
    return { conceptId: 'high-line-recovery', confidence: 'high', uncertainties };
  }
  if (/one[\s-]*two|wall[\s-]*pass|give[\s-]*and[\s-]*go|خذ\s*وهات|ون[\s-]*تو|ثنائية/i.test(lower)) {
    return { conceptId: 'one-two-wall-pass', confidence: 'high', uncertainties };
  }
  if (/switch|diagonal|تبديل اللعب|تغيير اللعب|عكسية قطرية|نقل اللعب/i.test(lower)) {
    return { conceptId: 'central-switch-and-shoot', confidence: 'high', uncertainties };
  }
  if (/cut\s*inside|half[\s-]*space|winger|جناح|نصف المساحة|اختراق للعمق|dribble|مراوغة/i.test(lower)) {
    return { conceptId: 'winger-cut-inside-finish', confidence: 'high', uncertainties };
  }

  uncertainties.push(
    'Script did not name a specific named tactical pattern; constructed a structured progression-to-finish tactical sequence with standard attacking/defending defaults.'
  );
  return {
    conceptId: 'central-switch-and-shoot',
    confidence: text.trim().length > 25 ? 'moderate' : 'conservative-fallback',
    uncertainties,
  };
}

function buildRolesForConcept(conceptId: TacticalConceptId): AnalyzedRoleSpec[] {
  switch (conceptId) {
    case 'goalkeeper-save-sequence':
      return [
        { id: 'home_gk', label: 'GK #1', jerseyNumber: 1, team: 'home', role: 'GK', tacticalDutyAr: 'يتمركز ويقرأ اتجاه التسديدة ثم يتصدى أو يمسك الكرة', tacticalDutyEn: 'Sets position, reads the shot and makes the selected save' },
        { id: 'away_st', label: 'ST #9', jerseyNumber: 9, team: 'away', role: 'ST', tacticalDutyAr: 'يسدد نحو المرمى لاختبار الحارس', tacticalDutyEn: 'Shoots on target to test the goalkeeper' },
        { id: 'home_cb', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', tacticalDutyAr: 'يغطي المهاجم ويتابع الكرة المرتدة', tacticalDutyEn: 'Screens the striker and reacts to the rebound' },
      ];
    case 'aerial-header-finish':
      return [
        { id: 'home_rw', label: 'RW #11', jerseyNumber: 11, team: 'home', role: 'RW', tacticalDutyAr: 'يرفع كرة عرضية نحو المهاجم', tacticalDutyEn: 'Wide player delivering the aerial service' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'يهاجم المساحة ويرتقي لضرب الكرة بالرأس', tacticalDutyEn: 'Striker attacks the aerial zone and heads at goal' },
        { id: 'away_cb', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', tacticalDutyAr: 'يراقب المهاجم ويضغط على مسار العرضية', tacticalDutyEn: 'Center-back contests the aerial duel' },
        { id: 'away_gk', label: 'GK #1', jerseyNumber: 1, team: 'away', role: 'GK', tacticalDutyAr: 'يستعد للتصدي للرأسية', tacticalDutyEn: 'Goalkeeper sets for the header attempt' },
      ];
    case 'defender-tackle-sequence':
      return [
        { id: 'home_cb', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', tacticalDutyAr: 'يواجه حامل الكرة ويتدخل بتوقيت صحيح ثم يبعدها', tacticalDutyEn: 'Defends the carrier, times the challenge and clears the ball' },
        { id: 'away_st', label: 'ST #9', jerseyNumber: 9, team: 'away', role: 'ST', tacticalDutyAr: 'يحاول تجاوز المدافع بالكرة', tacticalDutyEn: 'Attacks the defender with the ball' },
        { id: 'home_gk', label: 'GK #1', jerseyNumber: 1, team: 'home', role: 'GK', tacticalDutyAr: 'يغطي المرمى خلف المدافع', tacticalDutyEn: 'Provides goal cover behind the defender' },
      ];
    case 'third-man-penetration':
      return [
        { id: 'home_cm', label: 'CM #8', jerseyNumber: 8, team: 'home', role: 'CM', tacticalDutyAr: 'صانع التمريرة الأولى وكاسر الخط', tacticalDutyEn: 'Line-breaking passer & third-man runner' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'محطة الاستلام واللعب للخلف', tacticalDutyEn: 'Wall target checking between lines' },
        { id: 'home_rw', label: 'RW #11', jerseyNumber: 11, team: 'home', role: 'RW', tacticalDutyAr: 'العداء المتسلل لإنهاء الهجمة', tacticalDutyEn: 'Weak-side runner attacking depth' },
        { id: 'away_cb', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', tacticalDutyAr: 'مدافع مراقب للمهاجم', tacticalDutyEn: 'Marking defender drawn to wall pass' },
        { id: 'away_lb', label: 'LB #3', jerseyNumber: 3, team: 'away', role: 'LB', tacticalDutyAr: 'ظهير يغلق الطرف', tacticalDutyEn: 'Recovery fullback' },
      ];
    case 'fullback-overlap-cross':
      return [
        { id: 'home_rw', label: 'RW #11', jerseyNumber: 11, team: 'home', role: 'RW', tacticalDutyAr: 'يسحب الظهير للداخل بالمراوغة', tacticalDutyEn: 'Drives inside to pin fullback' },
        { id: 'home_rb', label: 'RB #2', jerseyNumber: 2, team: 'home', role: 'RB', tacticalDutyAr: 'ينطلق خلف الجناح على الخط', tacticalDutyEn: 'Overlapping fullback attacking flank corridor' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'يتمركز داخل الصندوق للإنهاء', tacticalDutyEn: 'Finisher attacking near-post pocket' },
        { id: 'away_lb', label: 'LB #3', jerseyNumber: 3, team: 'away', role: 'LB', tacticalDutyAr: 'ينجذب مع الجناح للداخل', tacticalDutyEn: 'Fullback pulled narrow by inside dribble' },
        { id: 'away_cb', label: 'CB #5', jerseyNumber: 5, team: 'away', role: 'CB', tacticalDutyAr: 'يغطي عمق المنطقة', tacticalDutyEn: 'Central box cover defender' },
      ];
    case 'pressing-trap-counter':
      return [
        { id: 'home_cdm', label: 'CDM #6', jerseyNumber: 6, team: 'home', role: 'CDM', tacticalDutyAr: 'يقود الضغط لتوجيه حامل الكرة', tacticalDutyEn: 'Pressing trigger closing carrier angle' },
        { id: 'home_cb', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', tacticalDutyAr: 'يقرأ ممر التمرير ويقطع الكرة', tacticalDutyEn: 'Interceptor jumping passing lane' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'ينطلق في التحول الهجومي السريع', tacticalDutyEn: 'Counter-attacking outlet' },
        { id: 'away_cm', label: 'CM #8', jerseyNumber: 8, team: 'away', role: 'CM', tacticalDutyAr: 'حامل كرة تحت الضغط', tacticalDutyEn: 'Pressured opponent carrier' },
        { id: 'away_cam', label: 'CAM #10', jerseyNumber: 10, team: 'away', role: 'CM', tacticalDutyAr: 'هدف تمرير مغلق بالظل', tacticalDutyEn: 'Screened target in half-space' },
      ];
    case 'high-line-recovery':
      return [
        { id: 'home_rb', label: 'RB #2', jerseyNumber: 2, team: 'home', role: 'RB', tacticalDutyAr: 'يربط الطرف الأيمن في الخط الدفاعي', tacticalDutyEn: 'Right defensive line anchor' },
        { id: 'home_rcb', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', tacticalDutyAr: 'يقود ارتفاع وارتداد الخط', tacticalDutyEn: 'Defensive line commander' },
        { id: 'home_lcb', label: 'CB #5', jerseyNumber: 5, team: 'home', role: 'CB', tacticalDutyAr: 'تغطية العمق وإغلاق المساحة', tacticalDutyEn: 'Depth cover defender' },
        { id: 'home_lb', label: 'LB #3', jerseyNumber: 3, team: 'home', role: 'LB', tacticalDutyAr: 'إغلاق الجبهة اليسرى وتوحيد المسافة', tacticalDutyEn: 'Left line anchor maintaining spacing' },
      ];
    case 'one-two-wall-pass':
      return [
        { id: 'home_cm', label: 'CM #8', jerseyNumber: 8, team: 'home', role: 'CM', tacticalDutyAr: 'يمرر وينطلق خلف المدافع', tacticalDutyEn: 'Initiator executing give-and-go sprint' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'حائط اللمسة الواحدة', tacticalDutyEn: 'Wall bounce receiver in pocket' },
        { id: 'away_cdm', label: 'CDM #6', jerseyNumber: 6, team: 'away', role: 'CDM', tacticalDutyAr: 'يضغط ويتجاوزه الجدار', tacticalDutyEn: 'Screen defender bypassed by wall pass' },
        { id: 'away_cb', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', tacticalDutyAr: 'يحاول التغطية المتأخرة', tacticalDutyEn: 'Covering center-back' },
      ];
    case 'central-switch-and-shoot':
      return [
        { id: 'home_cm', label: 'CM #8', jerseyNumber: 8, team: 'home', role: 'CM', tacticalDutyAr: 'ينظم اللعب ويحول الوجهة للطرف الحر', tacticalDutyEn: 'Deep playmaker switching play diagonally' },
        { id: 'home_rw', label: 'RW #7', jerseyNumber: 7, team: 'home', role: 'RW', tacticalDutyAr: 'يستلم في المساحة ويخترق للتسديد', tacticalDutyEn: 'Isolated winger receiving and cutting inside' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'يثبت المدافعين ويفتح زاوية التسديد', tacticalDutyEn: 'Decoy striker pinning central defense' },
        { id: 'away_lb', label: 'LB #3', jerseyNumber: 3, team: 'away', role: 'LB', tacticalDutyAr: 'يرحل بسرعة لغلق زاوية الاختراق', tacticalDutyEn: 'Shifting fullback closing wide space' },
        { id: 'away_cb', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', tacticalDutyAr: 'يحرس العمق', tacticalDutyEn: 'Central defender holding penalty spot' },
      ];
    case 'press-escape-222':
      return [
        { id: 'home_lcb', label: 'LCB #5', jerseyNumber: 5, team: 'home', role: 'CB', tacticalDutyAr: 'يبني اللعب ويسحب أول لاعب ضاغط', tacticalDutyEn: 'Left center-back inviting the first presser' },
        { id: 'home_rcb', label: 'RCB #4', jerseyNumber: 4, team: 'home', role: 'CB', tacticalDutyAr: 'يوفر التمريرة الآمنة خلف الضغط', tacticalDutyEn: 'Covering center-back offering the safe reset pass' },
        { id: 'home_cm_left', label: 'CM #8', jerseyNumber: 8, team: 'home', role: 'CM', tacticalDutyAr: 'يستلم بين الخطوط ويربط التمريرات', tacticalDutyEn: 'Left central midfielder connecting the combination' },
        { id: 'home_cm_right', label: 'CM #10', jerseyNumber: 10, team: 'home', role: 'CM', tacticalDutyAr: 'يفتح زاوية الدعم ويمرر للأمام', tacticalDutyEn: 'Right central midfielder creating the forward outlet' },
        { id: 'home_st_left', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'يثبت قلب الدفاع ويفتح الممر', tacticalDutyEn: 'First striker pinning the center-back and opening the lane' },
        { id: 'home_st_right', label: 'ST #11', jerseyNumber: 11, team: 'home', role: 'ST', tacticalDutyAr: 'ينطلق خلف الخط لاستلام التمريرة الحاسمة', tacticalDutyEn: 'Second striker attacking space beyond the line' },
        { id: 'away_st', label: 'PRESS #9', jerseyNumber: 9, team: 'away', role: 'ST', tacticalDutyAr: 'يضغط على حامل الكرة بزاوية', tacticalDutyEn: 'Lead presser angling onto the ball carrier' },
        { id: 'away_cm', label: 'PRESS #8', jerseyNumber: 8, team: 'away', role: 'CM', tacticalDutyAr: 'يغلق مسار التمرير الداخلي', tacticalDutyEn: 'Central presser screening the inside passing lane' },
      ];
    case 'press-escape-231':
      return [
        { id: 'home_lcb', label: 'LCB #5', jerseyNumber: 5, team: 'home', role: 'CB', tacticalDutyAr: 'يبني اللعب ويسحب الضغط على اليسار', tacticalDutyEn: 'Left build-up defender baiting press' },
        { id: 'home_rcb', label: 'RCB #4', jerseyNumber: 4, team: 'home', role: 'CB', tacticalDutyAr: 'يوفر عمقاً عكسياً لتغيير اتجاه اللعب', tacticalDutyEn: 'Weak-side back support switching play' },
        { id: 'home_cdm', label: 'CDM #6', jerseyNumber: 6, team: 'home', role: 'CDM', tacticalDutyAr: 'محور الارتكاز لفك الضغط والتمرير العكسي', tacticalDutyEn: 'Central pivot bouncing out of pressure' },
        { id: 'home_lw', label: 'LM #11', jerseyNumber: 11, team: 'home', role: 'LW', tacticalDutyAr: 'يجذب الرقابة على الطرف ويمرر للارتكاز', tacticalDutyEn: 'Left midfielder pinning wide press' },
        { id: 'home_rw', label: 'RM #7', jerseyNumber: 7, team: 'home', role: 'RW', tacticalDutyAr: 'يستقبل التحويل العكسي وينطلق بالكرة', tacticalDutyEn: 'Right outlet receiving switch of play' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'يتحرك بدون كرة لفتح العمق والإنهاء', tacticalDutyEn: 'Lone striker creating depth and finishing' },
        { id: 'away_st', label: 'PRESS #9', jerseyNumber: 9, team: 'away', role: 'ST', tacticalDutyAr: 'يضغط بزاوية على حامل الكرة', tacticalDutyEn: 'Lead presser angling onto ball carrier' },
        { id: 'away_cm', label: 'PRESS #8', jerseyNumber: 8, team: 'away', role: 'CM', tacticalDutyAr: 'يلاحق التكتل الأيسر ويترك الطرف العكسي', tacticalDutyEn: 'Ball-side presser vacating weak flank' },
      ];
    case 'winger-cut-inside-finish':
    default:
      return [
        { id: 'home_rw', label: 'RW #11', jerseyNumber: 11, team: 'home', role: 'RW', tacticalDutyAr: 'يستدرج الظهير ويخترق للعمق بالكرة', tacticalDutyEn: 'Wide attacker cutting diagonally inside on dribble' },
        { id: 'home_st', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', tacticalDutyAr: 'يتحرك قطرياً للاستلام والتسديد', tacticalDutyEn: 'Striker timing diagonal pocket run and finish' },
        { id: 'away_lb', label: 'LB #3', jerseyNumber: 3, team: 'away', role: 'LB', tacticalDutyAr: 'يواجه الجناح بحركة جانبية', tacticalDutyEn: 'Jockeying fullback defending flank' },
        { id: 'away_cb', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', tacticalDutyAr: 'يراقب حركة المهاجم', tacticalDutyEn: 'Tracking center-back' },
      ];
  }
}

function buildTemplateCopy(
  conceptId: TacticalConceptId,
  scriptSnippet: string,
  roles: AnalyzedRoleSpec[]
): Omit<
  FootballProductionPlan,
  | 'id'
  | 'sourceScript'
  | 'language'
  | 'targetDurationSec'
  | 'aspect'
  | 'homeFormation'
  | 'awayFormation'
  | 'interpretationConfidence'
  | 'uncertainties'
  | 'unsupportedRequests'
  | 'analysisSource'
  | 'roles'
> {
  const firstId = roles[0]?.id ?? 'home_rw';
  const secondId = roles[1]?.id ?? firstId;
  const thirdId = roles[2]?.id ?? secondId;

  switch (conceptId) {
    case 'goalkeeper-save-sequence': {
      const lowerScript = scriptSnippet.toLowerCase();
      const saveAction: 'save' | 'claim' | 'punch' =
        /claim|catch|hold|التقاط|يمسك|يمسكها|يحتضن/.test(lowerScript) ? 'claim' :
        /punch|fist|punches|قبضة|يبعدها بقبضة|لكمة/.test(lowerScript) ? 'punch' : 'save';
      const direction = /left|يسار/.test(lowerScript) ? 'left' as const : /right|يمين/.test(lowerScript) ? 'right' as const : 'center' as const;
      const actionTextAr = saveAction === 'claim' ? 'التقاط الكرة وتثبيتها' : saveAction === 'punch' ? 'إبعاد الكرة بقبضة اليد' : 'ارتماء جانبي والتصدي للتسديدة';
      const actionTextEn = saveAction === 'claim' ? 'Claim and hold the ball' : saveAction === 'punch' ? 'Punch the ball clear' : 'Dive across goal and make the save';
      return {
        conceptId,
        conceptLabelAr: 'تحرك حارس المرمى والتصدي للتسديدة',
        conceptLabelEn: 'Goalkeeper Set, Read & Save',
        teachingObjectiveAr: 'إظهار تمركز الحارس وقراءته لمسار التسديدة ثم تنفيذ حركة التصدي المناسبة في توقيت ملامسة الكرة.',
        teachingObjectiveEn: 'Show the goalkeeper setting position, reading the shot and executing the specified save at the ball-contact moment.',
        beats: [
          {
            beatOrder: 1, phaseKey: 'setup',
            titleAr: 'التمركز ووضعية الاستعداد', titleEn: 'Set Position & Ready Stance',
            narrationAr: 'يضبط الحارس موقعه أمام المرمى، يخفض مركز ثقله ويتابع الكرة قبل انطلاق التسديدة.',
            narrationEn: 'The goalkeeper adjusts across goal, lowers the centre of mass and tracks the ball before the shot.',
            captionAr: 'استعداد الحارس', captionEn: 'Goalkeeper Set',
            explanationAr: 'وضعية الاستعداد تسمح بالدفع السريع بالقدمين إلى أي جهة.',
            explanationEn: 'A balanced set position enables a fast push in either direction.',
            durationShare: 0.28,
            keyEvents: [
              { actorId: 'home_gk', action: 'set', pace: 'jockey', summaryEn: 'Set feet, face the ball and prepare to react' },
              { actorId: 'away_st', action: 'move', pace: 'jog', summaryEn: 'Prepare the shooting action' },
            ],
          },
          {
            beatOrder: 2, phaseKey: 'progression',
            titleAr: 'قراءة التسديدة والانطلاق', titleEn: 'Read the Shot & Launch',
            narrationAr: 'ينطلق المهاجم بالتسديدة، وينقل الحارس وزنه إلى جهة الكرة قبل الدفع والانخفاض نحو مسارها.',
            narrationEn: 'The striker releases the shot and the goalkeeper transfers weight toward the ball before launching into its path.',
            captionAr: 'قراءة اتجاه الكرة', captionEn: 'Read the Ball',
            explanationAr: 'الخطوة التمهيدية والدفع الجانبي يجعلان الارتماء مرتبطاً باتجاه التسديدة.',
            explanationEn: 'The first step and lateral push must match the direction of the shot.',
            durationShare: 0.34,
            keyEvents: [
              { actorId: 'away_st', action: 'shoot', summaryEn: 'Strike the ball toward the selected side of goal' },
              { actorId: 'home_gk', action: saveAction, direction, summaryEn: actionTextEn },
            ],
          },
          {
            beatOrder: 3, phaseKey: 'transition',
            titleAr: saveAction === 'claim' ? 'تثبيت الكرة وإنهاء الخطر' : 'إبعاد الخطر ومتابعة الكرة',
            titleEn: saveAction === 'claim' ? 'Secure Possession' : 'Deflect Danger & Recover',
            narrationAr: saveAction === 'claim'
              ? 'يضم الحارس الكرة إلى صدره ويثبتها قبل إعادة تنظيم الفريق.'
              : saveAction === 'punch'
                ? 'يبعد الحارس الكرة بعيداً عن منطقة الخطر ثم يستعيد توازنه.'
                : 'يتابع الحارس مسار الكرة المرتدة ويستعيد توازنه استعداداً للمحاولة التالية.',
            narrationEn: saveAction === 'claim'
              ? 'The goalkeeper gathers the ball into the chest and secures possession before resetting.'
              : saveAction === 'punch'
                ? 'The goalkeeper punches the ball away from danger and recovers balance.'
                : 'The goalkeeper tracks the rebound and recovers balance for the next phase.',
            captionAr: 'تصرف بعد التصدي', captionEn: 'Secure the Next Action',
            explanationAr: 'لا تنتهي الحركة عند ملامسة الكرة؛ يجب أن يثبت الحارس أو يتابع الارتداد.',
            explanationEn: 'The save is not complete at contact; secure the ball or react to the rebound.',
            durationShare: 0.38,
            keyEvents: [
              { actorId: 'home_cb', action: 'move', pace: 'jog', summaryEn: 'Defender tracks the rebound and protects the box' },
              { actorId: 'home_gk', action: 'move', pace: 'walk', summaryEn: 'Regain balanced goalkeeper stance' },
            ],
          },
        ],
      };
    }
    case 'aerial-header-finish': {
      return {
        conceptId,
        conceptLabelAr: 'عرضية وارتقاء وضربة رأسية',
        conceptLabelEn: 'Cross, Jump & Aerial Header',
        teachingObjectiveAr: 'إظهار توقيت التحرك داخل المنطقة، والارتقاء المتزن، وضرب الكرة بالرأس باتجاه المرمى.',
        teachingObjectiveEn: 'Demonstrate the striker timing the box run, jumping with balance and directing a header toward goal.',
        beats: [
          {
            beatOrder: 1, phaseKey: 'setup',
            titleAr: 'التحرك نحو منطقة العرضية', titleEn: 'Attack the Crossing Zone',
            narrationAr: 'يتحرك الجناح إلى مساحة العرضية بينما يراقب المهاجم موقع المدافع ويبدأ انطلاقته.',
            narrationEn: 'The wide player prepares the delivery while the striker reads the defender and times the run.',
            captionAr: 'توقيت الانطلاق', captionEn: 'Time the Run',
            explanationAr: 'يبدأ المهاجم التحرك قبل وصول الكرة مع الحفاظ على مسافة تسمح بالارتقاء.',
            explanationEn: 'The striker moves before the delivery arrives and preserves room to jump.',
            durationShare: 0.3,
            keyEvents: [
              { actorId: 'home_rw', action: 'move', pace: 'jog', summaryEn: 'Prepare the crossing position' },
              { actorId: 'home_st', action: 'move', pace: 'sprint', summaryEn: 'Attack the near-post aerial lane' },
              { actorId: 'away_cb', action: 'move', pace: 'jockey', summaryEn: 'Track the striker run' },
            ],
          },
          {
            beatOrder: 2, phaseKey: 'progression',
            titleAr: 'إرسال الكرة إلى منطقة الارتقاء', titleEn: 'Deliver into the Aerial Zone',
            narrationAr: 'يرسل الجناح الكرة عالياً نحو المساحة أمام المهاجم، ويواصل المهاجم ضبط خطواته قبل القفز.',
            narrationEn: 'The wide player delivers a lofted ball into the striker path as the forward adjusts the final steps.',
            captionAr: 'عرضية موجهة', captionEn: 'Targeted Cross',
            explanationAr: 'يجب أن تصل الكرة إلى مساحة الارتقاء لا إلى مكان المدافع.',
            explanationEn: 'The delivery should meet the striker space rather than the defender position.',
            durationShare: 0.34,
            keyEvents: [
              { actorId: 'home_rw', action: 'pass', targetActorId: 'home_st', summaryEn: 'Send a lofted cross toward the striker' },
              { actorId: 'home_st', action: 'move', pace: 'jog', summaryEn: 'Adjust stride and prepare to jump' },
            ],
          },
          {
            beatOrder: 3, phaseKey: 'finish',
            titleAr: 'الارتقاء وضرب الكرة بالرأس', titleEn: 'Jump & Head Toward Goal',
            narrationAr: 'يرتقي المهاجم بتوقيت وصول الكرة، يثبت جذعه ويوجه الرأس نحو المرمى ثم يهبط بتوازن.',
            narrationEn: 'The striker jumps into the ball path, drives the head through contact and lands under control.',
            captionAr: 'ضربة رأسية', captionEn: 'Aerial Header',
            explanationAr: 'قوة الرأسية تأتي من التوقيت وثبات الجذع وتوجيه الرأس عند التلامس.',
            explanationEn: 'A clean header depends on timing, trunk stability and directing the head through contact.',
            durationShare: 0.36,
            keyEvents: [
              { actorId: 'home_st', action: 'header', targetActorId: 'away_gk', direction: 'high', summaryEn: 'Jump and head the ball toward goal' },
              { actorId: 'away_gk', action: 'set', summaryEn: 'Set position and react to the aerial attempt' },
            ],
          },
        ],
      };
    }
    case 'defender-tackle-sequence': {
      const lowerScript = scriptSnippet.toLowerCase();
      const block = /block|shot|تسديد|منع/.test(lowerScript);
      const side = /left|يسار/.test(lowerScript) ? 'left' as const : /right|يمين/.test(lowerScript) ? 'right' as const : 'center' as const;
      return {
        conceptId,
        conceptLabelAr: block ? 'إغلاق مسار التسديدة والاعتراض' : 'تدخل دفاعي واستخلاص الكرة',
        conceptLabelEn: block ? 'Defensive Block & Recovery' : 'Timed Tackle & Ball Recovery',
        teachingObjectiveAr: block
          ? 'إظهار اقتراب المدافع وإغلاق زاوية التسديد بجسمه ثم إبعاد الكرة ومواصلة التغطية.'
          : 'إظهار الاقتراب الدفاعي وخفض مركز الثقل ثم تنفيذ تدخل جانبي بتوقيت وصول الكرة واستخلاصها.',
        teachingObjectiveEn: block
          ? 'Show the defender closing the shooting lane, blocking the strike and recovering the loose ball.'
          : 'Show the defender approaching, lowering the centre of mass and timing a lateral tackle to win possession.',
        beats: [
          {
            beatOrder: 1, phaseKey: 'setup',
            titleAr: 'المواجهة وتوجيه حامل الكرة', titleEn: 'Close Down & Show Outside',
            narrationAr: 'يقترب المدافع بخطوات قصيرة ويضبط زاوية جسمه حتى لا يندفع أمام المهاجم.',
            narrationEn: 'The defender closes with short controlled steps and shapes the body without diving in too early.',
            captionAr: 'ضبط المسافة الدفاعية', captionEn: 'Defensive Distance',
            explanationAr: 'المسافة والتوازن أهم من الاندفاع المبكر.',
            explanationEn: 'Distance and balance matter more than an early lunge.',
            durationShare: 0.3,
            keyEvents: [
              { actorId: 'home_cb', action: 'move', pace: 'jockey', summaryEn: 'Close the ball carrier under control' },
              { actorId: 'away_st', action: 'dribble', pace: 'jog', summaryEn: 'Carry at the defender to create the duel' },
            ],
          },
          {
            beatOrder: 2, phaseKey: 'progression',
            titleAr: block ? 'إغلاق مسار التسديدة' : 'توقيت التدخل واستخلاص الكرة',
            titleEn: block ? 'Close the Shooting Lane' : 'Time the Tackle',
            narrationAr: block
              ? 'يفتح المدافع جسمه ويضع ساقيه وذراعيه في مسار التسديدة دون ترك المهاجم يمر.'
              : 'عند ابتعاد الكرة عن قدم المهاجم يمد المدافع قدمه إلى المسار ويخفض جسمه خلف التدخل.',
            narrationEn: block
              ? 'The defender opens the body and places the legs and arms in the shot lane.'
              : 'As the ball moves away from the attacker’s foot, the defender reaches into the lane with the body behind the challenge.',
            captionAr: block ? 'صد التسديدة' : 'توقيت الافتكاك',
            captionEn: block ? 'Block the Shot' : 'Win the Challenge',
            explanationAr: 'يجب أن يتزامن التدخل مع ابتعاد الكرة عن قدم الخصم.',
            explanationEn: 'The defensive action must coincide with the ball leaving the attacker’s immediate control.',
            durationShare: 0.36,
            keyEvents: [
              { actorId: 'home_cb', action: block ? 'block' : 'tackle', direction: side, summaryEn: block ? 'Block the shot at the contact moment' : 'Win the ball with a timed lateral tackle' },
            ],
          },
          {
            beatOrder: 3, phaseKey: 'transition',
            titleAr: 'إبعاد الكرة واستعادة التوازن', titleEn: 'Clear the Danger & Recover',
            narrationAr: 'بعد قطع الكرة يبعدها المدافع نحو المساحة الآمنة ثم يعود إلى خطه الدفاعي.',
            narrationEn: 'After the challenge, the defender clears toward a safe area and recovers the defensive line.',
            captionAr: 'إبعاد الخطر', captionEn: 'Clear & Recover',
            explanationAr: 'استخلاص الكرة لا يكفي إذا بقيت في منطقة الخطر.',
            explanationEn: 'Winning the ball is not enough if it remains in the danger area.',
            durationShare: 0.34,
            keyEvents: [
              { actorId: 'home_cb', action: 'clear', direction: 'high', summaryEn: 'Clear the ball away from the danger zone' },
              { actorId: 'home_gk', action: 'set', summaryEn: 'Hold the covering position behind the defender' },
            ],
          },
        ],
      };
    }
    case 'third-man-penetration':
      return {
        conceptId,
        conceptLabelAr: 'كسر الخطوط عبر اللاعب الثالث',
        conceptLabelEn: 'Third-Man Line-Breaking Penetration',
        teachingObjectiveAr: 'إظهار كيفية سحب الرقابة بالتمريرة العمودية ثم تحرير اللاعب الثالث المنطلق في المساحة.',
        teachingObjectiveEn: 'Demonstrate how an up-back-through vertical wall pass unlocks an unmarked third-man runner behind the defense.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'قراءة التمركز وسحب الرقابة',
            titleEn: 'Compact Shape & Forward Check',
            narrationAr: 'ينطلق المهاجم لاستقبال الكرة بين الخطوط، بينما يقرأ الجناح لحظة الانطلاق في الظهر.',
            narrationEn: 'The striker checks between the lines to pin the center-back while the third-man runner times the blind-side dart.',
            captionAr: 'استدراج الرقابة للداخل',
            captionEn: 'Pinning Line For Third Man',
            explanationAr: 'حركة المهاجم للخلف تجبر قلب الدفاع على ترك العمق.',
            explanationEn: 'Checking toward the ball opens space behind the defensive line.',
            durationShare: 0.28,
            keyEvents: [
              { actorId: firstId, action: 'dribble', pace: 'jog', summaryEn: 'Carrier advances with ball' },
              { actorId: secondId, action: 'move', pace: 'jog', summaryEn: 'Wall target checks into pocket' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'progression',
            titleAr: 'تمريرة عمودية ولمسة جدارية',
            titleEn: 'Vertical Entry & Wall Cushion',
            narrationAr: 'تمريرة أرضية حادة للمهاجم، الذي يمتص الكرة بلمسة أولى ويعيدها في المساحة.',
            narrationEn: 'A firm vertical pass hits the striker, who cushions cleanly and sets the ball back into midfield space.',
            captionAr: 'جدار اللاعب الثالث',
            captionEn: 'Cushion & Lay-Off',
            explanationAr: 'اللمسة الأولى تحول الضغط إلى تمريرة أمامية.',
            explanationEn: 'First-touch cushion turns backward pressure into forward momentum.',
            durationShare: 0.36,
            keyEvents: [
              { actorId: firstId, action: 'pass', targetActorId: secondId, summaryEn: 'Firm vertical pass into striker' },
              { actorId: secondId, action: 'receive', summaryEn: 'Cushioned first-touch trap' },
              { actorId: thirdId, action: 'move', pace: 'sprint', summaryEn: 'Third man sprints into gap' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'finish',
            titleAr: 'الاختراق وإنهاء الهجمة',
            titleEn: 'Third-Man Release & Finish',
            narrationAr: 'تخرج الكرة في مسار المنطلق الذي يخترق منطقة الجزاء ويسدد نحو المرمى.',
            narrationEn: 'The through pass hits the third-man runner in stride to drive inside and strike at goal.',
            captionAr: 'انطلاق وإنهاء مباشر',
            captionEn: 'Through Ball & Strike',
            explanationAr: 'تسارع المنطلق بعد التمريرة يكسر التسلل ويخلق انفراداً.',
            explanationEn: 'Timed acceleration beats the defensive step and finishes cleanly.',
            durationShare: 0.36,
            keyEvents: [
              { actorId: secondId, action: 'pass', targetActorId: thirdId, summaryEn: 'Release pass into third-man stride' },
              { actorId: thirdId, action: 'dribble', pace: 'sprint', summaryEn: 'Attack penalty zone' },
              { actorId: thirdId, action: 'shoot', summaryEn: 'Instep strike at goal' },
            ],
          },
        ],
      };

    case 'fullback-overlap-cross':
      return {
        conceptId,
        conceptLabelAr: 'التفوق العددي بانطلاق الظهير المتداخل',
        conceptLabelEn: 'Flank Overload via Fullback Overlap',
        teachingObjectiveAr: 'دخول الجناح بالكرة للعمق لسحب الظهير الخصم وتفريغ الممر الجانبي لانطلاق الظهير المساند.',
        teachingObjectiveEn: 'Show the winger driving inside to attract the defending fullback, opening the touchline lane for an overlapping pass.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'انضمام الجناح للعمق بالكرة',
            titleEn: 'Winger Cuts Inside on Dribble',
            narrationAr: 'يستدرج الجناح المدافع نحو نصف المساحة، ليترك الخط الجانبي مفتوحاً تماماً.',
            narrationEn: 'The winger carries diagonally inside, drawing the fullback away from the touchline corridor.',
            captionAr: 'سحب المدافع للعمق',
            captionEn: 'Drag Fullback Narrow',
            explanationAr: 'المراوغة القطريّة تخلق تفوقاً 2 ضد 1 على الطرف.',
            explanationEn: 'Diagonal carry forces a 2v1 dilemma on the flank.',
            durationShare: 0.32,
            keyEvents: [
              { actorId: firstId, action: 'dribble', pace: 'jog', summaryEn: 'Winger dribbles inside' },
              { actorId: secondId, action: 'move', pace: 'sprint', summaryEn: 'Fullback launches overlap sprint' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'progression',
            titleAr: 'تمريرة في مسار الظهير المنطلق',
            titleEn: 'Synchronized Pass Into Overlap',
            narrationAr: 'في اللحظة التي يغلق فيها المدافع العمق، تخرج التمريرة في مسار الظهير المتداخل.',
            narrationEn: 'As the defender commits inside, a weighted pass releases the overlapping fullback in stride.',
            captionAr: 'تمريرة التداخل السريع',
            captionEn: 'Weighted Overlap Pass',
            explanationAr: 'التوقيت المتزامن يمنع المدافع من العودة.',
            explanationEn: 'Timing the release with peak sprint speed eliminates recovery angles.',
            durationShare: 0.34,
            keyEvents: [
              { actorId: firstId, action: 'pass', targetActorId: secondId, summaryEn: 'Release overlapping fullback' },
              { actorId: secondId, action: 'receive', summaryEn: 'Running first touch down flank' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'finish',
            titleAr: 'تمريرة عرضية وإنهاء داخل الصندوق',
            titleEn: 'Cutback Service & Finish',
            narrationAr: 'يلعب الظهير تمريرة قطرية للمهاجم الذي يضرب الكرة مباشرة نحو المرمى.',
            narrationEn: 'The fullback drives a crisp cutback to the arriving striker for a decisive finish.',
            captionAr: 'عرضية أرضية وإنهاء',
            captionEn: 'Cutback & Clinical Finish',
            explanationAr: 'التمريرة الخلفية تربك تمركز قلب الدفاع.',
            explanationEn: 'Low cutbacks attack the blind gap between center-back and goal.',
            durationShare: 0.34,
            keyEvents: [
              { actorId: secondId, action: 'pass', targetActorId: thirdId, summaryEn: 'Low cutback into striker' },
              { actorId: thirdId, action: 'shoot', summaryEn: 'Direct instep finish' },
            ],
          },
        ],
      };

    case 'pressing-trap-counter':
      return {
        conceptId,
        conceptLabelAr: 'مصيدة الضغط وقطع ممر التمرير',
        conceptLabelEn: 'Pressing Trap, Interception & Counter',
        teachingObjectiveAr: 'توجيه حامل الكرة بزاوية ضغط ذكية لقطع التمريرة والانطلاق فوراً في التحول الهجومي.',
        teachingObjectiveEn: 'Apply angled pressure to force an error, intercept the vertical lane, and spring a fast transition.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'إشارة الضغط وإغلاق الخيار الداخلي',
            titleEn: 'Angled Press & Lane Screen',
            narrationAr: 'ينقض الارتكاز بزاوية تغلق العودة للوسط، بينما يترقب قلب الدفاع مسار التمريرة الوحيد.',
            narrationEn: 'The midfielder sprints on an angled press while the center-back screens the forced passing lane.',
            captionAr: 'إغلاق زوايا التمرير',
            captionEn: 'Angled Pressing Cue',
            explanationAr: 'الضغط الموجّه يجبر المنافس على التمرير في الممر المكشوف.',
            explanationEn: 'Curved pressing shadows central options to make the next pass predictable.',
            durationShare: 0.35,
            keyEvents: [
              { actorId: firstId, action: 'press', pace: 'sprint', summaryEn: 'CDM closes carrier angle' },
              { actorId: secondId, action: 'cover', pace: 'jockey', summaryEn: 'CB tracks passing lane' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'transition',
            titleAr: 'قراءة التمريرة وقطع الكرة',
            titleEn: 'Lane Jump & Interception',
            narrationAr: 'تخرج التمريرة المتوقعة تحت الضغط، فيقفز المدافع لقطع الكرة والتحكم بها فوراً.',
            narrationEn: 'Under pressure the opponent forces the pass, and the center-back steps in to intercept cleanly.',
            captionAr: 'استخلاص في الممر المغلق',
            captionEn: 'Clean Interception',
            explanationAr: 'استباق مسار الكرة يختصر زمن استعادة الاستحواذ.',
            explanationEn: 'Anticipating the trigger pass converts defense into immediate attack.',
            durationShare: 0.32,
            keyEvents: [
              { actorId: secondId, action: 'intercept', pace: 'sprint', summaryEn: 'CB intercepts vertical pass' },
              { actorId: thirdId, action: 'move', pace: 'sprint', summaryEn: 'Striker breaks forward' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'finish',
            titleAr: 'تحول عمودي وإنهاء سريع',
            titleEn: 'Vertical Outlet & Counter Strike',
            narrationAr: 'تمريرة عمودية سريعة نحو المهاجم المنطلق الذي يخترق ويسدد قبل عودة الدفاع.',
            narrationEn: 'An immediate forward pass launches the striker behind the open back line for a clinical shot.',
            captionAr: 'تحول هجومي خاطف',
            captionEn: 'Fast Break Finish',
            explanationAr: 'التمريرة الأولى بعد الاستخلاص تضرب المساحة خلف الأظهرة.',
            explanationEn: 'Playing forward within two touches exploits defensive disorganization.',
            durationShare: 0.33,
            keyEvents: [
              { actorId: secondId, action: 'pass', targetActorId: thirdId, summaryEn: 'Fast counter pass to striker' },
              { actorId: thirdId, action: 'dribble', pace: 'sprint', summaryEn: 'Drive into box' },
              { actorId: thirdId, action: 'shoot', summaryEn: 'Counter shot' },
            ],
          },
        ],
      };

    case 'high-line-recovery':
      return {
        conceptId,
        conceptLabelAr: 'تنظيم الخط الدفاعي والارتداد الجماعي',
        conceptLabelEn: '4-Man Defensive Line Alignment & Recovery',
        teachingObjectiveAr: 'الحفاظ على المسافات العرضية والعمق أثناء التقدم والترحيل والتراجع الدفاعي الموحد.',
        teachingObjectiveEn: 'Maintain compact horizontal distances through coordinated step-up, lateral shift, backpedal, and sprint recovery.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'تقدم الخط بمسافات متساوية',
            titleEn: 'Synchronized High-Line Step-Up',
            narrationAr: 'يتحرك رباعي الدفاع ككتلة واحدة للأمام مع مراقبة الكرة وتثبيت التوازن.',
            narrationEn: 'All four defenders advance in unison, preserving equal horizontal spacing.',
            captionAr: 'تقدم جماعي متوازن',
            captionEn: 'Compact High-Line Step',
            explanationAr: 'تقليص المسافة بين الخطوط يمنع اللعب في الجيوب.',
            explanationEn: 'A flat compact line compresses midfield space.',
            durationShare: 0.34,
            keyEvents: [
              { actorId: firstId, action: 'move', pace: 'jog', summaryEn: 'Right side steps up' },
              { actorId: secondId, action: 'move', pace: 'jog', summaryEn: 'Center line steps up' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'progression',
            titleAr: 'ترحيل جانبي ثم تراجع خلفي',
            titleEn: 'Lateral Jockey & Backpedal Drop',
            narrationAr: 'يرحل الخط معاً نحو جهة الكرة، ثم يرتد للخلف بوضعية جانبية لمراقبة المساحة.',
            narrationEn: 'The back line shifts across ball-side and backpedals together while keeping eyes forward.',
            captionAr: 'ترحيل ومراقبة العمق',
            captionEn: 'Shift & Controlled Drop',
            explanationAr: 'التحرك الجانبي يحمي نصف المساحة دون فتح الثغرات.',
            explanationEn: 'Jockey movement maintains body angle and passing-lane vision.',
            durationShare: 0.33,
            keyEvents: [
              { actorId: secondId, action: 'cover', pace: 'jockey', summaryEn: 'Compact lateral shuffle' },
              { actorId: thirdId, action: 'move', pace: 'backward', summaryEn: 'Synchronized backpedal' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'transition',
            titleAr: 'التفاف سريع وارتداد لمنطقة الجزاء',
            titleEn: '180° Drop Turn & Sprint Recovery',
            narrationAr: 'عند انكشاف الضغط، يلتف المدافعون بتوقيت موحد للركض السريع وحماية العمق.',
            narrationEn: 'On the long-ball trigger, defenders pivot cleanly and sprint back to protect the penalty box.',
            captionAr: 'التفاف وارتداد سريع',
            captionEn: 'Synchronized Sprint Recovery',
            explanationAr: 'سرعة رد الفعل المشتركة تحمي المرمى من الكرات الطولية.',
            explanationEn: 'Coordinated turn-and-sprint closes depth behind the line.',
            durationShare: 0.33,
            keyEvents: [
              { actorId: firstId, action: 'recover', pace: 'sprint', summaryEn: 'Fullback recovery sprint' },
              { actorId: secondId, action: 'recover', pace: 'sprint', summaryEn: 'Center-backs sprint back' },
            ],
          },
        ],
      };

    case 'one-two-wall-pass':
      return {
        conceptId,
        conceptLabelAr: 'ثنائية الجدار (1-2) لتجاوز الرقابة',
        conceptLabelEn: 'One-Two Wall Pass Combination',
        teachingObjectiveAr: 'استخدام التمريرة المزدوجة السريعة لتجاوز المدافع الضاغط عبر التحرك بعد التمرير.',
        teachingObjectiveEn: 'Use a quick give-and-go pass-and-move sequence to eliminate a pressing defender.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'التقدم وجذب لاعب الارتكاز',
            titleEn: 'Drive & Draw Pressing Marker',
            narrationAr: 'يتقدم لاعب الوسط بالكرة ليجبر الارتكاز الخصم على الخروج من مكانه.',
            narrationEn: 'The midfielder drives forward with the ball to commit the screening defender.',
            captionAr: 'جذب الضاغط للأمام',
            captionEn: 'Commit Pressing Midfielder',
            explanationAr: 'الجري بالكرة يفتح زاوية التمرير خلف المدافع.',
            explanationEn: 'Attacking the defender fixes their feet before release.',
            durationShare: 0.3,
            keyEvents: [
              { actorId: firstId, action: 'dribble', pace: 'jog', summaryEn: 'Midfielder dribbles at marker' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'progression',
            titleAr: 'تمرير ثم انطلاق خلف الظهر',
            titleEn: 'Give & Go Behind Marker',
            narrationAr: 'يمرر للمهاجم ويندفع فوراً في المساحة المفتوحة لاستلام الرد بلمسة واحدة.',
            narrationEn: 'Plays crisp into the striker and immediately sprints past the marker to receive the return wall pass.',
            captionAr: 'خذ وهات خلف الدفاع',
            captionEn: 'Sharp Give-and-Go Return',
            explanationAr: 'السرعة في الجري بعد التمرير تحسم الثنائية.',
            explanationEn: 'Immediate post-pass acceleration leaves the defender behind.',
            durationShare: 0.38,
            keyEvents: [
              { actorId: firstId, action: 'pass', targetActorId: secondId, summaryEn: 'Entry pass into striker wall' },
              { actorId: firstId, action: 'move', pace: 'sprint', summaryEn: 'Give-and-go sprint past marker' },
              { actorId: secondId, action: 'pass', targetActorId: firstId, summaryEn: 'First-time wall return pass' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'finish',
            titleAr: 'الاستلام المتحرك والتسديد',
            titleEn: 'Stride Reception & Shot',
            narrationAr: 'يمهد الكرة أمامه في الجري ويطلق تسديدة قوية نحو المرمى.',
            narrationEn: 'Cushions the return pass into stride and finishes cleanly at goal.',
            captionAr: 'استلام وتسديدة مباشرة',
            captionEn: 'Control & Finish',
            explanationAr: 'اللمسة الأمامية تحافظ على سرعة الاختراق.',
            explanationEn: 'Directional first touch carries speed directly into the strike.',
            durationShare: 0.32,
            keyEvents: [
              { actorId: firstId, action: 'receive', summaryEn: 'Receive return pass in stride' },
              { actorId: firstId, action: 'shoot', summaryEn: 'Finish at goal' },
            ],
          },
        ],
      };

    case 'central-switch-and-shoot':
      return {
        conceptId,
        conceptLabelAr: 'تبديل اللعب القطري وعزل الجناح الحر',
        conceptLabelEn: 'Diagonal Switch of Play & Isolated Finish',
        teachingObjectiveAr: 'نقل الكرة من العمق المضغوط نحو الجناح المعزول لخلق موقف واحد ضد واحد والتسديد.',
        teachingObjectiveEn: 'Switch play diagonally out of central congestion to isolate the wide attacker for a dribble cut-in and strike.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'سحب التكتل في المحور الأوسط',
            titleEn: 'Build Central Gravity',
            narrationAr: 'يحتفظ صانع اللعب بالكرة في الوسط لجذب الدفاع نحو منطقة واحدة.',
            narrationEn: 'The playmaker controls centrally to pull defenders ball-side and open the weak flank.',
            captionAr: 'سحب التكتل للوسط',
            captionEn: 'Draw Midfield Compact',
            explanationAr: 'تجميع الخصوم في جهة يفرغ الجهة المقابلة.',
            explanationEn: 'Drawing pressure inside isolates the opposite wing.',
            durationShare: 0.28,
            keyEvents: [
              { actorId: firstId, action: 'dribble', pace: 'walk', summaryEn: 'Playmaker probes central pocket' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'progression',
            titleAr: 'تحويل قطري للجناح الحر',
            titleEn: 'Diagonal Switch & First Touch',
            narrationAr: 'تمريرة قطرية طويلة تفتح اللعب للجناح الذي يروض الكرة في المساحة.',
            narrationEn: 'A driven diagonal pass switches play to the unmarked winger for a progressive first touch.',
            captionAr: 'تحويل قطري نحو المساحة',
            captionEn: 'Diagonal Switch To Wing',
            explanationAr: 'الاستلام الموجه يكسب أمتاراً قبل وصول الظهير.',
            explanationEn: 'An open first touch attacks space before defenders recover.',
            durationShare: 0.36,
            keyEvents: [
              { actorId: firstId, action: 'pass', targetActorId: secondId, summaryEn: 'Diagonal switch to wide flank' },
              { actorId: secondId, action: 'receive', summaryEn: 'Winger cushions diagonal switch' },
              { actorId: thirdId, action: 'move', pace: 'jog', summaryEn: 'Striker pins central defense' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'finish',
            titleAr: 'اختراق قطري وتسديدة حاسمة',
            titleEn: 'Cut Inside & Instep Strike',
            narrationAr: 'يتوغل الجناح للعمق مراوغاً قبل أن يرسل تسديدة قوية نحو الزاوية البعيدة.',
            narrationEn: 'The winger cuts inside past the recovering fullback and unleashes an instep strike.',
            captionAr: 'اختراق للعمق وتسديد',
            captionEn: 'Cut-Inside Dribble & Shot',
            explanationAr: 'تغيير الاتجاه بالمراوغة يفتح زاوية التسديد المباشرة.',
            explanationEn: 'Breaking inside clears the shooting lane around the recovering marker.',
            durationShare: 0.36,
            keyEvents: [
              { actorId: secondId, action: 'dribble', pace: 'sprint', summaryEn: 'Winger cuts inside on dribble' },
              { actorId: secondId, action: 'shoot', summaryEn: 'Curled strike on goal' },
            ],
          },
        ],
      };

    case 'press-escape-222': {
      const base = buildTemplateCopy('press-escape-231', scriptSnippet, roles);
      const beatCopy: Array<Partial<AnalyzedMovementBeat>> = [
        {
          titleAr: 'استدراج الضغط بالتمرير القصير من الخلف',
          titleEn: 'Invite the First Press from the Back Pair',
          narrationAr: 'يتقدم قلب الدفاع خطوة بالكرة ليجذب المهاجم الضاغط، ثم يمرر إلى لاعب الوسط القريب مع إبقاء المدافع الثاني خياراً آمناً.',
          narrationEn: 'The left center-back carries forward to draw the lead presser, then releases the nearby midfielder while the partner remains a safe reset option.',
          captionAr: 'استدراج الضغط من الخلف',
          captionEn: 'Invite the First Press',
          explanationAr: 'التمرير الآمن بين قلبي الدفاع يجبر المنافس على التقدم ويفتح زاوية للوسط.',
          explanationEn: 'A secure back-pair connection draws the press forward and opens a midfield passing angle.',
          keyEvents: [
            { actorId: 'home_lcb', action: 'dribble', pace: 'walk', summaryEn: 'Left center-back invites the first presser' },
            { actorId: 'home_lcb', action: 'pass', targetActorId: 'home_cm_left', summaryEn: 'Release into the near central midfielder' },
          ],
        },
        {
          titleAr: 'ثنائية لاعبي الوسط لكسر خط الضغط',
          titleEn: 'Midfield Combination to Break the Press',
          narrationAr: 'يتحرك لاعب الوسط الثاني بزاوية خلف خط الضغط، يستلم من زميله ويعيدها بلمسة واحدة، بينما ينقسم المهاجمان لفتح ممر عمودي.',
          narrationEn: 'The second midfielder moves behind the pressing line, receives and returns the ball first-time while the two strikers split to open a vertical lane.',
          captionAr: 'ثنائية في قلب الملعب',
          captionEn: 'Midfield Wall Combination',
          explanationAr: 'تبادل المراكز بين لاعبي الوسط يسحب لاعب الارتكاز المنافس ويخلق مساحة أمام المهاجمين.',
          explanationEn: 'A quick midfield wall pass pulls the opposing pivot out and creates space for the front pair.',
          keyEvents: [
            { actorId: 'home_cm_left', action: 'pass', targetActorId: 'home_cm_right', summaryEn: 'One-touch diagonal wall pass to the second midfielder' },
            { actorId: 'home_cm_right', action: 'receive', summaryEn: 'Receive and open the body beyond the pressing screen' },
            { actorId: 'home_st_left', action: 'move', pace: 'jog', summaryEn: 'First striker pins the central defender' },
          ],
        },
        {
          titleAr: 'تدوير الكرة نحو المساحة العكسية',
          titleEn: 'Turn Away and Switch into the Free Lane',
          narrationAr: 'بعد تمريرة الاسترجاع، يستدير لاعب الوسط باللمسة التالية ويحوّل اللعب قطرياً إلى الزميل المتقدم في الجهة الأخرى قبل إغلاق المصيدة.',
          narrationEn: 'After the bounce pass, the midfielder turns with the next touch and switches diagonally into the advancing teammate before the trap closes.',
          captionAr: 'استدارة وتحويل اتجاه اللعب',
          captionEn: 'Turn and Switch',
          explanationAr: 'الاستلام بنصف دورة يسمح بتجاوز أول موجة ضغط بدل إعادة الكرة إلى المنطقة المزدحمة.',
          explanationEn: 'A half-turn receive escapes the first pressing wave instead of returning into congestion.',
          keyEvents: [
            { actorId: 'home_cm_right', action: 'move', pace: 'jog', summaryEn: 'Half-turn out of pressure into the forward lane' },
            { actorId: 'home_st_left', action: 'move', pace: 'jog', summaryEn: 'Pin the center-back to create the second-striker lane' },
            { actorId: 'home_st_right', action: 'move', pace: 'sprint', summaryEn: 'Second striker attacks behind the line' },
            { actorId: 'home_cm_right', action: 'pass', targetActorId: 'home_st_right', summaryEn: 'Slip the through-ball into the second striker run' },
          ],
        },
        {
          titleAr: 'انطلاق المهاجم الثاني خلف الدفاع',
          titleEn: 'Second Striker Attacks the Space Beyond',
          narrationAr: 'يثبت المهاجم الأول قلب الدفاع بتحرك قصير، وينطلق المهاجم الثاني خلف الخط، فتصل إليه الكرة في المساحة لينهي الهجمة بتسديدة.',
          narrationEn: 'The first striker pins the center-back with a short movement while the second attacks beyond the line, receives into space and finishes.',
          captionAr: 'انطلاق ثانٍ وإنهاء',
          captionEn: 'Second Run and Finish',
          explanationAr: 'وجود مهاجمين يتيح تثبيت مدافع وتهديد العمق في التوقيت نفسه.',
          explanationEn: 'The front pair can pin one defender and threaten depth at the same time.',
          keyEvents: [
            { actorId: 'home_st_left', action: 'move', pace: 'jog', summaryEn: 'First striker keeps the center-back occupied' },
            { actorId: 'home_st_right', action: 'receive', summaryEn: 'Second striker controls the through-ball beyond the line' },
            { actorId: 'home_st_right', action: 'shoot', summaryEn: 'Finish the move with a shot on goal' },
          ],
        },
      ];
      return {
        ...base,
        conceptId,
        conceptLabelAr: 'كسر الضغط في خطة 2-2-2 للسباعيات',
        conceptLabelEn: '7v7 2-2-2 Press Escape & Front-Pair Combination',
        teachingObjectiveAr: 'استخدام لاعبي الوسط في ثنائية سريعة لكسر الضغط، ثم استغلال المهاجم الثاني للمساحة خلف الدفاع.',
        teachingObjectiveEn: 'Use the two central midfielders in a quick combination to bypass pressure, then release the second striker beyond the defensive line.',
        beats: base.beats.map((beat, index) => ({
          ...beat,
          ...(beatCopy[index] ?? {}),
        })),
      };
    }
    case 'press-escape-231':
      return {
        conceptId,
        conceptLabelAr: 'كسر الضغط في خطة 2-3-1 للسباعيات',
        conceptLabelEn: '7v7 2-3-1 Press Escape & Switch of Play',
        teachingObjectiveAr: 'استدراج الضغط على أحد الطرفين في تنظيم اثنين ثلاثة واحد، ثم الخروج عبر الارتكاز وتغيير اتجاه اللعب نحو الجهة الفارغة.',
        teachingObjectiveEn: 'Bait the press ball-side in a 2-3-1 7-a-side shape, bounce through the central pivot, and switch play to the weak flank.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'بناء الثنائي الخلفي واستدراج الضغط',
            titleEn: 'Bait Press on Left Build-Up',
            narrationAr: 'في تنظيم اثنين ثلاثة واحد للسباعيات، يتقدم المدافع الأيسر بالكرة قليلاً لسحب الضغط وتمريرها نحو الجناح على الخط.',
            narrationEn: 'In a 2-3-1 shape, the left center-back invites pressure forward before releasing a crisp pass to the touchline midfielder.',
            captionAr: 'استدراج الضغط على الطرف',
            captionEn: 'Bait Press Ball-Side',
            explanationAr: 'فتح زوايا التمرير بين المدافع والطرف يجذب المنافس ويفرغ العمق.',
            explanationEn: 'Holding the ball briefly pulls the first presser out of central balance.',
            durationShare: 0.25,
            keyEvents: [
              { actorId: firstId, action: 'dribble', pace: 'walk', summaryEn: 'LCB baits press forward' },
              { actorId: firstId, action: 'pass', targetActorId: roles[3]?.id ?? secondId, summaryEn: 'Short release wide left' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'progression',
            titleAr: 'التمرير للارتكاز والتحرك بدون كرة',
            titleEn: 'Pivot Relief & Off-Ball Rotation',
            narrationAr: 'يمرر لاعب الطرف للارتكاز الذي يفتح زاوية تمرير نظيفة، بينما يسحب المهاجم الرقابة بتحرك بدون كرة في العمق.',
            narrationEn: 'The wide player finds the central pivot opening between lines while the striker darts away off the ball to drag cover.',
            captionAr: 'الارتكاز مفتاح الخروج',
            captionEn: 'Pivot Relief & Off-Ball Run',
            explanationAr: 'الارتكاز يستقبل بزاوية مفتوحة لربط بين الطرفين وكسر التكتل.',
            explanationEn: 'Off-ball striker movement pins markers so the pivot receives cleanly.',
            durationShare: 0.25,
            keyEvents: [
              { actorId: roles[3]?.id ?? secondId, action: 'pass', targetActorId: thirdId, summaryEn: 'Release inside to central pivot' },
              { actorId: thirdId, action: 'receive', summaryEn: 'Pivot cushions under pressure' },
              { actorId: roles[5]?.id ?? secondId, action: 'move', pace: 'jog', summaryEn: 'Striker clears central lane' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'transition',
            titleAr: 'تغيير اتجاه اللعب وكسر الضغط',
            titleEn: 'Bounce Back & Switch Direction',
            narrationAr: 'يعيد الارتكاز الكرة للمدافع العكسي الذي يغير اتجاه اللعب فوراً بتمريرة قطرية طويلة إلى الجناح الآخر الحر.',
            narrationEn: 'The pivot bounces back to the weak-side defender, who switches play diagonally across the pitch into open space.',
            captionAr: 'تغيير اتجاه اللعب',
            captionEn: 'Switch Play Weak Side',
            explanationAr: 'تغيير الوجهة يعاقب ترحيل المنافس ويكشف نصف الملعب الفارغ.',
            explanationEn: 'Switching direction bypasses the entire ball-side pressing block.',
            durationShare: 0.26,
            keyEvents: [
              { actorId: thirdId, action: 'pass', targetActorId: secondId, summaryEn: 'Back-foot bounce to weak-side CB' },
              { actorId: secondId, action: 'pass', targetActorId: roles[4]?.id ?? secondId, summaryEn: 'Diagonal switch to right outlet' },
            ],
          },
          {
            beatOrder: 4,
            phaseKey: 'finish',
            titleAr: 'الاستلام الموجه والانطلاق للمرمى',
            titleEn: 'Open First Touch & Finish',
            narrationAr: 'يستلم الجناح العكسي بلمسة موجهة في المساحة، ثم يمرر للمهاجم المنطلق ليسدد مباشرة نحو المرمى.',
            narrationEn: 'The weak-side outlet controls into space and slips the bursting striker through for a decisive finish.',
            captionAr: 'اختراق وإنهاء الهجمة',
            captionEn: 'Receive, Drive & Finish',
            explanationAr: 'التحرك بدون كرة في التوقيت الصحيح يحول الخروج من الضغط لفرصة هدف.',
            explanationEn: 'Timed weak-side acceleration turns press escape directly into a clear shot.',
            durationShare: 0.24,
            keyEvents: [
              { actorId: roles[4]?.id ?? secondId, action: 'receive', summaryEn: 'Open-body control on weak flank' },
              { actorId: roles[4]?.id ?? secondId, action: 'pass', targetActorId: roles[5]?.id ?? secondId, summaryEn: 'Final feed into striker stride' },
              { actorId: roles[5]?.id ?? secondId, action: 'shoot', summaryEn: 'Instep strike on goal' },
            ],
          },
        ],
      };

    case 'winger-cut-inside-finish':
    default:
      return {
        conceptId: 'winger-cut-inside-finish',
        conceptLabelAr: 'اختراق الجناح لنصف المساحة وتمريرة الإنهاء',
        conceptLabelEn: 'Half-Space Winger Cut-Inside & Striker Finish',
        teachingObjectiveAr: scriptSnippet
          ? `تنفيذ التوجيه التكتيكي: ${scriptSnippet}`
          : 'اختراق الجناح من الخط للعمق ثم تمرير متزامن للمهاجم لتسديد مباشرة.',
        teachingObjectiveEn: scriptSnippet
          ? `Execute tactical focus: ${scriptSnippet}`
          : 'Winger drives inside into the half-space and supplies a timed pass for the striker to control and shoot.',
        beats: [
          {
            beatOrder: 1,
            phaseKey: 'setup',
            titleAr: 'اختراق الجناح من الطرف إلى العمق',
            titleEn: 'Winger Drives Diagonally Inside',
            narrationAr: 'ينطلق الجناح بالكرة من الخط الجانبي قاطعاً للعمق لفتح زاوية التمرير.',
            narrationEn: 'The winger carries from the touchline diagonally into the half-space while the striker times the pocket run.',
            captionAr: 'اختراق قطري بالمراوغة',
            captionEn: 'Diagonal Inside Carry',
            explanationAr: 'لمسات الجري المتقطعة تحفظ الكرة أمام القدم وتهيئ للتمرير.',
            explanationEn: 'Stride-synced touches keep the ball ahead without slowing the dribble.',
            durationShare: 0.36,
            keyEvents: [
              { actorId: firstId, action: 'dribble', pace: 'jog', summaryEn: 'Winger dribbles diagonally inside' },
              { actorId: secondId, action: 'move', pace: 'sprint', summaryEn: 'Striker attacks diagonal channel' },
            ],
          },
          {
            beatOrder: 2,
            phaseKey: 'progression',
            titleAr: 'تمريرة متزامنة ولمسة أولى موجهة',
            titleEn: 'Timed Pass & Cushioned First Touch',
            narrationAr: 'تمريرة متقنة في مسار المهاجم الذي يمتص سرعتها بلمسة أولى ناعمة للأمام.',
            narrationEn: 'A synchronized pass leads the striker, who absorbs the pace cleanly with a directional first touch.',
            captionAr: 'لمسة أولى في المسار',
            captionEn: 'Timed Pass & First Touch',
            explanationAr: 'امتصاص الكرة يفتح الجسم مباشرة نحو المرمى.',
            explanationEn: 'A cushioned first touch sets up the next stride toward goal.',
            durationShare: 0.32,
            keyEvents: [
              { actorId: firstId, action: 'pass', targetActorId: secondId, summaryEn: 'Diagonal pass into stride' },
              { actorId: secondId, action: 'receive', summaryEn: 'Cushioned first-touch trap' },
            ],
          },
          {
            beatOrder: 3,
            phaseKey: 'finish',
            titleAr: 'التقدم خطوة وإطلاق التسديدة',
            titleEn: 'Drive & Synchronized Strike',
            narrationAr: 'يتقدم المهاجم خطوة متزنة بالكرة ويسدد بقدمه اليمنى نحو المرمى.',
            narrationEn: 'The striker drives one step into the shooting window and strikes cleanly toward goal.',
            captionAr: 'إنهاء متزامن نحو المرمى',
            captionEn: 'Approach & Instep Strike',
            explanationAr: 'تثبيت القدم اليسرى يمنح توازناً كاملاً لحظة الركل.',
            explanationEn: 'Left plant-foot stabilization frames the right-foot strike cleanly.',
            durationShare: 0.32,
            keyEvents: [
              { actorId: secondId, action: 'dribble', pace: 'jog', summaryEn: 'Advance into shooting pocket' },
              { actorId: secondId, action: 'shoot', summaryEn: 'Synchronized instep strike' },
            ],
          },
        ],
      };
  }
}

/**
 * Validates and clamps any FootballProductionPlan (whether from local deterministic parser or Gemini server analysis)
 * so every beat, formation, role, and action obeys supported engine/mocap constraints.
 */
export function validateFootballProductionPlan(
  plan: FootballProductionPlan
): FootballProductionPlan {
  const safeDuration = Math.max(6, Math.min(40, Number(plan.targetDurationSec) || 10));
  const safeRoles = plan.roles.slice(0, 8);
  const validIds = new Set(safeRoles.map((r) => r.id));

  let shareSum = 0;
  const normalizedBeats = plan.beats.slice(0, 5).map((beat, idx) => {
    const share = Math.max(0.12, Number.isFinite(beat.durationShare) ? beat.durationShare : 0.33);
    shareSum += share;
    const validEvents = beat.keyEvents
      .filter((ev) => validIds.has(ev.actorId))
      .map((ev) => ({
        ...ev,
        targetActorId: ev.targetActorId && validIds.has(ev.targetActorId) ? ev.targetActorId : undefined,
      }));
    return {
      ...beat,
      beatOrder: idx + 1,
      durationShare: share,
      captionAr: beat.captionAr.replace(/[A-Za-z0-9_#-]{3,}/g, '').trim() || beat.titleAr,
      keyEvents: validEvents,
    };
  });

  const safeShareSum = shareSum > 0 ? shareSum : 1;
  const rescaledBeats = normalizedBeats.map((b) => ({
    ...b,
    durationShare: Number((b.durationShare / safeShareSum).toFixed(4)),
  }));

  const unsupportedSet = new Set<string>(plan.unsupportedRequests);
  for (const detector of UNSUPPORTED_ACTION_DETECTORS) {
    if (detector.pattern.test(plan.sourceScript)) {
      unsupportedSet.add(
        plan.language === 'ar' ? detector.labelAr : detector.labelEn
      );
    }
  }
  if (unsupportedSet.size > 0 && plan.uncertainties.length === 0) {
    plan.uncertainties.push(
      `Free mocap pack notes (${UNAVAILABLE_FREE_MOCAP_GAPS.length} documented gaps): adapted unsupported skills cleanly.`
    );
  }

  return {
    ...plan,
    targetDurationSec: safeDuration,
    roles: safeRoles,
    beats: rescaledBeats,
    unsupportedRequests: Array.from(unsupportedSet),
  };
}

/**
 * Deterministic Phase 8 Football Intelligence analyzer.
 * Parses arbitrary Arabic/English football scripts into validated tactical concepts, roles,
 * formations, movement beats, and narration/captions without fabricating unsupported clips.
 */
export function analyzeFootballScriptDeterministic(params: {
  script: string;
  targetDurationSec?: number;
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): FootballProductionPlan {
  const script = params.script.trim();
  const language: DirectorLanguage =
    params.language ?? (/[\u0600-\u06FF]/.test(script) ? 'ar' : 'en');
  const aspect: ProductionViewportAspect = params.aspect ?? '9:16';
  const targetDurationSec = Math.max(6, Math.min(40, Number(params.targetDurationSec) || 10));

  const formation = detectFormation(script);
  const { conceptId, confidence, uncertainties } = detectConcept(script);
  const roles = buildRolesForConcept(conceptId);
  const snippet = script.slice(0, 96).replace(/\s+/g, ' ').trim();
  const template = buildTemplateCopy(conceptId, script, roles);

  const unsupportedRequests: string[] = [];
  for (const d of UNSUPPORTED_ACTION_DETECTORS) {
    if (d.pattern.test(script)) {
      unsupportedRequests.push(language === 'ar' ? d.labelAr : d.labelEn);
    }
  }

  const rawPlan: FootballProductionPlan = {
    id: `plan_${Date.now().toString(36)}_${conceptId}`,
    sourceScript: script,
    language,
    targetDurationSec,
    aspect,
    ...template,
    homeFormation: formation.home,
    awayFormation: formation.away,
    interpretationConfidence: confidence,
    uncertainties,
    unsupportedRequests,
    analysisSource: 'deterministic-parser',
    roles,
  };

  return validateFootballProductionPlan(rawPlan);
}

/**
 * Server-backed Gemini Football Intelligence refinement with strict football-logic validation.
 * Calls POST /api/human-motion/analyze-script when online/configured; propagates server status or falls back cleanly.
 */
export async function analyzeFootballScriptWithAi(params: {
  script: string;
  targetDurationSec?: number;
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): Promise<{
  plan: FootballProductionPlan;
  usedGemini: boolean;
  note?: string;
}> {
  const baseline = analyzeFootballScriptDeterministic(params);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem('maydan-factory-byok-keys:v1');
        if (raw) {
          const parsed = JSON.parse(raw) as { gemini?: string };
          if (typeof parsed.gemini === 'string' && parsed.gemini.trim()) {
            headers['x-gemini-api-keys'] = parsed.gemini.trim();
          }
        }
      } catch {
        // Ignore storage read issues cleanly
      }
    }
    const res = await fetch('/api/human-motion/analyze-script', {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        script: params.script,
        durationSec: baseline.targetDurationSec,
        language: baseline.language,
        aspect: baseline.aspect,
        baselineConceptId: baseline.conceptId,
      }),
    });

    if (!res.ok) {
      return {
        plan: baseline,
        usedGemini: false,
        note: `Deterministic Football Intelligence active (AI endpoint HTTP ${res.status}).`,
      };
    }

    const payload = (await res.json()) as {
      ok?: boolean;
      note?: string;
      analysis?: {
        conceptId?: TacticalConceptId;
        conceptLabelAr?: string;
        conceptLabelEn?: string;
        teachingObjectiveAr?: string;
        teachingObjectiveEn?: string;
        homeFormation?: string;
        awayFormation?: string;
        interpretationConfidence?: FootballProductionPlan['interpretationConfidence'];
        uncertainties?: string[];
        beats?: Array<{
          titleAr?: string;
          titleEn?: string;
          narrationAr?: string;
          narrationEn?: string;
          captionAr?: string;
          captionEn?: string;
          explanationAr?: string;
          explanationEn?: string;
        }>;
      };
    };

    if (!payload.ok || !payload.analysis) {
      return {
        plan: baseline,
        usedGemini: false,
        note: payload.note ?? 'Deterministic Football Intelligence active.',
      };
    }

    const a = payload.analysis;
    const validConceptIds: TacticalConceptId[] = [
      'winger-cut-inside-finish',
      'third-man-penetration',
      'fullback-overlap-cross',
      'pressing-trap-counter',
      'high-line-recovery',
      'one-two-wall-pass',
      'central-switch-and-shoot',
      'press-escape-231',
      'press-escape-222',
      'goalkeeper-save-sequence',
      'defender-tackle-sequence',
      'aerial-header-finish',
    ];
    // Explicit goalkeeper/defender actions are safety-critical choreography intents:
    // do not let a generic Gemini concept override a deterministic action-bearing script.
    const requiresDefensiveActionConcept =
      baseline.conceptId === 'goalkeeper-save-sequence' ||
      baseline.conceptId === 'defender-tackle-sequence' ||
      baseline.conceptId === 'aerial-header-finish';
    const resolvedConcept =
      requiresDefensiveActionConcept
        ? baseline.conceptId
        : a.conceptId && validConceptIds.includes(a.conceptId)
          ? a.conceptId
          : baseline.conceptId;

    const mergedBaseline =
      resolvedConcept === baseline.conceptId
        ? baseline
        : analyzeFootballScriptDeterministic({
            ...params,
            script: `${resolvedConcept} ${params.script}`,
          });

    const enrichedBeats = mergedBaseline.beats.map((b, idx) => {
      const override = a.beats?.[idx];
      if (!override) return b;
      return {
        ...b,
        titleAr: override.titleAr?.trim() || b.titleAr,
        titleEn: override.titleEn?.trim() || b.titleEn,
        narrationAr: override.narrationAr?.trim() || b.narrationAr,
        narrationEn: override.narrationEn?.trim() || b.narrationEn,
        captionAr: override.captionAr?.trim() || b.captionAr,
        captionEn: override.captionEn?.trim() || b.captionEn,
        explanationAr: override.explanationAr?.trim() || b.explanationAr,
        explanationEn: override.explanationEn?.trim() || b.explanationEn,
      };
    });

    const mergedPlan = validateFootballProductionPlan({
      ...mergedBaseline,
      conceptLabelAr: a.conceptLabelAr?.trim() || mergedBaseline.conceptLabelAr,
      conceptLabelEn: a.conceptLabelEn?.trim() || mergedBaseline.conceptLabelEn,
      teachingObjectiveAr: a.teachingObjectiveAr?.trim() || mergedBaseline.teachingObjectiveAr,
      teachingObjectiveEn: a.teachingObjectiveEn?.trim() || mergedBaseline.teachingObjectiveEn,
      homeFormation: a.homeFormation?.trim() || mergedBaseline.homeFormation,
      awayFormation: a.awayFormation?.trim() || mergedBaseline.awayFormation,
      interpretationConfidence: a.interpretationConfidence ?? mergedBaseline.interpretationConfidence,
      uncertainties: Array.isArray(a.uncertainties) && a.uncertainties.length > 0
        ? a.uncertainties
        : mergedBaseline.uncertainties,
      analysisSource: 'gemini-server-validated',
      beats: enrichedBeats,
    });

    return {
      plan: mergedPlan,
      usedGemini: true,
      note: 'Gemini 4 Hydrogen Football Intelligence + Tactical Validator applied.',
    };
  } catch {
    return {
      plan: baseline,
      usedGemini: false,
      note: 'Deterministic Football Intelligence active (offline/timeout fallback).',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
