import {
  BeatEndsTuple,
  WATERMARK_HANDLE,
  resolveActiveCaptionChunk,
  resolveSceneWindow,
} from '../maydan6v6/beats';
import {
  BallVisual,
  Coord,
  CurvedArrowVisual,
  DashedLineVisual,
  FollowCardVisual,
  MaydanFrameState,
  PassPreviewArcVisual,
  PlayerCardFrameOverlay,
  SaveCardVisual,
  ShieldArcVisual,
  TokenVisual,
  TurfBadgeVisual,
  TurfZoneBoxVisual,
  VisionConeVisual,
} from '../maydan6v6/choreography';
import {
  BrandPack,
  PitchFormat,
  ProductionPackage18,
  ReelLanguage,
  SceneKeyframePlan,
  TacticalMoveId,
} from './types';
import { resolveLocalizedZoneLabel } from './bilingualEngine';
import {
  enforce6v6TeamNumbers,
  ensureArabicCanvasLabel,
  naturalizeArabicTacticalText,
  pickRoleFallbackNumber,
  resolve6v6PositionNumber,
  resolveStandardPositionNumber,
} from './tacticalTextRules';

export interface TacticalMoveSpec {
  id: TacticalMoveId;
  arabicName: string;
  category: 'attack' | 'defense' | 'transition' | 'set_piece' | 'morph';
  shortCue: string;
  keywords: string[];
  accentTone: 'gold' | 'emerald' | 'red';
  zoneBox?: { xMin: number; xMax: number; yMin: number; yMax: number; label: string; tone: 'gold' | 'emerald' | 'red' };
  /** Normalized waypoint movements for key gold roles (index 0 = primary actor, 1 = runner, 2 = support, 3 = rest-defense) */
  actorRuns: Array<{
    roleIndex: number; // 1..6 (0 is always GK)
    from: Coord;
    to: Coord;
    arrowColor?: 'gold' | 'emerald' | 'red' | 'white';
    dashed?: boolean;
  }>;
  /** Ball sequence segments (t in 0..1) */
  ballPath: Array<{ from: Coord; to: Coord; loftZ?: number }>;
  /** Optional defensive/tactical connecting link between two actor indices */
  linkPair?: [number, number, 'gold' | 'emerald' | 'red'];
  /** Optional shield anchor on a role index */
  shieldRoleIndex?: number;
  /** Optional opponent pressure focus */
  dangerOnActorIndex?: number;
  visionConeRoleIndex?: number;
}

/**
 * 32 Programmed Modular Tactical Moves (100% deterministic, realistic football coordinates, zero random scatter).
 */
export const TACTICAL_MOVES_LIBRARY: Record<TacticalMoveId, TacticalMoveSpec> = {
  third_man_combination: {
    id: 'third_man_combination',
    arabicName: 'تمريرة الرجل الثالث',
    category: 'attack',
    shortCue: 'تمرير عمودي ← سقوط مهاجم ← انطلاق الثالث',
    keywords: ['رجل ثالث', 'ثالث', 'الجدار', 'كسر الخط', 'عمق'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.36, xMax: 0.68, yMin: 0.24, yMax: 0.44, label: 'مساحة الرجل الثالث', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 1, from: { x: 0.32, y: 0.72 }, to: { x: 0.36, y: 0.66 } },
      { roleIndex: 4, from: { x: 0.54, y: 0.28 }, to: { x: 0.50, y: 0.40 }, arrowColor: 'gold', dashed: true },
      { roleIndex: 3, from: { x: 0.72, y: 0.56 }, to: { x: 0.56, y: 0.28 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.34, y: 0.70 }, to: { x: 0.50, y: 0.40 }, loftZ: 0.015 },
      { from: { x: 0.50, y: 0.40 }, to: { x: 0.56, y: 0.28 }, loftZ: 0.01 },
    ],
    linkPair: [3, 4, 'emerald'],
  },
  fullback_overlap: {
    id: 'fullback_overlap',
    arabicName: 'انطلاق الظهير من الخلف (Overlap)',
    category: 'attack',
    shortCue: 'دخول الجناح للداخل ← تفريغ الخط للظهير',
    keywords: ['ظهير', 'اوفرلاب', 'أوفرلاب', 'طرف', 'جناح', 'خط'],
    accentTone: 'gold',
    zoneBox: { xMin: 0.74, xMax: 0.94, yMin: 0.20, yMax: 0.52, label: 'ممر الطرف المفتوح', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 3, from: { x: 0.80, y: 0.46 }, to: { x: 0.64, y: 0.38 }, arrowColor: 'gold', dashed: true },
      { roleIndex: 2, from: { x: 0.82, y: 0.72 }, to: { x: 0.88, y: 0.28 }, arrowColor: 'emerald' },
      { roleIndex: 1, from: { x: 0.24, y: 0.74 }, to: { x: 0.42, y: 0.72 }, arrowColor: 'gold', dashed: true },
    ],
    ballPath: [
      { from: { x: 0.64, y: 0.38 }, to: { x: 0.86, y: 0.30 }, loftZ: 0.018 },
      { from: { x: 0.86, y: 0.30 }, to: { x: 0.54, y: 0.22 }, loftZ: 0.02 },
    ],
    shieldRoleIndex: 1,
  },
  central_channel_lock: {
    id: 'central_channel_lock',
    arabicName: 'إغلاق العمق وإجبار الخصم للطرف',
    category: 'defense',
    shortCue: 'تضييق المربع الوسطي ← إغلاق زاوية التمرير العمودي',
    keywords: ['عمق', 'اغلاق', 'إغلاق', 'طرف', 'تضييق', 'دفاع'],
    accentTone: 'red',
    zoneBox: { xMin: 0.34, xMax: 0.66, yMin: 0.38, yMax: 0.64, label: 'العمق مغلق 🔒', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 2, from: { x: 0.32, y: 0.56 }, to: { x: 0.42, y: 0.52 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.68, y: 0.56 }, to: { x: 0.58, y: 0.52 }, arrowColor: 'emerald' },
      { roleIndex: 4, from: { x: 0.50, y: 0.38 }, to: { x: 0.46, y: 0.42 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.28 }, to: { x: 0.84, y: 0.34 }, loftZ: 0.015 },
    ],
    linkPair: [2, 3, 'emerald'],
    shieldRoleIndex: 2,
  },
  touchline_pressing_trap: {
    id: 'touchline_pressing_trap',
    arabicName: 'فخ مصيدة الضغط على الخط',
    category: 'defense',
    shortCue: 'الخط الجانبي مدافع إضافي ← إغلاق كل زوايا العودة',
    keywords: ['مصيدة', 'فخ', 'ضغط', 'خط جانبي', 'قطع', 'استخلاص'],
    accentTone: 'red',
    zoneBox: { xMin: 0.72, xMax: 0.96, yMin: 0.32, yMax: 0.62, label: 'مصيدة الضغط ⚡', tone: 'red' },
    actorRuns: [
      { roleIndex: 4, from: { x: 0.54, y: 0.34 }, to: { x: 0.78, y: 0.44 }, arrowColor: 'red' },
      { roleIndex: 3, from: { x: 0.66, y: 0.58 }, to: { x: 0.78, y: 0.54 }, arrowColor: 'gold' },
      { roleIndex: 2, from: { x: 0.42, y: 0.62 }, to: { x: 0.62, y: 0.50 }, arrowColor: 'emerald', dashed: true },
    ],
    ballPath: [
      { from: { x: 0.52, y: 0.26 }, to: { x: 0.86, y: 0.46 }, loftZ: 0.01 },
      { from: { x: 0.86, y: 0.46 }, to: { x: 0.62, y: 0.44 }, loftZ: 0.015 },
    ],
    visionConeRoleIndex: 4,
  },
  blind_side_ghost_run: {
    id: 'blind_side_ghost_run',
    arabicName: 'تحرك النقطة العمياء خلف المدافع',
    category: 'attack',
    shortCue: 'خروج عن مجال رؤية المدافع ← قطع قطري لحظة التمرير',
    keywords: ['نقطة عمياء', 'عمياء', 'خلف المدافع', 'مراوغة', 'بدون كرة', 'رقابة'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.52, xMax: 0.78, yMin: 0.16, yMax: 0.34, label: 'النقطة العمياء', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 4, from: { x: 0.56, y: 0.38 }, to: { x: 0.68, y: 0.20 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.28, y: 0.54 }, to: { x: 0.36, y: 0.44 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.36, y: 0.44 }, to: { x: 0.68, y: 0.20 }, loftZ: 0.032 },
    ],
    visionConeRoleIndex: 4,
  },
  cover_shadow_escape: {
    id: 'cover_shadow_escape',
    arabicName: 'الهروب من ظل التغطية (Cover Shadow)',
    category: 'attack',
    shortCue: 'خطوتان جانبيتان خارج ظل المراقب ← استلام بنصف التفاف',
    keywords: ['ظل', 'تغطية', 'استلام', 'زاوية تمرير', 'محور', 'ارتكاز'],
    accentTone: 'gold',
    zoneBox: { xMin: 0.44, xMax: 0.68, yMin: 0.44, yMax: 0.62, label: 'زاوية استلام حرة', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 2, from: { x: 0.50, y: 0.56 }, to: { x: 0.62, y: 0.50 }, arrowColor: 'emerald' },
      { roleIndex: 1, from: { x: 0.46, y: 0.76 }, to: { x: 0.48, y: 0.74 } },
    ],
    ballPath: [
      { from: { x: 0.48, y: 0.74 }, to: { x: 0.62, y: 0.50 }, loftZ: 0.01 },
      { from: { x: 0.62, y: 0.50 }, to: { x: 0.52, y: 0.26 }, loftZ: 0.02 },
    ],
    shieldRoleIndex: 2,
  },
  morph_321_to_222: {
    id: 'morph_321_to_222',
    arabicName: 'تحوّل 3-2-1 إلى 2-2-2 / 2-3-1',
    category: 'morph',
    shortCue: 'صعود ظهير الكرة ← إغلاق الظهير العكسي ← توازن رباعي',
    keywords: ['3-2-1', '2-2-2', '2-3-1', 'تحول', 'تحوّل', 'تشكيلة', 'خطة'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 2, from: { x: 0.78, y: 0.74 }, to: { x: 0.84, y: 0.36 }, arrowColor: 'gold' },
      { roleIndex: 1, from: { x: 0.22, y: 0.74 }, to: { x: 0.36, y: 0.74 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.64, y: 0.52 }, to: { x: 0.62, y: 0.28 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.74 }, to: { x: 0.82, y: 0.44 }, loftZ: 0.015 },
      { from: { x: 0.82, y: 0.44 }, to: { x: 0.62, y: 0.28 }, loftZ: 0.016 },
    ],
    linkPair: [1, 2, 'gold'],
  },
  rest_defense_4man_wall: {
    id: 'rest_defense_4man_wall',
    arabicName: 'تغطية الارتداد وتأمين المرتدة',
    category: 'defense',
    shortCue: 'بقاء محور ومدافعين خلف الكرة ← قتل المرتدة في مهدها',
    keywords: ['مرتدة', 'ارتداد', 'تغطية', 'ظهر', 'تأمين', 'حائط'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.26, xMax: 0.74, yMin: 0.58, yMax: 0.78, label: 'درع التأمين الخلفي', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 1, from: { x: 0.24, y: 0.70 }, to: { x: 0.38, y: 0.72 }, arrowColor: 'emerald' },
      { roleIndex: 2, from: { x: 0.76, y: 0.70 }, to: { x: 0.62, y: 0.72 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.52, y: 0.44 }, to: { x: 0.50, y: 0.58 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.54, y: 0.36 }, to: { x: 0.50, y: 0.54 }, loftZ: 0.01 },
    ],
    linkPair: [1, 2, 'emerald'],
    shieldRoleIndex: 3,
  },
  corner_near_post_flick: {
    id: 'corner_near_post_flick',
    arabicName: 'جملة الركنية — لمسة القائم القريب',
    category: 'set_piece',
    shortCue: 'كتلة تشتيت بالمنتصف ← قطع للقائم القريب ولمسة للبعيد',
    keywords: ['ركنية', 'ركنيات', 'قائم', 'ثابتة', 'كرات ثابتة'],
    accentTone: 'gold',
    zoneBox: { xMin: 0.52, xMax: 0.76, yMin: 0.12, yMax: 0.26, label: 'منطقة اللمسة الأولى', tone: 'gold' },
    actorRuns: [
      { roleIndex: 4, from: { x: 0.52, y: 0.30 }, to: { x: 0.64, y: 0.18 }, arrowColor: 'gold' },
      { roleIndex: 3, from: { x: 0.36, y: 0.28 }, to: { x: 0.40, y: 0.16 }, arrowColor: 'emerald' },
      { roleIndex: 2, from: { x: 0.50, y: 0.50 }, to: { x: 0.50, y: 0.48 } },
    ],
    ballPath: [
      { from: { x: 0.94, y: 0.08 }, to: { x: 0.64, y: 0.18 }, loftZ: 0.06 },
      { from: { x: 0.64, y: 0.18 }, to: { x: 0.40, y: 0.16 }, loftZ: 0.03 },
    ],
    shieldRoleIndex: 2,
  },
  kickoff_direct_diagonal: {
    id: 'kickoff_direct_diagonal',
    arabicName: 'جملة ضربة البداية السريعة',
    category: 'set_piece',
    shortCue: 'تمرير للخلف ← سحب خط الخصم ← قطرية خلف الجناح',
    keywords: ['ضربة بداية', 'بداية', 'سنترة', 'انطلاق'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 4, from: { x: 0.50, y: 0.50 }, to: { x: 0.56, y: 0.24 }, arrowColor: 'gold' },
      { roleIndex: 3, from: { x: 0.80, y: 0.50 }, to: { x: 0.76, y: 0.22 }, arrowColor: 'emerald' },
      { roleIndex: 1, from: { x: 0.46, y: 0.68 }, to: { x: 0.48, y: 0.64 } },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.50 }, to: { x: 0.48, y: 0.64 }, loftZ: 0.01 },
      { from: { x: 0.48, y: 0.64 }, to: { x: 0.76, y: 0.22 }, loftZ: 0.055 },
    ],
  },
  throw_in_overload: {
    id: 'throw_in_overload',
    arabicName: 'جملة رمية التماس (الأوت) والمثلث العكسي',
    category: 'set_piece',
    shortCue: 'لاعب يسحب للخط ← آخر يفرّغ ← تمريرة عكسية للعمق',
    keywords: ['اوت', 'أوت', 'تماس', 'رمية'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.62, xMax: 0.88, yMin: 0.34, yMax: 0.56, label: 'مثلث رمية التماس', tone: 'gold' },
    actorRuns: [
      { roleIndex: 3, from: { x: 0.78, y: 0.46 }, to: { x: 0.88, y: 0.36 }, arrowColor: 'gold' },
      { roleIndex: 4, from: { x: 0.68, y: 0.32 }, to: { x: 0.78, y: 0.46 }, arrowColor: 'emerald' },
      { roleIndex: 2, from: { x: 0.52, y: 0.58 }, to: { x: 0.62, y: 0.44 }, arrowColor: 'emerald', dashed: true },
    ],
    ballPath: [
      { from: { x: 0.96, y: 0.46 }, to: { x: 0.78, y: 0.46 }, loftZ: 0.04 },
      { from: { x: 0.78, y: 0.46 }, to: { x: 0.62, y: 0.44 }, loftZ: 0.01 },
    ],
  },
  split_cb_buildup: {
    id: 'split_cb_buildup',
    arabicName: 'فتح قلبي الدفاع للبناء من الخلف',
    category: 'attack',
    shortCue: 'توسيع العرض بالخلف ← تفكيك ضغط المهاجمين الاثنين',
    keywords: ['بناء', 'خروج بالكرة', 'قلب الدفاع', 'توسيع', 'ضغط عالي'],
    accentTone: 'emerald',
    actorRuns: [
      { roleIndex: 1, from: { x: 0.38, y: 0.76 }, to: { x: 0.22, y: 0.78 }, arrowColor: 'emerald' },
      { roleIndex: 2, from: { x: 0.62, y: 0.76 }, to: { x: 0.78, y: 0.78 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.50, y: 0.56 }, to: { x: 0.50, y: 0.66 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.88 }, to: { x: 0.24, y: 0.78 }, loftZ: 0.01 },
      { from: { x: 0.24, y: 0.78 }, to: { x: 0.50, y: 0.64 }, loftZ: 0.015 },
    ],
    linkPair: [1, 2, 'gold'],
  },
  half_space_cutback: {
    id: 'half_space_cutback',
    arabicName: 'اختراق نصف المساحة والعرضية الخلفية',
    category: 'attack',
    shortCue: 'ركض داخل نصف المساحة ← تمريرة أرضية للقادم من الخلف',
    keywords: ['نصف مساحة', 'عرضية', 'كاتباك', 'تراجع', 'صندوق'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.60, xMax: 0.76, yMin: 0.16, yMax: 0.38, label: 'نصف المساحة القاتلة', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 3, from: { x: 0.74, y: 0.44 }, to: { x: 0.70, y: 0.18 }, arrowColor: 'emerald' },
      { roleIndex: 4, from: { x: 0.50, y: 0.26 }, to: { x: 0.42, y: 0.18 }, arrowColor: 'gold', dashed: true },
      { roleIndex: 2, from: { x: 0.46, y: 0.50 }, to: { x: 0.54, y: 0.26 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.70, y: 0.18 }, to: { x: 0.54, y: 0.26 }, loftZ: 0.01 },
      { from: { x: 0.54, y: 0.26 }, to: { x: 0.50, y: 0.08 }, loftZ: 0.022 },
    ],
  },
  inverted_winger_pin: {
    id: 'inverted_winger_pin',
    arabicName: 'تثبيت المدافع بالجناح العكسي',
    category: 'attack',
    shortCue: 'تثبيت الظهير في الوسط ← خلق 1 ضد 1 على الطرف',
    keywords: ['جناح عكسي', 'تثبيت', 'واحد ضد واحد', '1v1', 'عزل'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 3, from: { x: 0.82, y: 0.36 }, to: { x: 0.64, y: 0.30 }, arrowColor: 'gold' },
      { roleIndex: 2, from: { x: 0.52, y: 0.52 }, to: { x: 0.84, y: 0.32 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.48, y: 0.60 }, to: { x: 0.84, y: 0.32 }, loftZ: 0.03 },
    ],
  },
  false9_drop_space_attack: {
    id: 'false9_drop_space_attack',
    arabicName: 'سقوط المهاجم الوهمي وهجوم الجناح للعمق',
    category: 'attack',
    shortCue: 'سحب قلب الدفاع للوسط ← انطلاق الجناح خلفه مباشرة',
    keywords: ['مهاجم وهمي', 'سقوط', 'سحب المدافع', 'ظهر الدفاع', 'انفراد'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.38, xMax: 0.62, yMin: 0.16, yMax: 0.34, label: 'فراغ خلف قلب الدفاع', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 4, from: { x: 0.50, y: 0.24 }, to: { x: 0.50, y: 0.44 }, arrowColor: 'gold', dashed: true },
      { roleIndex: 3, from: { x: 0.80, y: 0.38 }, to: { x: 0.54, y: 0.20 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.34, y: 0.60 }, to: { x: 0.50, y: 0.44 }, loftZ: 0.015 },
      { from: { x: 0.50, y: 0.44 }, to: { x: 0.54, y: 0.20 }, loftZ: 0.025 },
    ],
  },
  high_line_offside_trap: {
    id: 'high_line_offside_trap',
    arabicName: 'خط الدفاع المتقدم وضبط التسلل',
    category: 'defense',
    shortCue: 'خطوة واحدة جماعية للأمام لحظة انخفاض رأس الممرر',
    keywords: ['تسلل', 'خط عالي', 'دفاع متقدم', 'إشارة الضغط'],
    accentTone: 'red',
    actorRuns: [
      { roleIndex: 1, from: { x: 0.32, y: 0.64 }, to: { x: 0.32, y: 0.52 }, arrowColor: 'gold' },
      { roleIndex: 2, from: { x: 0.68, y: 0.64 }, to: { x: 0.68, y: 0.52 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.32 }, to: { x: 0.56, y: 0.60 }, loftZ: 0.04 },
    ],
    linkPair: [1, 2, 'red'],
  },
  counter_press_5sec: {
    id: 'counter_press_5sec',
    arabicName: 'الضغط العكسي خلال 5 ثوانٍ بعد الفقدان',
    category: 'transition',
    shortCue: 'أقرب 3 لاعبين يغلقون مثلث الكرة فوراً قبل المرتدة',
    keywords: ['ضغط عكسي', 'فقدان', '5 ثواني', 'خمس ثواني', 'استرجاع'],
    accentTone: 'red',
    zoneBox: { xMin: 0.36, xMax: 0.66, yMin: 0.30, yMax: 0.52, label: 'قفص الاسترجاع الفوري', tone: 'red' },
    actorRuns: [
      { roleIndex: 4, from: { x: 0.52, y: 0.24 }, to: { x: 0.50, y: 0.38 }, arrowColor: 'red' },
      { roleIndex: 3, from: { x: 0.72, y: 0.42 }, to: { x: 0.58, y: 0.42 }, arrowColor: 'red' },
      { roleIndex: 2, from: { x: 0.30, y: 0.48 }, to: { x: 0.42, y: 0.44 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.40 }, to: { x: 0.50, y: 0.42 }, loftZ: 0.005 },
    ],
  },
  diamond_rotation_121: {
    id: 'diamond_rotation_121',
    arabicName: 'دوران المعيّن (1-2-1) في الخماسي',
    category: 'morph',
    shortCue: 'تمرير ← تبديل مراكز دائري مستمر يربك المراقبة الفردية',
    keywords: ['خماسي', '1-2-1', 'معين', 'دوران', '5v5'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 1, from: { x: 0.50, y: 0.74 }, to: { x: 0.76, y: 0.54 }, arrowColor: 'gold' },
      { roleIndex: 3, from: { x: 0.76, y: 0.52 }, to: { x: 0.50, y: 0.26 }, arrowColor: 'emerald' },
      { roleIndex: 4, from: { x: 0.50, y: 0.26 }, to: { x: 0.24, y: 0.52 }, arrowColor: 'gold', dashed: true },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.74 }, to: { x: 0.24, y: 0.52 }, loftZ: 0.01 },
      { from: { x: 0.24, y: 0.52 }, to: { x: 0.50, y: 0.26 }, loftZ: 0.015 },
    ],
    linkPair: [1, 3, 'gold'],
  },
  back_post_isolation: {
    id: 'back_post_isolation',
    arabicName: 'عزل القائم البعيد بالطرف العكسي',
    category: 'attack',
    shortCue: 'حمل الكرة يميناً لجذب 4 مدافعين ← تحويل مفاجئ للبعيد',
    keywords: ['قائم بعيد', 'طرف عكسي', 'عزل', 'تحويل اللعب'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.14, xMax: 0.36, yMin: 0.16, yMax: 0.36, label: 'القائم البعيد فارغ', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 3, from: { x: 0.78, y: 0.44 }, to: { x: 0.80, y: 0.36 }, arrowColor: 'gold' },
      { roleIndex: 2, from: { x: 0.22, y: 0.44 }, to: { x: 0.24, y: 0.22 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.80, y: 0.36 }, to: { x: 0.24, y: 0.22 }, loftZ: 0.055 },
    ],
  },
  switch_of_play_diagonal: {
    id: 'switch_of_play_diagonal',
    arabicName: 'تغيير اتجاه اللعب بقطرية سريعة',
    category: 'attack',
    shortCue: 'تمريرتان يميناً لجمع الخصم ← قطرية تكسر التكتل فوراً',
    keywords: ['تغيير اتجاه', 'قطرية', 'تكتل', 'فك التكتل', 'عرض الملعب'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 1, from: { x: 0.64, y: 0.66 }, to: { x: 0.54, y: 0.62 } },
      { roleIndex: 2, from: { x: 0.20, y: 0.52 }, to: { x: 0.16, y: 0.34 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.80, y: 0.56 }, to: { x: 0.54, y: 0.62 }, loftZ: 0.01 },
      { from: { x: 0.54, y: 0.62 }, to: { x: 0.16, y: 0.34 }, loftZ: 0.048 },
    ],
  },
  decoy_run_opening_lane: {
    id: 'decoy_run_opening_lane',
    arabicName: 'ركض التمويه لفتح ممر التمرير',
    category: 'attack',
    shortCue: 'اللاعب الأول يركض ليسحب المراقب ← الممر يُفتح للزميل',
    keywords: ['تمويه', 'تفريغ', 'سحب', 'ممر', 'فتح مساحة'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.42, xMax: 0.60, yMin: 0.22, yMax: 0.48, label: 'ممر مفتوح بالتضحية', tone: 'emerald' },
    actorRuns: [
      { roleIndex: 4, from: { x: 0.50, y: 0.32 }, to: { x: 0.74, y: 0.28 }, arrowColor: 'gold', dashed: true },
      { roleIndex: 3, from: { x: 0.44, y: 0.56 }, to: { x: 0.52, y: 0.26 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.48, y: 0.72 }, to: { x: 0.52, y: 0.26 }, loftZ: 0.018 },
    ],
  },
  flank_2v1_overload: {
    id: 'flank_2v1_overload',
    arabicName: 'تفوّق عددي 2 ضد 1 على الطرف',
    category: 'attack',
    shortCue: 'تثبيت المدافع بحامل الكرة ← قرار تمرير لحظة التردد',
    keywords: ['2 ضد 1', 'تفوق عددي', 'طرف', 'ثنائية'],
    accentTone: 'gold',
    zoneBox: { xMin: 0.68, xMax: 0.92, yMin: 0.28, yMax: 0.52, label: 'تفوّق 2 ضد 1 ⚡', tone: 'gold' },
    actorRuns: [
      { roleIndex: 3, from: { x: 0.74, y: 0.54 }, to: { x: 0.76, y: 0.40 }, arrowColor: 'gold' },
      { roleIndex: 2, from: { x: 0.86, y: 0.62 }, to: { x: 0.88, y: 0.32 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.76, y: 0.40 }, to: { x: 0.88, y: 0.32 }, loftZ: 0.012 },
    ],
  },
  goalkeeper_plus_one: {
    id: 'goalkeeper_plus_one',
    arabicName: 'تفعيل الحارس كلاعب إضافي (+1)',
    category: 'attack',
    shortCue: 'صعود الحارس خطوتين ← كسر ضغط رجل لرجل بالزيادة العددية',
    keywords: ['حارس', 'لاعب اضافي', '+1', 'تحت الضغط', 'خروج'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 1, from: { x: 0.24, y: 0.74 }, to: { x: 0.18, y: 0.66 }, arrowColor: 'emerald' },
      { roleIndex: 2, from: { x: 0.76, y: 0.74 }, to: { x: 0.82, y: 0.66 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.22, y: 0.74 }, to: { x: 0.50, y: 0.84 }, loftZ: 0.008 },
      { from: { x: 0.50, y: 0.84 }, to: { x: 0.80, y: 0.66 }, loftZ: 0.018 },
    ],
  },
  box_midfield_superiority: {
    id: 'box_midfield_superiority',
    arabicName: 'مربع الوسط والسيطرة العددية 4 ضد 3',
    category: 'morph',
    shortCue: 'تشكيل مربع بالمنتصف يفرض تفوقاً دائماً في زوايا التمرير',
    keywords: ['مربع', 'وسط', 'سيطرة', 'مثلثات', '4 ضد 3'],
    accentTone: 'emerald',
    zoneBox: { xMin: 0.34, xMax: 0.66, yMin: 0.38, yMax: 0.64, label: 'مربع السيطرة', tone: 'gold' },
    actorRuns: [
      { roleIndex: 1, from: { x: 0.34, y: 0.66 }, to: { x: 0.38, y: 0.58 }, arrowColor: 'gold' },
      { roleIndex: 2, from: { x: 0.66, y: 0.66 }, to: { x: 0.62, y: 0.58 }, arrowColor: 'gold' },
      { roleIndex: 3, from: { x: 0.64, y: 0.44 }, to: { x: 0.60, y: 0.42 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.38, y: 0.58 }, to: { x: 0.60, y: 0.42 }, loftZ: 0.014 },
    ],
    linkPair: [1, 2, 'gold'],
  },
  mid_block_compact_shift: {
    id: 'mid_block_compact_shift',
    arabicName: 'التحرك الجماعي للكتلة المتوسطة',
    category: 'defense',
    shortCue: 'المسافات ثابتة (10 أمتار) ← ترحيل كامل مع حركة الكرة',
    keywords: ['كتلة', 'ترحيل', 'تنظيم دفاعي', 'مسافات', 'ترابط'],
    accentTone: 'emerald',
    actorRuns: [
      { roleIndex: 1, from: { x: 0.28, y: 0.68 }, to: { x: 0.40, y: 0.66 }, arrowColor: 'emerald' },
      { roleIndex: 2, from: { x: 0.58, y: 0.68 }, to: { x: 0.70, y: 0.66 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.44, y: 0.52 }, to: { x: 0.58, y: 0.50 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.42, y: 0.32 }, to: { x: 0.74, y: 0.36 }, loftZ: 0.015 },
    ],
    linkPair: [1, 2, 'emerald'],
  },
  fast_vertical_counter_3v2: {
    id: 'fast_vertical_counter_3v2',
    arabicName: 'المرتدة العمودية السريعة (3 ضد 2)',
    category: 'transition',
    shortCue: 'حامل الكرة يضغط العمق ← الجناحان يفتحان زاويتين قاتلتين',
    keywords: ['مرتدة', '3 ضد 2', 'تحول هجومي', 'انطلاق سريع', 'هجمة مرتدة'],
    accentTone: 'red',
    actorRuns: [
      { roleIndex: 2, from: { x: 0.50, y: 0.66 }, to: { x: 0.50, y: 0.40 }, arrowColor: 'gold' },
      { roleIndex: 3, from: { x: 0.74, y: 0.58 }, to: { x: 0.80, y: 0.24 }, arrowColor: 'emerald' },
      { roleIndex: 4, from: { x: 0.26, y: 0.58 }, to: { x: 0.22, y: 0.24 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.64 }, to: { x: 0.50, y: 0.40 }, loftZ: 0.008 },
      { from: { x: 0.50, y: 0.40 }, to: { x: 0.80, y: 0.24 }, loftZ: 0.02 },
    ],
  },
  wall_pass_give_and_go: {
    id: 'wall_pass_give_and_go',
    arabicName: 'الـ ون-تو (خذ وهات) لكسر المراقب',
    category: 'attack',
    shortCue: 'تمرير سريع وانطلاق فوري خلف كتف المدافع دون توقف',
    keywords: ['ون تو', 'خذ وهات', 'لمسة واحدة', 'تجاوز', 'ثنائية'],
    accentTone: 'emerald',
    actorRuns: [
      { roleIndex: 2, from: { x: 0.38, y: 0.56 }, to: { x: 0.44, y: 0.30 }, arrowColor: 'emerald' },
      { roleIndex: 4, from: { x: 0.58, y: 0.42 }, to: { x: 0.56, y: 0.44 } },
    ],
    ballPath: [
      { from: { x: 0.38, y: 0.56 }, to: { x: 0.56, y: 0.44 }, loftZ: 0.01 },
      { from: { x: 0.56, y: 0.44 }, to: { x: 0.44, y: 0.30 }, loftZ: 0.012 },
    ],
  },
  underlap_inside_channel: {
    id: 'underlap_inside_channel',
    arabicName: 'الاختراق الداخلي (Underlap)',
    category: 'attack',
    shortCue: 'الجناح يثبت على الخط ← لاعب الوسط يخترق من الداخل',
    keywords: ['اندرلاب', 'أندرلاب', 'اختراق داخلي', 'داخل الطرف'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 3, from: { x: 0.84, y: 0.40 }, to: { x: 0.86, y: 0.36 } },
      { roleIndex: 2, from: { x: 0.64, y: 0.58 }, to: { x: 0.72, y: 0.24 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.86, y: 0.36 }, to: { x: 0.72, y: 0.24 }, loftZ: 0.016 },
    ],
  },
  free_kick_decoy_wall: {
    id: 'free_kick_decoy_wall',
    arabicName: 'جملة الركلة الحرة — فك الحائط بالتمريرة السريعة',
    category: 'set_piece',
    shortCue: 'تمويه بالتسديد ← تمريرة أرضية جانبية بجانب الحائط',
    keywords: ['فاول', 'ركلة حرة', 'حائط', 'ضربة حرة'],
    accentTone: 'gold',
    actorRuns: [
      { roleIndex: 4, from: { x: 0.58, y: 0.34 }, to: { x: 0.70, y: 0.22 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.46, y: 0.36 }, to: { x: 0.48, y: 0.34 } },
    ],
    ballPath: [
      { from: { x: 0.48, y: 0.34 }, to: { x: 0.70, y: 0.22 }, loftZ: 0.01 },
      { from: { x: 0.70, y: 0.22 }, to: { x: 0.50, y: 0.08 }, loftZ: 0.025 },
    ],
  },
  rest_defense_pivot_anchor: {
    id: 'rest_defense_pivot_anchor',
    arabicName: 'تثبيت الارتكاز لحماية ظهر الهجوم',
    category: 'defense',
    shortCue: 'بقاء لاعب الارتكاز كصمام أمان يقطع أول تمريرة مرتدة',
    keywords: ['ارتكاز', 'محور', 'صمام امان', 'ثبات', 'توازن'],
    accentTone: 'emerald',
    actorRuns: [
      { roleIndex: 2, from: { x: 0.50, y: 0.58 }, to: { x: 0.50, y: 0.54 }, arrowColor: 'emerald' },
      { roleIndex: 3, from: { x: 0.64, y: 0.46 }, to: { x: 0.68, y: 0.26 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.50, y: 0.54 }, to: { x: 0.68, y: 0.26 }, loftZ: 0.018 },
    ],
    shieldRoleIndex: 2,
  },
  pressing_cue_bad_backpass: {
    id: 'pressing_cue_bad_backpass',
    arabicName: 'إشارة الضغط على التمريرة الخلفية',
    category: 'transition',
    shortCue: 'الضغط يبدأ لحظة استلام المدافع وظهره للملعب',
    keywords: ['إشارة ضغط', 'تمريرة خلفية', 'ظهره للملعب', 'ضغط عالي', 'توقيت الضغط'],
    accentTone: 'red',
    actorRuns: [
      { roleIndex: 4, from: { x: 0.52, y: 0.42 }, to: { x: 0.46, y: 0.24 }, arrowColor: 'red' },
      { roleIndex: 3, from: { x: 0.74, y: 0.48 }, to: { x: 0.70, y: 0.30 }, arrowColor: 'gold' },
      { roleIndex: 2, from: { x: 0.28, y: 0.48 }, to: { x: 0.30, y: 0.32 }, arrowColor: 'gold' },
    ],
    ballPath: [
      { from: { x: 0.52, y: 0.36 }, to: { x: 0.46, y: 0.22 }, loftZ: 0.01 },
    ],
    dangerOnActorIndex: 4,
  },
  double_pivot_screen: {
    id: 'double_pivot_screen',
    arabicName: 'ثنائي الارتكاز وتبادل التغطية',
    category: 'defense',
    shortCue: 'أحدهما يخرج للضغط والآخر يغطي ظهره فوراً بلا فجوة',
    keywords: ['ارتكاز مزدوج', 'ثنائي', 'تغطية الظهر', 'ميزان'],
    accentTone: 'emerald',
    actorRuns: [
      { roleIndex: 2, from: { x: 0.40, y: 0.56 }, to: { x: 0.44, y: 0.42 }, arrowColor: 'gold' },
      { roleIndex: 3, from: { x: 0.62, y: 0.56 }, to: { x: 0.50, y: 0.60 }, arrowColor: 'emerald' },
    ],
    ballPath: [
      { from: { x: 0.46, y: 0.36 }, to: { x: 0.44, y: 0.42 }, loftZ: 0.01 },
    ],
    linkPair: [2, 3, 'emerald'],
    shieldRoleIndex: 3,
  },
};

export const TACTICAL_MOVE_LIST: TacticalMoveSpec[] = Object.values(TACTICAL_MOVES_LIBRARY);

export function getTacticalMoveCount(): number {
  return TACTICAL_MOVE_LIST.length;
}

/**
 * Matches an Arabic sentence to the most accurate programmed tactical move from the 32-move library.
 */
export function matchArabicTextToMove(text: string, fallbackIndex = 0): TacticalMoveId {
  const lower = text.toLowerCase();
  let bestId: TacticalMoveId | null = null;
  let bestHits = 0;

  for (const move of TACTICAL_MOVE_LIST) {
    let hits = 0;
    for (const kw of move.keywords) {
      if (lower.includes(kw.toLowerCase())) {
        hits += kw.length >= 4 ? 2 : 1;
      }
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestId = move.id;
    }
  }

  if (bestId) return bestId;
  return TACTICAL_MOVE_LIST[fallbackIndex % TACTICAL_MOVE_LIST.length]!.id;
}

/**
 * Computes Word-Proportional Auto-Sync beat ends for any uploaded audio duration.
 */
export function computeWordProportionalSceneBeats(
  voiceLines: readonly string[],
  totalDurationSec: number
): BeatEndsTuple {
  const safeTotal = Math.max(8, Number.isFinite(totalDurationSec) ? totalDurationSec : 32);
  const count = Math.max(1, voiceLines.length);
  const weights = voiceLines.map((line) => {
    const words = line.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(2, words);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || count;
  const ends: number[] = [];
  let acc = 0;
  for (let i = 0; i < count; i++) {
    acc += weights[i]!;
    if (i === count - 1) {
      ends.push(Number(safeTotal.toFixed(2)));
    } else {
      const prev = i === 0 ? 0 : ends[i - 1]!;
      const remainingScenes = count - 1 - i;
      const maxAllowed = safeTotal - remainingScenes * 1.0;
      const rawEnd = safeTotal * (acc / totalWeight);
      const clamped = Math.max(prev + 1.0, Math.min(maxAllowed, rawEnd));
      ends.push(Number(clamped.toFixed(2)));
    }
  }
  return ends;
}

/**
 * Text-to-Reel Arabic Parser:
 * Converts any raw Arabic script pasted by the user directly into a synchronized 3D storyboard
 * mapped to real tactical moves with 3-5s anti-boredom shifts and Reels safe-zone headlines.
 */
export function parseArabicScriptToStoryboard(
  rawScript: string,
  pitchFormat: PitchFormat = '7v7'
): { scenes: SceneKeyframePlan[]; totalDurationSec: number } {
  const cleaned = rawScript
    .replace(/\r/g, '\n')
    .split(/\n+|(?<=[.؟!])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);

  const lines =
    cleaned.length >= 3
      ? cleaned.slice(0, 7)
      : cleaned.length > 0
        ? cleaned
        : [
            'أغلب الفرق بتخسر وسط الملعب بسبب الوقوف على خط واحد.',
            'الحل إن لاعب الطرف يفتح زاوية والارتكاز يثبت خلفه.',
            'شوف كيف تمريرة الرجل الثالث تكسر الخط بلمستين.',
            'القاعدة: افتح زاوية قبل الاستلام، واحفظها لفريقك!',
          ];

  const totalWords = lines.reduce((sum, l) => sum + Math.max(3, l.split(/\s+/).length), 0);
  // Natural Arabic broadcast pacing ~2.6 words/sec, clamped cleanly to 24-38s unless user wrote longer
  const totalDurationSec = Number(Math.max(18, Math.min(46, totalWords / 2.55)).toFixed(1));
  const beatEnds = computeWordProportionalSceneBeats(lines, totalDurationSec);

  const phaseLabels = [
    'الهوك الفوري',
    'كشف المشكلة',
    'التحوّل التكتيكي',
    'التصعيد البصري',
    'التطبيق والنتيجة',
    'قاعدة الحفظ',
    'سؤال النقاش',
  ];
  const retentionBeats: SceneKeyframePlan['retentionBeat'][] = [
    'Hook فوري',
    'Open Loop',
    'Pattern Interrupt',
    'كشف تدريجي',
    'Micro Payoff',
    'تصعيد بصري',
    'Final Payoff + جدل 50/50',
  ];

  const scenes: SceneKeyframePlan[] = lines.map((line, idx) => {
    const startSec = idx === 0 ? 0 : beatEnds[idx - 1]!;
    const endSec = beatEnds[idx]!;
    const moveId = matchArabicTextToMove(line, idx);
    const move = TACTICAL_MOVES_LIBRARY[moveId];
    const shortWords = line.split(/\s+/).slice(0, 4).join(' ');

    return {
      id: `scene-${idx + 1}`,
      index: idx,
      phaseLabel: phaseLabels[idx] ?? `المشهد ${idx + 1}`,
      retentionBeat:
        idx === lines.length - 1
          ? 'Final Payoff + جدل 50/50'
          : retentionBeats[idx] ?? 'كشف تدريجي',
      startSec,
      endSec,
      voiceLine: line,
      onScreenText: idx === 0 ? `${shortWords} ⚡` : move.arabicName,
      onScreenTone: idx === 0 ? 'red' : idx === lines.length - 1 ? 'gold' : move.accentTone,
      visualDirection: `${move.arabicName} على ملعب ${pitchFormat}: ${move.shortCue}`,
      ballAndSpaceNotes: `حركة كرة واقعية + إضاءة منطقة (${move.zoneBox?.label ?? 'المساحة التكتيكية'}).`,
      cameraNote: 'كاميرا 3D ثابتة ونظيفة (زاوية 56°) بلا زوم عنيف لضمان سلاسة 1.0x.',
      transitionNote: 'انتقال ناعم عبر تحول لون المنطقة والأسهم الذهبية/الخضراء.',
      moveId,
      visualShiftTrigger: `تغيّر بصري عند الثانية ${(startSec + Math.min(2.2, (endSec - startSec) * 0.45)).toFixed(1)}s: ${move.shortCue}`,
      sfxCue: idx === 0 ? 'whistle' : idx === lines.length - 1 ? 'impact' : 'pass',
    };
  });

  return { scenes, totalDurationSec };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function getBaseRoster(pitchFormat: PitchFormat): {
  gold: Array<{ id: string; label: string; x: number; y: number }>;
  opp: Array<{ id: string; label: string; x: number; y: number }>;
} {
  if (pitchFormat === '5v5') {
    return {
      gold: [
        { id: 'GK', label: '1', x: 0.50, y: 0.88 },
        { id: 'DEF', label: '4', x: 0.50, y: 0.72 },
        { id: 'LW', label: '11', x: 0.24, y: 0.52 },
        { id: 'RW', label: '7', x: 0.76, y: 0.52 },
        { id: 'ST', label: '9', x: 0.50, y: 0.28 },
      ],
      opp: [
        { id: 'O1', label: '1', x: 0.50, y: 0.12 },
        { id: 'O2', label: '4', x: 0.50, y: 0.26 },
        { id: 'O3', label: '7', x: 0.28, y: 0.44 },
        { id: 'O4', label: '11', x: 0.72, y: 0.44 },
        { id: 'O5', label: '9', x: 0.50, y: 0.62 },
      ],
    };
  }
  if (pitchFormat === '6v6') {
    return {
      gold: [
        { id: 'GK', label: '1', x: 0.50, y: 0.88 },
        { id: 'RCB', label: '4', x: 0.68, y: 0.75 },
        { id: 'LCB', label: '5', x: 0.32, y: 0.75 },
        { id: 'CM', label: '6', x: 0.50, y: 0.54 },
        { id: 'LW', label: '11', x: 0.20, y: 0.38 },
        { id: 'ST', label: '9', x: 0.50, y: 0.25 },
      ],
      opp: [
        { id: 'O1', label: '1', x: 0.50, y: 0.12 },
        { id: 'O2', label: '4', x: 0.34, y: 0.25 },
        { id: 'O3', label: '5', x: 0.66, y: 0.25 },
        { id: 'O4', label: '6', x: 0.50, y: 0.43 },
        { id: 'O5', label: '11', x: 0.78, y: 0.46 },
        { id: 'O6', label: '9', x: 0.50, y: 0.59 },
      ],
    };
  }
  if (pitchFormat === '11v11') {
    return {
      gold: [
        { id: 'GK', label: '1', x: 0.50, y: 0.90 },
        { id: 'LB', label: '3', x: 0.16, y: 0.74 },
        { id: 'LCB', label: '4', x: 0.38, y: 0.78 },
        { id: 'RCB', label: '5', x: 0.62, y: 0.78 },
        { id: 'RB', label: '2', x: 0.84, y: 0.74 },
        { id: 'CDM', label: '6', x: 0.50, y: 0.62 },
        { id: 'LCM', label: '8', x: 0.34, y: 0.50 },
        { id: 'RCM', label: '10', x: 0.66, y: 0.50 },
        { id: 'LW', label: '11', x: 0.18, y: 0.32 },
        { id: 'RW', label: '7', x: 0.82, y: 0.32 },
        { id: 'ST', label: '9', x: 0.50, y: 0.24 },
      ],
      opp: [
        { id: 'O1', label: '1', x: 0.50, y: 0.10 },
        { id: 'O2', label: '2', x: 0.18, y: 0.22 },
        { id: 'O3', label: '4', x: 0.39, y: 0.20 },
        { id: 'O4', label: '5', x: 0.61, y: 0.20 },
        { id: 'O5', label: '3', x: 0.82, y: 0.22 },
        { id: 'O6', label: '6', x: 0.42, y: 0.38 },
        { id: 'O7', label: '8', x: 0.58, y: 0.38 },
        { id: 'O8', label: '7', x: 0.20, y: 0.46 },
        { id: 'O9', label: '11', x: 0.80, y: 0.46 },
        { id: 'O10', label: '10', x: 0.46, y: 0.56 },
        { id: 'O11', label: '9', x: 0.56, y: 0.60 },
      ],
    };
  }
  // Default 7v7
  return {
    gold: [
      { id: 'GK', label: '1', x: 0.50, y: 0.88 },
      { id: 'LB', label: '3', x: 0.24, y: 0.72 },
      { id: 'CB', label: '4', x: 0.50, y: 0.74 },
      { id: 'RB', label: '2', x: 0.76, y: 0.72 },
      { id: 'LM', label: '11', x: 0.34, y: 0.50 },
      { id: 'RM', label: '7', x: 0.66, y: 0.50 },
      { id: 'ST', label: '9', x: 0.50, y: 0.26 },
    ],
    opp: [
      { id: 'O1', label: '1', x: 0.50, y: 0.12 },
      { id: 'O2', label: '2', x: 0.30, y: 0.24 },
      { id: 'O3', label: '4', x: 0.50, y: 0.22 },
      { id: 'O4', label: '3', x: 0.70, y: 0.24 },
      { id: 'O5', label: '7', x: 0.26, y: 0.44 },
      { id: 'O6', label: '6', x: 0.50, y: 0.46 },
      { id: 'O7', label: '9', x: 0.74, y: 0.44 },
    ],
  };
}

/**
 * Evaluates a complete deterministic 3D MaydanFrameState for ANY Factory Production Package.
 * Uses smooth non-jittery 1.0x camera framing, Dark Emerald or Obsidian pitch, geometric non-living tokens,
 * realistic 3D ball physics, and Instagram Reels safe-zone Arabic overlays.
 */
export function evaluateFactoryReelFrame(params: {
  timeSec: number;
  production: ProductionPackage18;
  pitchFormat: PitchFormat;
  pitchTheme: 'tactical-turf' | 'obsidian';
  tokenGeometry: 'cylinder' | 'hex-prism';
  beatEndsOverride?: BeatEndsTuple;
  showSubtitles?: boolean;
  language?: ReelLanguage;
  brandPack?: BrandPack | null;
}): MaydanFrameState {
  const {
    timeSec,
    production,
    pitchFormat,
    pitchTheme,
    tokenGeometry,
    showSubtitles = true,
    language = 'ar',
    brandPack = null,
  } = params;
  const isEn = language === 'en';
  const scenes = production.scenes.length > 0 ? production.scenes : [];
  const beatEnds: BeatEndsTuple =
    params.beatEndsOverride && params.beatEndsOverride.length === scenes.length
      ? params.beatEndsOverride
      : scenes.map((s) => (isEn && typeof s.endSecEn === 'number' ? s.endSecEn : s.endSec));

  const totalDurationSec = Math.max(1, beatEnds[beatEnds.length - 1] ?? production.totalDurationSec ?? 30);
  const clampedT = Math.max(0, Math.min(totalDurationSec, timeSec));

  const windowInfo = resolveSceneWindow(clampedT, beatEnds);
  const sceneIdx = Math.min(scenes.length - 1, Math.max(0, windowInfo.sceneIndex));
  const scene = scenes[sceneIdx]!;
  const p = windowInfo.localProgress;
  const easedP = easeInOutCubic(p);

  const move = TACTICAL_MOVES_LIBRARY[scene.moveId] ?? TACTICAL_MOVES_LIBRARY.third_man_combination;
  const roster = getBaseRoster(pitchFormat);

  // Kinetic sports burst easing: explosive start + sharp deceleration
  const easeSportsBurst = (t: number): number => {
    const c = Math.max(0, Math.min(1, t));
    return 0.55 * (1 - Math.pow(2, -9 * c)) + 0.45 * easeInOutCubic(c);
  };
  const evalQuadBezier = (p0: Coord, pc: Coord, p1: Coord, t: number): Coord => {
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * pc.x + t * t * p1.x,
      y: u * u * p0.y + 2 * u * t * pc.y + t * t * p1.y,
    };
  };
  const clampPitchCoord = (pt: Coord): Coord => ({
    x: Math.max(0.06, Math.min(0.94, pt.x)),
    y: Math.max(0.06, Math.min(0.94, pt.y)),
  });

  // Build gold tokens applying modular move waypoints OR custom per-beat actorTracks
  const arrows: CurvedArrowVisual[] = [];
  const lines: DashedLineVisual[] = [];
  const passPreviews: PassPreviewArcVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  const zoneBoxes: TurfZoneBoxVisual[] = [];
  const visionCones: VisionConeVisual[] = [];
  let shieldArc: ShieldArcVisual | null = null;

  const goldCoords: Coord[] = roster.gold.map((r) => ({ x: r.x, y: r.y }));
  const goldLabels: string[] = roster.gold.map((r) => r.label);
  const goldAboveLabels: Array<string | undefined> = roster.gold.map(() => undefined);
  const goldHalos: number[] = roster.gold.map(() => 0.25);
  const goldDanger: number[] = roster.gold.map(() => 0);
  const goldEmerald: number[] = roster.gold.map(() => 0);
  const goldTrails: Coord[][] = roster.gold.map(() => []);

  const oppCoords: Coord[] = roster.opp.map((o) => ({ x: o.x, y: o.y }));
  const oppLabels: string[] = roster.opp.map((o) => o.label);
  const oppAboveLabels: Array<string | undefined> = roster.opp.map(() => undefined);
  const oppDanger: number[] = roster.opp.map(() => 0);
  const oppTrails: Coord[][] = roster.opp.map(() => []);
  const customMovedOpp = new Set<number>();

  const hasCustomActorTracks = Array.isArray(scene.actorTracks) && scene.actorTracks.length > 0;
  const spotlightSet = new Set<string>(scene.spotlightIds ?? []);

  // Map a logical tokenId ('ST', 'RW', 'RB', 'STAR', 'O3', etc.) safely to a roster index
  const resolveGoldIndex = (tokenId: string, fallbackIdx: number): number => {
    const upper = tokenId.toUpperCase();
    // In 6v6 mode, strictly map roles into the canonical 6v6 slots:
    // 0:GK(1), 1:RCB(4 right def), 2:LCB(5 left def), 3:CM(6 mid), 4:LW(11 winger), 5:ST(9 striker)
    if (pitchFormat === '6v6') {
      if (upper === 'GK') return 0;
      if (upper === 'RCB' || upper === 'RB' || upper === 'RWB') return 1;
      if (upper === 'LCB' || upper === 'LB' || upper === 'LWB' || upper === 'CB' || upper === 'DEF') return 2;
      if (upper === 'CM' || upper === 'CDM' || upper === 'DM' || upper === 'CAM' || upper === 'AM' || upper === 'LCM' || upper === 'RCM' || upper === 'MID' || upper === 'STAR') return 3;
      if (upper === 'LW' || upper === 'LM' || upper === 'RW' || upper === 'RM' || upper === 'ALA') return 4;
      if (upper === 'ST' || upper === 'CF' || upper === 'FWD' || upper === 'SS') return 5;
    }
    const exact = roster.gold.findIndex((g) => g.id.toUpperCase() === upper);
    if (exact >= 0) return exact;
    if (upper === 'GK') return 0;
    if (upper === 'ST' || upper === 'CF') return roster.gold.length - 1;
    if (upper === 'RW' || upper === 'RM' || upper === 'RCM') return Math.max(1, roster.gold.length - 2);
    if (upper === 'LW' || upper === 'LM' || upper === 'LCM') return Math.max(1, roster.gold.length - 3);
    if (upper === 'CAM' || upper === 'CM' || upper === 'CDM' || upper === 'STAR') {
      return Math.min(roster.gold.length - 1, Math.max(1, Math.floor(roster.gold.length * 0.65)));
    }
    if (upper === 'RB') return roster.gold.findIndex((g) => g.id === 'RB') >= 0 ? roster.gold.findIndex((g) => g.id === 'RB') : Math.min(3, roster.gold.length - 1);
    if (upper === 'LB') return roster.gold.findIndex((g) => g.id === 'LB') >= 0 ? roster.gold.findIndex((g) => g.id === 'LB') : 1;
    if (upper === 'CB' || upper === 'LCB' || upper === 'RCB') return Math.min(2, roster.gold.length - 1);
    return Math.min(roster.gold.length - 1, Math.max(1, fallbackIdx));
  };

  const resolveOppIndex = (tokenId: string, fallbackIdx: number): number => {
    const upper = tokenId.toUpperCase();
    const exact = roster.opp.findIndex((o) => o.id.toUpperCase() === upper);
    if (exact >= 0) return exact;
    if (upper === 'OGK' || upper === 'OPP_GK' || upper === 'OPPGK') return 0;
    const digits = tokenId.match(/\d+/);
    if (digits) {
      const n = Number(digits[0]);
      // Outfield aliases like OPP-1 / OPP-2 map to O2 (index 1) / O3 (index 2), preserving O1 (index 0) as Goalkeeper
      const mappedIdx = /^OPP/i.test(upper) ? n : n - 1;
      if (mappedIdx >= 1 && mappedIdx < roster.opp.length) return mappedIdx;
    }
    return Math.min(roster.opp.length - 1, Math.max(1, fallbackIdx));
  };

  const customMovedGold = new Set<number>();

  if (hasCustomActorTracks) {
    const burstP = easeSportsBurst(Math.min(1, p / 0.86));
    scene.actorTracks!.forEach((track, tIdx) => {
      const isOpp = track.team === 'opponent' || /^O\d+/i.test(track.tokenId);
      const ctrl = track.control ?? {
        x: (track.from.x + track.to.x) / 2,
        y: (track.from.y + track.to.y) / 2,
      };
      const basePt = evalQuadBezier(track.from, ctrl, track.to, burstP);
      // Subtle live athletic settle micro-motion so arrived players feel alive on turf
      const settleAmp = p > 0.86 ? 0.005 * Math.sin(clampedT * 4.5 + tIdx * 1.3) : 0;
      const curPt = clampPitchCoord({ x: basePt.x + settleAmp, y: basePt.y });
      const trail: Coord[] = [];
      for (let k = 1; k <= 5; k++) {
        const bp = Math.max(0, burstP - k * 0.055);
        trail.push(clampPitchCoord(evalQuadBezier(track.from, ctrl, track.to, bp)));
      }

      if (isOpp) {
        const idx = resolveOppIndex(track.tokenId, (tIdx % Math.max(1, roster.opp.length - 1)) + 1);
        oppCoords[idx] = curPt;
        customMovedOpp.add(idx);
        if (track.label !== undefined) oppLabels[idx] = track.label;
        if (track.aboveLabel) oppAboveLabels[idx] = track.aboveLabel;
        if (track.danger) oppDanger[idx] = 0.78 + 0.22 * Math.sin(clampedT * 7.5);
        oppTrails[idx] = trail;
        if (track.spotlight) spotlightSet.add(roster.opp[idx]!.id);
      } else {
        const idx = resolveGoldIndex(track.tokenId, (tIdx % Math.max(1, roster.gold.length - 1)) + 1);
        goldCoords[idx] = curPt;
        customMovedGold.add(idx);
        if (track.label !== undefined) goldLabels[idx] = track.label;
        if (track.aboveLabel) goldAboveLabels[idx] = track.aboveLabel;
        goldHalos[idx] = track.spotlight ? 0.98 : lerp(0.45, 0.88, burstP);
        if (track.danger) goldDanger[idx] = 0.72 + 0.28 * Math.sin(clampedT * 8);
        if (track.arrowColor === 'emerald') goldEmerald[idx] = 0.65 * burstP;
        goldTrails[idx] = trail;
        if (track.spotlight) spotlightSet.add(roster.gold[idx]!.id);
      }

      const distMoved = Math.hypot(track.to.x - track.from.x, track.to.y - track.from.y);
      if (track.arrowColor && distMoved > 0.025) {
        arrows.push({
          points: [track.from, ctrl, track.to],
          color: track.arrowColor,
          progress: Math.min(1, burstP * 1.18),
          opacity: 0.96,
          dashed: Boolean(track.dashed),
        });
      }
    });
  } else {
    for (const run of move.actorRuns) {
      const idx = Math.min(goldCoords.length - 1, Math.max(1, run.roleIndex));
      const cx = lerp(run.from.x, run.to.x, easedP);
      const cy = lerp(run.from.y, run.to.y, easedP);
      goldCoords[idx] = clampPitchCoord({ x: cx, y: cy });
      goldHalos[idx] = lerp(0.35, 0.92, easedP);
      if (move.accentTone === 'emerald') goldEmerald[idx] = 0.55 * easedP;

      // Sprint trail behind moving actor
      const trail: Coord[] = [];
      for (let k = 1; k <= 4; k++) {
        const backP = Math.max(0, easedP - k * 0.06);
        trail.push(
          clampPitchCoord({
            x: lerp(run.from.x, run.to.x, backP),
            y: lerp(run.from.y, run.to.y, backP),
          })
        );
      }
      goldTrails[idx] = trail;

      if (run.arrowColor) {
        const midX = (run.from.x + run.to.x) / 2 + (run.to.y < run.from.y ? 0.03 : -0.03);
        const midY = (run.from.y + run.to.y) / 2;
        arrows.push({
          points: [run.from, { x: midX, y: midY }, run.to],
          color: run.arrowColor,
          progress: Math.min(1, easedP * 1.15),
          opacity: 0.92,
          dashed: Boolean(run.dashed),
        });
      }
    }
  }

  // Apply manual user token overrides if user tweaked positions or tactical numbers (gold or opponent)
  const explicitGoldLabel = new Set<number>();
  const explicitOppLabel = new Set<number>();
  if (scene.tokenOverrides && scene.tokenOverrides.length > 0) {
    for (const ov of scene.tokenOverrides) {
      const foundGoldIdx = roster.gold.findIndex((g) => g.id === ov.id);
      if (foundGoldIdx >= 0) {
        if (typeof ov.x === 'number' && typeof ov.y === 'number') {
          goldCoords[foundGoldIdx] = clampPitchCoord({ x: ov.x, y: ov.y });
        }
        if (ov.label !== undefined) {
          goldLabels[foundGoldIdx] = ov.label;
          explicitGoldLabel.add(foundGoldIdx);
        }
        continue;
      }
      const foundOppIdx = roster.opp.findIndex((o) => o.id === ov.id);
      if (foundOppIdx >= 0) {
        if (typeof ov.x === 'number' && typeof ov.y === 'number') {
          oppCoords[foundOppIdx] = clampPitchCoord({ x: ov.x, y: ov.y });
        }
        if (ov.label !== undefined) {
          oppLabels[foundOppIdx] = ov.label;
          explicitOppLabel.add(foundOppIdx);
        }
      }
    }
  }

  // Deduplicate background token numbers using role-appropriate numbers (1–11) whenever custom actorTracks claim a number
  if (hasCustomActorTracks) {
    const usedGold = new Set<string>();
    customMovedGold.forEach((idx) => {
      if (goldLabels[idx]) {
        const norm = resolveStandardPositionNumber({
          label: goldLabels[idx],
          id: roster.gold[idx]?.id,
          x: goldCoords[idx]?.x,
          y: goldCoords[idx]?.y,
          team: 'gold',
        });
        goldLabels[idx] = norm;
        usedGold.add(norm);
      }
    });
    explicitGoldLabel.forEach((idx) => {
      if (goldLabels[idx]) {
        const norm = resolveStandardPositionNumber({
          label: goldLabels[idx],
          id: roster.gold[idx]?.id,
          x: goldCoords[idx]?.x,
          y: goldCoords[idx]?.y,
          team: 'gold',
        });
        goldLabels[idx] = norm;
        usedGold.add(norm);
      }
    });
    for (let idx = 0; idx < goldLabels.length; idx++) {
      if (customMovedGold.has(idx) || explicitGoldLabel.has(idx)) continue;
      const candidate = resolveStandardPositionNumber({
        label: goldLabels[idx],
        id: roster.gold[idx]?.id,
        x: goldCoords[idx]?.x,
        y: goldCoords[idx]?.y,
        team: 'gold',
      });
      if (usedGold.has(candidate)) {
        goldLabels[idx] = pickRoleFallbackNumber(
          usedGold,
          roster.gold[idx]?.id,
          goldCoords[idx]?.x,
          goldCoords[idx]?.y,
          'gold'
        );
      } else {
        goldLabels[idx] = candidate;
      }
      usedGold.add(goldLabels[idx]!);
    }

    const usedOpp = new Set<string>();
    customMovedOpp.forEach((idx) => {
      if (oppLabels[idx]) {
        const norm = resolveStandardPositionNumber({
          label: oppLabels[idx],
          id: roster.opp[idx]?.id,
          x: oppCoords[idx]?.x,
          y: oppCoords[idx]?.y,
          team: 'opponent',
        });
        oppLabels[idx] = norm;
        usedOpp.add(norm);
      }
    });
    explicitOppLabel.forEach((idx) => {
      if (oppLabels[idx]) {
        const norm = resolveStandardPositionNumber({
          label: oppLabels[idx],
          id: roster.opp[idx]?.id,
          x: oppCoords[idx]?.x,
          y: oppCoords[idx]?.y,
          team: 'opponent',
        });
        oppLabels[idx] = norm;
        usedOpp.add(norm);
      }
    });
    for (let idx = 0; idx < oppLabels.length; idx++) {
      if (customMovedOpp.has(idx) || explicitOppLabel.has(idx)) continue;
      const candidate = resolveStandardPositionNumber({
        label: oppLabels[idx],
        id: roster.opp[idx]?.id,
        x: oppCoords[idx]?.x,
        y: oppCoords[idx]?.y,
        team: 'opponent',
      });
      if (usedOpp.has(candidate)) {
        oppLabels[idx] = pickRoleFallbackNumber(
          usedOpp,
          roster.opp[idx]?.id,
          oppCoords[idx]?.x,
          oppCoords[idx]?.y,
          'opponent'
        );
      } else {
        oppLabels[idx] = candidate;
      }
      usedOpp.add(oppLabels[idx]!);
    }
  }

  // Position-locked Star protection: ensure a Star Blueprint never mislabels an attacker as RB
  const starSpecPre = production.playerOverlay;
  if (starSpecPre && !hasCustomActorTracks) {
    const cleanPos = starSpecPre.positionCode.split(' ')[0] ?? 'CAM';
    const starSlot = resolveGoldIndex(cleanPos, roster.gold.length - 1);
    goldLabels[starSlot] =
      pitchFormat === '6v6'
        ? resolve6v6PositionNumber({
            label: String(starSpecPre.jerseyNumber),
            role: cleanPos,
            id: roster.gold[starSlot]?.id ?? cleanPos,
            x: goldCoords[starSlot]?.x,
            y: goldCoords[starSlot]?.y,
            team: 'gold',
          })
        : resolveStandardPositionNumber({
            label: String(starSpecPre.jerseyNumber),
            role: cleanPos,
            id: cleanPos,
            x: goldCoords[starSlot]?.x,
            y: goldCoords[starSlot]?.y,
            team: 'gold',
          });
    goldAboveLabels[starSlot] = isEn
      ? `${starSpecPre.playerNameEn.split(' ').slice(-1)[0]} · #${goldLabels[starSlot]}`
      : ensureArabicCanvasLabel(starSpecPre.playerNameAr.split(' ').slice(-1)[0] ?? starSpecPre.playerNameAr);
    goldHalos[starSlot] = 0.96;
    spotlightSet.add(roster.gold[starSlot]!.id);
  }

  // Strict 6v6 Roster & Numbering Lock:
  // Completely removes #10 from 6v6 mode and enforces exact 6v6 numbers:
  //   1 (GK), 4 (Right Defender), 5 (Left Defender), 6 (Midfielder), 11 (Winger), 9 (Striker)
  if (pitchFormat === '6v6') {
    const goldPriority = new Set<number>([...customMovedGold, ...explicitGoldLabel]);
    const enforcedGold = enforce6v6TeamNumbers(
      roster.gold.map((g, i) => ({
        id: g.id,
        label: goldLabels[i],
        x: goldCoords[i]?.x,
        y: goldCoords[i]?.y,
      })),
      'gold',
      goldPriority
    );
    enforcedGold.forEach((lbl, i) => {
      goldLabels[i] = lbl;
    });

    const oppPriority = new Set<number>([...customMovedOpp, ...explicitOppLabel]);
    const enforcedOpp = enforce6v6TeamNumbers(
      roster.opp.map((o, i) => ({
        id: o.id,
        label: oppLabels[i],
        x: oppCoords[i]?.x,
        y: oppCoords[i]?.y,
      })),
      'opponent',
      oppPriority
    );
    enforcedOpp.forEach((lbl, i) => {
      oppLabels[i] = lbl;
    });
  }

  // Optional custom manual arrow
  if (scene.customArrow) {
    const ca = scene.customArrow;
    arrows.push({
      points: [
        { x: ca.fromX, y: ca.fromY },
        { x: (ca.fromX + ca.toX) / 2, y: (ca.fromY + ca.toY) / 2 - 0.03 },
        { x: ca.toX, y: ca.toY },
      ],
      color: ca.color,
      progress: Math.min(1, easedP * 1.1),
      opacity: 0.95,
      dashed: false,
    });
  }

  // Connecting tactical link (only when using standard move preset)
  if (!hasCustomActorTracks && move.linkPair) {
    const [aIdxRaw, bIdxRaw, color] = move.linkPair;
    const aIdx = Math.min(goldCoords.length - 1, Math.max(1, aIdxRaw));
    const bIdx = Math.min(goldCoords.length - 1, Math.max(1, bIdxRaw));
    lines.push({
      from: goldCoords[aIdx]!,
      to: goldCoords[bIdx]!,
      color,
      dashed: false,
      width: 3.2,
      opacity: 0.85,
      progress: Math.min(1, easedP * 1.25),
    });
  }

  // Protective shield arc
  if (!hasCustomActorTracks && typeof move.shieldRoleIndex === 'number') {
    const sIdx = Math.min(goldCoords.length - 1, Math.max(1, move.shieldRoleIndex));
    const pt = goldCoords[sIdx]!;
    shieldArc = {
      x: pt.x,
      y: pt.y,
      facingRad: -Math.PI / 2,
      radius: 0.105,
      opacity: 0.85 * Math.min(1, easedP * 1.3),
      color: 'emerald',
    };
  }

  // Danger halo on Hook / Error scenes or explicit danger actor
  if (!hasCustomActorTracks && (sceneIdx === 0 || scene.onScreenTone === 'red')) {
    const dIdx = Math.min(goldCoords.length - 1, Math.max(1, move.dangerOnActorIndex ?? 2));
    goldDanger[dIdx] = 0.65 + 0.35 * Math.sin(clampedT * 8);
  }

  // Vision cone for blind-side / pressing trap scenes
  if (!hasCustomActorTracks && typeof move.visionConeRoleIndex === 'number') {
    const oppTarget = oppCoords[Math.min(oppCoords.length - 1, 2)]!;
    visionCones.push({
      x: oppTarget.x,
      y: oppTarget.y,
      facingRad: Math.PI * 0.62 + Math.sin(clampedT * 1.6) * 0.14,
      spreadRad: 0.72,
      range: 0.24,
      color: move.accentTone === 'red' ? 'red' : 'white',
      opacity: 0.42,
      strokeBorder: true,
    });
  }

  // Scene-level Cover Shadow toggle (white/crimson cone behind marker)
  if (scene.showCoverShadow) {
    const oppAnchor = oppCoords[Math.min(oppCoords.length - 1, 3)] ?? oppCoords[0]!;
    visionCones.push({
      x: oppAnchor.x,
      y: oppAnchor.y,
      facingRad: Math.PI * 0.5,
      spreadRad: 0.62,
      range: 0.25,
      color: scene.onScreenTone === 'red' ? 'red' : 'white',
      opacity: 0.38,
      strokeBorder: true,
    });
  }

  // Explicit custom scene zoneBoxes (e.g. Red Pressing Trap + Emerald Empty Half)
  if (scene.zoneBoxes && scene.zoneBoxes.length > 0) {
    for (const zb of scene.zoneBoxes) {
      zoneBoxes.push({
        xMin: zb.xMin,
        xMax: zb.xMax,
        yMin: zb.yMin,
        yMax: zb.yMax,
        tone: zb.tone,
        label: isEn ? zb.labelEn : ensureArabicCanvasLabel(zb.labelAr),
        pulse: 0.55 + 0.4 * Math.sin(clampedT * 6.2),
        opacity: Math.min(0.95, 0.35 + easedP * 0.65),
      });
    }
  } else if (scene.showHalfSpace) {
    zoneBoxes.push({
      xMin: 0.60,
      xMax: 0.77,
      yMin: 0.20,
      yMax: 0.46,
      tone: 'emerald',
      label: isEn ? 'HALF-SPACE' : 'نصف المساحة',
      pulse: 0.5 + 0.35 * Math.sin(clampedT * 5),
      opacity: 0.86,
    });
  } else if (!hasCustomActorTracks && move.zoneBox) {
    const rawZoneLabel = resolveLocalizedZoneLabel(move.zoneBox.label, scene.moveId, language);
    zoneBoxes.push({
      xMin: move.zoneBox.xMin,
      xMax: move.zoneBox.xMax,
      yMin: move.zoneBox.yMin,
      yMax: move.zoneBox.yMax,
      tone: move.zoneBox.tone,
      label: isEn ? rawZoneLabel : rawZoneLabel ? ensureArabicCanvasLabel(rawZoneLabel) : undefined,
      pulse: 0.5 + 0.4 * Math.sin(clampedT * 6),
      opacity: Math.min(0.95, 0.25 + easedP * 0.7),
    });
  }

  // Explicit custom scene tactical connecting lines (pressing nets / shape triangles)
  if (scene.tacticalLines && scene.tacticalLines.length > 0) {
    for (const tl of scene.tacticalLines) {
      lines.push({
        from: tl.from,
        to: tl.to,
        color: tl.color === 'white' ? 'gray' : tl.color,
        dashed: Boolean(tl.dashed),
        width: tl.width ?? 3.0,
        opacity: 0.88,
        progress: Math.min(1, easedP * 1.45),
      });
    }
  }

  // Explicit pulsing 3D turf badges (e.g. "فخ 3 ضد 1", "مساحة فارغة", "هدف بـ 4 ثوانٍ ⚡")
  if (scene.turfBadges && scene.turfBadges.length > 0) {
    for (const tb of scene.turfBadges) {
      const rawBadge = (isEn ? tb.textEn : tb.textAr).trim();
      const badgeText = isEn ? rawBadge : ensureArabicCanvasLabel(rawBadge);
      if (!badgeText) continue;
      turfBadges.push({
        x: tb.x,
        y: tb.y,
        z: 0.036,
        text: badgeText,
        tone: tb.tone,
        pulse: 0.55 + 0.45 * Math.sin(clampedT * 6.5),
        opacity: Math.min(1, p * 5.0),
      });
    }
  }

  // Ball physics along curved ballTrajectory OR interactive ballTarget OR programmed pass segments
  let bx = 0.5;
  let by = 0.5;
  let bz = 0;
  let ballOpacity = scene.hideBall ? 0 : 1;
  let ballTrail: Array<{ x: number; y: number; z: number }> = [];
  let isBallShot = false;
  let ballShotProgress = 0;
  let ballTrailColor: 'gold' | 'emerald' | 'white' = 'gold';

  if (scene.ballTrajectory) {
    const bt = scene.ballTrajectory;
    const bp = easeSportsBurst(Math.min(1, p / 0.88));
    const ctrl = bt.control ?? {
      x: (bt.from.x + bt.to.x) / 2,
      y: (bt.from.y + bt.to.y) / 2 - 0.03,
    };
    const pos = evalQuadBezier(bt.from, ctrl, bt.to, bp);
    const loft = bt.loftZ ?? 0.022;
    bx = pos.x;
    by = pos.y;
    bz = Math.sin(bp * Math.PI) * loft;
    ballTrailColor = bt.color ?? 'gold';
    ballTrail = Array.from({ length: 8 }, (_, i) => {
      const tp = Math.max(0, bp - (i + 1) * 0.045);
      const tPos = evalQuadBezier(bt.from, ctrl, bt.to, tp);
      return { x: tPos.x, y: tPos.y, z: Math.sin(tp * Math.PI) * loft };
    });
    passPreviews.push({
      points: [bt.from, ctrl, bt.to],
      color: bt.color === 'emerald' ? 'emerald' : 'gold',
      opacity: 0.84,
      pulsePhase: (clampedT * 1.8) % 1,
    });
    isBallShot = Boolean(bt.triggerNetRipple) || bt.to.y < 0.14;
    ballShotProgress = bp;
  } else if (scene.ballTrajectory === null && hasCustomActorTracks && !scene.ballTarget) {
    // Explicitly null ballTrajectory on custom-choreographed beat (e.g. Save Card summary):
    // park cleanly in the scored goal net instead of running an unrelated preset ballPath.
    bx = 0.54;
    by = 0.04;
    bz = 0;
    ballOpacity = scene.hideBall ? 0 : 0.72;
  } else {
    const activeBallSegments = scene.ballTarget
      ? [
          {
            from: { x: scene.ballTarget.fromX, y: scene.ballTarget.fromY },
            to: { x: scene.ballTarget.toX, y: scene.ballTarget.toY },
            loftZ: scene.ballTarget.loftZ ?? 0.018,
          },
        ]
      : move.ballPath;

    const segCount = Math.max(1, activeBallSegments.length);
    const segPos = p * segCount;
    const segIdx = Math.min(segCount - 1, Math.floor(segPos));
    const segLocalP = easeInOutCubic(Math.min(1, segPos - segIdx));
    const seg = activeBallSegments[segIdx] ?? { from: { x: 0.5, y: 0.6 }, to: { x: 0.5, y: 0.3 }, loftZ: 0.015 };
    bx = lerp(seg.from.x, seg.to.x, segLocalP);
    by = lerp(seg.from.y, seg.to.y, segLocalP);
    bz = Math.sin(segLocalP * Math.PI) * (seg.loftZ ?? 0.016);

    ballTrail = Array.from({ length: 6 }, (_, i) => {
      const tp = Math.max(0, segLocalP - (i + 1) * 0.055);
      return {
        x: lerp(seg.from.x, seg.to.x, tp),
        y: lerp(seg.from.y, seg.to.y, tp),
        z: Math.sin(tp * Math.PI) * (seg.loftZ ?? 0.016),
      };
    });

    passPreviews.push({
      points: [seg.from, { x: (seg.from.x + seg.to.x) / 2, y: (seg.from.y + seg.to.y) / 2 - 0.02 }, seg.to],
      color: move.accentTone === 'red' ? 'red' : move.accentTone === 'emerald' ? 'emerald' : 'gold',
      opacity: 0.68,
      pulsePhase: (clampedT * 1.4) % 1,
    });
    isBallShot = segIdx === segCount - 1 && seg.to.y < 0.14;
    ballShotProgress = segLocalP;
  }

  const ball: BallVisual = {
    x: bx,
    y: by,
    z: bz,
    scale: 1.08,
    opacity: ballOpacity,
    isShot: isBallShot,
    trail: ballTrail,
    trailColor: ballTrailColor,
  };

  // Interactive POV A / B / C Decision Freeze Markers directly on the 3D turf
  if (scene.povChoices && scene.povChoices.length > 0) {
    const revealCorrect = p > 0.74;
    for (const ch of scene.povChoices) {
      const tone: 'gold' | 'emerald' | 'red' =
        revealCorrect && ch.correct
          ? 'emerald'
          : revealCorrect && ch.correct === false
            ? 'red'
            : 'gold';
      turfBadges.push({
        x: ch.x,
        y: ch.y,
        z: 0.04,
        text: `${ch.key} · ${isEn ? ch.labelEn : ch.labelAr}`,
        tone,
        pulse: 0.55 + 0.45 * Math.sin(clampedT * 6 + ch.key.charCodeAt(0)),
        opacity: Math.min(1, p * 4.5),
      });
      lines.push({
        from: { x: bx, y: by },
        to: { x: ch.x, y: ch.y },
        color: tone === 'red' ? 'red' : tone === 'emerald' ? 'emerald' : 'gold',
        dashed: !(revealCorrect && ch.correct),
        width: revealCorrect && ch.correct ? 3.8 : 2.2,
        opacity: revealCorrect && ch.correct === false ? 0.35 : 0.82,
        progress: Math.min(1, p * 2.2),
      });
    }
  }

  // Live coordinated team reaction: non-custom players slide naturally with the ball & play
  for (let idx = 0; idx < roster.opp.length; idx++) {
    if (!customMovedOpp.has(idx)) {
      const o = roster.opp[idx]!;
      const reactX = idx === 0 ? 0.12 : 0.14;
      const reactY = idx === 0 ? 0.02 : 0.09;
      oppCoords[idx] = clampPitchCoord({
        x: lerp(o.x, o.x + (bx - o.x) * reactX, easedP),
        y: lerp(o.y, o.y + (by - o.y) * reactY, easedP),
      });
    }
  }
  for (let idx = 0; idx < roster.gold.length; idx++) {
    if (!customMovedGold.has(idx)) {
      const g = roster.gold[idx]!;
      const reactX = idx === 0 ? 0.08 : 0.11;
      const reactY = idx === 0 ? 0.02 : 0.07;
      const liveSway = 0.006 * Math.sin(clampedT * 3.1 + idx * 1.7);
      goldCoords[idx] = clampPitchCoord({
        x: lerp(g.x, g.x + (bx - g.x) * reactX, easedP) + liveSway,
        y: lerp(g.y, g.y + (by - g.y) * reactY, easedP),
      });
    }
  }

  // Deterministic minimum player separation pass so tokens NEVER clip or overlap
  const allPoints: Coord[] = [...goldCoords, ...oppCoords];
  const minSeparation = 0.062;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < allPoints.length; i++) {
      for (let j = i + 1; j < allPoints.length; j++) {
        const a = allPoints[i]!;
        const b = allPoints[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.0001 && dist < minSeparation) {
          const push = (minSeparation - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x = Math.max(0.06, Math.min(0.94, a.x - nx * push));
          a.y = Math.max(0.06, Math.min(0.94, a.y - ny * push));
          b.x = Math.max(0.06, Math.min(0.94, b.x + nx * push));
          b.y = Math.max(0.06, Math.min(0.94, b.y + ny * push));
        }
      }
    }
  }

  const hasSpotlight = spotlightSet.size > 0;
  const isErrorBeat = sceneIdx === 0 || scene.onScreenTone === 'red';
  const oppTokens: TokenVisual[] = roster.opp.map((o, idx) => {
    const pt = oppCoords[idx]!;
    const isSpot = spotlightSet.has(o.id);
    const ovOpp = scene.tokenOverrides?.find((ov) => ov.id === o.id);
    const rawOppLabel = ovOpp && ovOpp.label !== undefined ? ovOpp.label : (oppLabels[idx] ?? o.label);
    const resolvedOppLabel = resolveStandardPositionNumber({
      label: rawOppLabel,
      id: o.id,
      x: pt.x,
      y: pt.y,
      team: 'opponent',
    });
    const rawOppAbove = oppAboveLabels[idx];
    const cleanOppAbove = rawOppAbove
      ? (isEn ? rawOppAbove : ensureArabicCanvasLabel(rawOppAbove)) || undefined
      : undefined;
    return {
      id: o.id,
      team: 'opponent',
      label: resolvedOppLabel,
      aboveLabel: cleanOppAbove,
      x: pt.x,
      y: pt.y,
      dangerLevel: isErrorBeat || (oppDanger[idx] ?? 0) > 0.1 ? 0.72 : 0.1,
      goldHalo: 0,
      dangerRing: Math.max(oppDanger[idx] ?? 0, isErrorBeat && idx === 3 ? 0.55 : 0),
      facingRad: Math.atan2(by - pt.y, bx - pt.x),
      trail: oppTrails[idx] ?? [],
      opacity: hasSpotlight ? (isSpot || (oppDanger[idx] ?? 0) > 0.2 ? 1 : 0.72) : 1,
      geometricShape: tokenGeometry,
      metallicSlate: true,
    };
  });

  const goldTokens: TokenVisual[] = roster.gold.map((g, idx) => {
    const pt = goldCoords[idx]!;
    const isSpot = spotlightSet.has(g.id);
    const ovGold = scene.tokenOverrides?.find((ov) => ov.id === g.id);
    const rawGoldLabel = ovGold && ovGold.label !== undefined ? ovGold.label : (goldLabels[idx] ?? g.label);
    const resolvedGoldLabel = resolveStandardPositionNumber({
      label: rawGoldLabel,
      id: g.id,
      x: pt.x,
      y: pt.y,
      team: 'gold',
    });
    const rawGoldAbove = goldAboveLabels[idx];
    const cleanGoldAbove = rawGoldAbove
      ? (isEn ? rawGoldAbove : ensureArabicCanvasLabel(rawGoldAbove)) || undefined
      : undefined;
    return {
      id: g.id,
      team: 'gold',
      label: resolvedGoldLabel,
      aboveLabel: cleanGoldAbove,
      x: pt.x,
      y: pt.y,
      dangerLevel: 0,
      goldHalo: isSpot ? 0.98 : Math.max(0.38, goldHalos[idx] ?? 0.38),
      dangerRing: goldDanger[idx] ?? 0,
      emeraldHalo: goldEmerald[idx] ?? 0,
      facingRad: Math.atan2(by - pt.y, bx - pt.x),
      trail: goldTrails[idx] ?? [],
      opacity: hasSpotlight ? (isSpot ? 1 : 0.80) : 1,
      geometricShape: tokenGeometry,
    };
  });

  // Signature visual polish for Star Blueprint reels on Scene 4 (or micro_weapon on Scene 2+)
  const starSpec = production.playerOverlay;
  if (starSpec && (sceneIdx === 3 || (starSpec.mode === 'micro_weapon' && sceneIdx >= 1))) {
    if (starSpec.signatureVisual === 'r2_curl') {
      arrows.push({
        points: [
          { x: 0.72, y: 0.34 },
          { x: 0.56, y: 0.14 },
          { x: 0.41, y: 0.03 },
        ],
        color: 'gold',
        dashed: false,
        progress: easeInOutCubic(Math.min(1, p * 1.3)),
        opacity: 0.94,
      });
    } else if (starSpec.signatureVisual === 'low_driven') {
      arrows.push({
        points: [
          { x: 0.58, y: 0.30 },
          { x: 0.44, y: 0.04 },
        ],
        color: 'emerald',
        dashed: false,
        progress: easeInOutCubic(Math.min(1, p * 1.35)),
        opacity: 0.94,
      });
    } else if (starSpec.signatureVisual === 'cover_shadow') {
      const anchor = goldCoords[2] ?? { x: 0.5, y: 0.52 };
      visionCones.push({
        x: anchor.x,
        y: anchor.y,
        facingRad: -Math.PI * 0.5,
        spreadRad: 0.64,
        range: 0.28,
        color: 'emerald',
        opacity: 0.44,
        strokeBorder: true,
      });
    } else if (starSpec.signatureVisual === 'through_ball' || starSpec.signatureVisual === 'overlap_cross') {
      arrows.push({
        points: [
          { x: 0.68, y: 0.48 },
          { x: 0.62, y: 0.28 },
          { x: 0.50, y: 0.16 },
        ],
        color: 'gold',
        dashed: false,
        progress: easeInOutCubic(Math.min(1, p * 1.25)),
        opacity: 0.92,
      });
    }
  }

  // Player Card cinematic intro OR minimal hairline broadcast intro (1.8s clean bar)
  const isLastScene = sceneIdx === scenes.length - 1;
  let playerCardOverlay: PlayerCardFrameOverlay | null = null;
  if (starSpec) {
    const isMinimal = Boolean(starSpec.minimalBroadcastIntro || starSpec.mode === 'micro_weapon');
    const scene0End = beatEnds[0] ?? 2.2;
    const morphStart = Math.max(0.8, scene0End - 0.45);
    const morphEnd = scene0End + 0.35;
    const rawMorph = isMinimal
      ? 1
      : clampedT <= morphStart
        ? 0
        : clampedT >= morphEnd
          ? 1
          : easeInOutCubic((clampedT - morphStart) / Math.max(0.15, morphEnd - morphStart));
    const cardOpacity = isMinimal
      ? clampedT <= 2.4
        ? Math.max(0, Math.min(1, (2.4 - clampedT) * 2.2))
        : 0
      : isLastScene
        ? Math.max(0, 1 - p * 4.5)
        : 1;

    if (cardOpacity > 0.02) {
      playerCardOverlay = {
        mode: starSpec.mode,
        morphT: rawMorph,
        opacity: cardOpacity,
        playerId: starSpec.playerId,
        playerName: isEn ? starSpec.playerNameEn : starSpec.playerNameAr,
        positionCode: starSpec.positionCode,
        jerseyNumber: starSpec.jerseyNumber,
        subtitle: isEn ? starSpec.subtitleEn : starSpec.subtitleAr,
        minimalBroadcastIntro: isMinimal,
        comparePlayerId: starSpec.comparePlayerId,
        comparePlayerName: isEn ? starSpec.comparePlayerNameEn : starSpec.comparePlayerNameAr,
        compareJerseyNumber: starSpec.compareJerseyNumber,
        compareSubtitle: isEn ? starSpec.compareSubtitleEn : starSpec.compareSubtitleAr,
      };
    }
  }

  // Ending Mode support:
  // - Star Blueprint: 3-bullet Save Card on last scene + 50/50 Debate Pill
  // - Standard / One-Script Director: honors endingMode ('save_share' vs 'debate_5050') cleanly
  const lastSceneHasChecklist = Boolean(
    (scenes[scenes.length - 1]?.saveChecklistAr?.length ?? 0) > 0 ||
      (scenes[scenes.length - 1]?.saveChecklistEn?.length ?? 0) > 0
  );
  const isPenultimateRule = !lastSceneHasChecklist && scenes.length >= 4 && sceneIdx === scenes.length - 2;
  const rawRuleLine1 =
    isEn && production.en?.finalRevealAndSaveRule.ruleLine1
      ? production.en.finalRevealAndSaveRule.ruleLine1
      : production.finalRevealAndSaveRule.ruleLine1;
  const rawRuleLine2 =
    isEn && production.en?.finalRevealAndSaveRule.ruleLine2
      ? production.en.finalRevealAndSaveRule.ruleLine2
      : production.finalRevealAndSaveRule.ruleLine2;
  const ruleLine1Text = isEn ? rawRuleLine1 : naturalizeArabicTacticalText(rawRuleLine1);
  const ruleLine2Text = isEn ? rawRuleLine2 : naturalizeArabicTacticalText(rawRuleLine2);

  let saveCard: SaveCardVisual | null = null;
  let debatePillText: string | null = null;
  const rawDebateSource = isEn
    ? production.en?.debateQuestion5050 ?? production.debateQuestion5050
    : production.debateQuestion5050;
  const rawDebate = isEn ? rawDebateSource : naturalizeArabicTacticalText(rawDebateSource);

  const activeChecklist = isEn
    ? scene.saveChecklistEn && scene.saveChecklistEn.length > 0
      ? scene.saveChecklistEn
      : null
    : scene.saveChecklistAr && scene.saveChecklistAr.length > 0
      ? scene.saveChecklistAr.map((item) => naturalizeArabicTacticalText(item))
      : null;

  if (starSpec && isLastScene) {
    const bullets = isEn
      ? starSpec.ruleBulletsEn
      : starSpec.ruleBulletsAr.map((b) => naturalizeArabicTacticalText(b));
    const revealCount = p < 0.18 ? 1 : p < 0.38 ? 2 : 3;
    const formatted = bullets.slice(0, revealCount).map((b, idx) => `${idx + 1}. ${b}`);
    saveCard = {
      opacity: Math.min(1, p * 4.5),
      dimStrength: 0.42,
      title: isEn
        ? `${starSpec.playerNameEn.toUpperCase()} — 3 KEY CUES`
        : `مخطط ${starSpec.playerNameAr} — احفظها`,
      items: formatted,
      placement: 'center-minimal',
    };
    debatePillText = p > 0.35 ? rawDebate.trim() : null;
  } else if (!starSpec && activeChecklist) {
    const totalSteps = activeChecklist.length;
    const revealCount =
      totalSteps >= 4
        ? p < 0.07
          ? 1
          : p < 0.14
            ? 2
            : p < 0.21
              ? 3
              : totalSteps
        : p < 0.12
          ? 1
          : p < 0.28
            ? 2
            : totalSteps;
    const formatted = activeChecklist.slice(0, revealCount).map((b, idx) => {
      const trimmed = b.trim();
      // Preserve explicit 01/02/03/04 numbering without duplicating "1. 01 ..."
      if (/^\d{1,2}[\s.\-–:]/.test(trimmed)) {
        return trimmed;
      }
      return `${idx + 1}. ${trimmed}`;
    });
    saveCard = {
      opacity: Math.min(1, p * 5.2),
      dimStrength: 0.34,
      title: isEn
        ? `SAVE THESE ${totalSteps} STEPS`
        : `احفظ الخطوات الـ ${totalSteps} قبل مباراتك`,
      items: formatted,
      placement: 'center-minimal',
    };
    debatePillText = p > 0.22 ? rawDebate.trim() : null;
  } else if (!starSpec && (isPenultimateRule || (production.endingMode === 'save_share' && isLastScene))) {
    if (production.endingMode === 'debate_5050' && isLastScene) {
      debatePillText = p > 0.2 ? rawDebate.trim() : null;
    } else if (isPenultimateRule || (production.endingMode === 'save_share' && isLastScene)) {
      saveCard = {
        opacity: Math.min(1, p * 4),
        dimStrength: 0,
        title: '',
        items: [ruleLine1Text, ruleLine2Text],
        placement: 'lower-rule-banner',
        ruleLines: [
          { text: ruleLine1Text, tone: 'gold' },
          { text: ruleLine2Text, tone: 'emerald' },
        ],
      };
    }
  } else if (!starSpec && isLastScene && production.endingMode === 'debate_5050') {
    debatePillText = p > 0.2 ? rawDebate.trim() : null;
  }

  // Animated Black & Gold Follow Card in the final 4 seconds of the video (cursor glide -> click ripple -> glowing gold Followed ✓)
  let followCard: FollowCardVisual | null = null;
  if (isLastScene) {
    const lastSceneDur = Math.max(0.5, windowInfo.endSec - windowInfo.startSec);
    const followWindowSec = Math.min(4.0, Math.max(1.8, lastSceneDur));
    const followStartSec = Math.max(windowInfo.startSec, totalDurationSec - followWindowSec);
    if (clampedT >= followStartSec - 0.001) {
      const elapsedFollow = Math.max(0, clampedT - followStartSec);
      const animProgress = Math.max(0, Math.min(1, elapsedFollow / Math.max(0.5, followWindowSec)));
      const rawHandle = brandPack?.handle?.trim() || WATERMARK_HANDLE;
      const resolvedHandle =
        rawHandle.toLowerCase() === '@maydan.6v6' ? '@Maydan.tactics' : rawHandle;
      followCard = {
        opacity: Math.min(1, elapsedFollow / 0.35),
        handle: resolvedHandle,
        channelBadgeLetter: 'M',
        isEnglish: isEn,
        animProgress,
      };
    }
  }

  // Dynamic Broadcast 3D Camera Engine:
  // Smooth inter-scene continuity with full-pitch pull-backs, dramatic pitch tilt/roll banking,
  // live ball tracking, goal impact micro-shake, and seamless loop-back reset.
  const resolveBeatCam = (
    sc: SceneKeyframePlan,
    idx: number
  ): { zoom: number; pitchDeg: number; yawDeg: number; rollDeg: number; panX: number; panY: number } => {
    const isPenult = scenes.length >= 4 && idx === scenes.length - 2;
    const isLast = idx === scenes.length - 1;
    const defaultZoom =
      idx === 0 ? 1.03 : idx === 1 ? 0.91 : idx === 2 ? 1.02 : isLast ? 0.92 : isPenult && !starSpec ? 0.90 : 0.98;
    const defaultPitch =
      idx === 0 ? 54 : idx === 1 ? 61 : idx === 2 ? 52 : isLast ? 62 : 55;
    const defaultYaw =
      idx === 0 ? -2.2 : idx === 1 ? 0.5 : idx === 2 ? 4.2 : isLast ? 0 : -2.6;
    const defaultRoll =
      idx === 0 ? -1.1 : idx === 1 ? 0 : idx === 2 ? 2.1 : isLast ? 0 : -1.2;

    return {
      zoom: typeof sc.cameraZoom === 'number' && Number.isFinite(sc.cameraZoom) ? sc.cameraZoom : defaultZoom,
      pitchDeg:
        typeof sc.cameraPitchDeg === 'number' && Number.isFinite(sc.cameraPitchDeg)
          ? Math.max(38, Math.min(72, sc.cameraPitchDeg))
          : defaultPitch,
      yawDeg:
        typeof sc.cameraYawDeg === 'number' && Number.isFinite(sc.cameraYawDeg)
          ? Math.max(-16, Math.min(16, sc.cameraYawDeg))
          : defaultYaw,
      rollDeg:
        typeof sc.cameraRollDeg === 'number' && Number.isFinite(sc.cameraRollDeg)
          ? Math.max(-7, Math.min(7, sc.cameraRollDeg))
          : defaultRoll,
      panX: sc.cameraFocus ? sc.cameraFocus.x : 0.5,
      panY: sc.cameraFocus ? sc.cameraFocus.y : isPenult && !starSpec ? 0.58 : 0.52,
    };
  };

  const firstCam = resolveBeatCam(scenes[0]!, 0);
  const prevCam = sceneIdx > 0 ? resolveBeatCam(scenes[sceneIdx - 1]!, sceneIdx - 1) : {
    zoom: firstCam.zoom * 0.94,
    pitchDeg: firstCam.pitchDeg + 4,
    yawDeg: firstCam.yawDeg * 0.4,
    rollDeg: firstCam.rollDeg * 0.4,
    panX: lerp(0.5, firstCam.panX, 0.5),
    panY: lerp(0.52, firstCam.panY, 0.5),
  };
  const targetCam = resolveBeatCam(scene, sceneIdx);
  const camT = easeInOutCubic(Math.min(1, p * 1.45));

  let cameraZoom = lerp(prevCam.zoom, targetCam.zoom, camT);
  let pitchDeg = lerp(prevCam.pitchDeg, targetCam.pitchDeg, camT);
  let yawDeg = lerp(prevCam.yawDeg, targetCam.yawDeg, camT) + Math.sin(clampedT * 0.95) * 0.55;
  let rollDeg = lerp(prevCam.rollDeg, targetCam.rollDeg, camT) + Math.sin(clampedT * 0.72) * 0.25;
  let panX = lerp(prevCam.panX, targetCam.panX, camT);
  let panY = lerp(prevCam.panY, targetCam.panY, camT);

  // Smooth ball-tracking follow camera when enabled for switches & finishing dives
  if (scene.cameraFollowBall) {
    const followBlend = easeInOutCubic(Math.min(1, p * 1.6)) * 0.58;
    panX = lerp(panX, Math.max(0.24, Math.min(0.76, bx)), followBlend);
    panY = lerp(panY, Math.max(0.22, Math.min(0.76, by)), followBlend);
  }

  // Seamless loop-back reset during the final 0.55s of the last scene
  if (scene.seamlessLoopOut && isLastScene) {
    const remainingSec = Math.max(0, totalDurationSec - clampedT);
    if (remainingSec < 0.65) {
      const loopT = easeInOutCubic(1 - remainingSec / 0.65);
      cameraZoom = lerp(cameraZoom, firstCam.zoom, loopT);
      pitchDeg = lerp(pitchDeg, firstCam.pitchDeg, loopT);
      yawDeg = lerp(yawDeg, firstCam.yawDeg, loopT);
      rollDeg = lerp(rollDeg, firstCam.rollDeg, loopT);
      panX = lerp(panX, firstCam.panX, loopT);
      panY = lerp(panY, firstCam.panY, loopT);
    }
  }

  // Subtle goal impact micro-shake when the curved shot slams into the net
  let shakeX = 0;
  let shakeY = 0;
  if (scene.goalImpactShake && ball.isShot && ballShotProgress > 0.76 && ballShotProgress < 0.98) {
    const decay = 1 - (ballShotProgress - 0.76) / 0.22;
    shakeX = Math.sin(clampedT * 68) * 7.5 * decay;
    shakeY = Math.cos(clampedT * 54) * 5.2 * decay;
  }

  // Match-Cut Intro Photo cross-dissolving smoothly into the 3D tactical board
  const matchCut = production.matchCut;
  let matchCutOverlay: MaydanFrameState['matchCutOverlay'] = null;
  if (matchCut?.imageDataUrl && clampedT <= matchCut.durationSec) {
    const fadeWindow = Math.min(0.55, matchCut.durationSec * 0.35);
    const fadeStart = Math.max(0, matchCut.durationSec - fadeWindow);
    const mcOpacity =
      clampedT <= fadeStart
        ? 1
        : Math.max(0, 1 - (clampedT - fadeStart) / Math.max(0.05, fadeWindow));
    if (mcOpacity > 0.01) {
      matchCutOverlay = {
        imageDataUrl: matchCut.imageDataUrl,
        opacity: mcOpacity,
        badgeText: isEn
          ? matchCut.badgeTextEn || 'REAL MATCH CLIP → 3D'
          : matchCut.badgeTextAr || 'لقطة حقيقية ← تحليل 3D',
      };
    }
  }

  const clampedSceneIndex = Math.min(5, sceneIdx) as 0 | 1 | 2 | 3 | 4 | 5;
  const rawActiveVoice = isEn && scene.voiceLineEn ? scene.voiceLineEn : scene.voiceLine;
  const rawActiveCallout = isEn && scene.onScreenTextEn ? scene.onScreenTextEn : scene.onScreenText;
  const activeVoiceLine = isEn ? rawActiveVoice : naturalizeArabicTacticalText(rawActiveVoice);
  const activeCalloutText = isEn ? rawActiveCallout : ensureArabicCanvasLabel(rawActiveCallout);
  const activeWinStart = sceneIdx === 0 ? 0 : beatEnds[sceneIdx - 1] ?? scene.startSec;
  const activeWinEnd = beatEnds[sceneIdx] ?? scene.endSec;

  const activeCaptionChunk = showSubtitles
    ? resolveActiveCaptionChunk(
        activeVoiceLine,
        activeWinStart,
        activeWinEnd,
        clampedT,
        clampedSceneIndex,
        p,
        scene.onScreenTone === 'red' ? 'red' : 'gold'
      )
    : null;

  return {
    timeSec: clampedT,
    totalDurationSec,
    progress01: clampedT / totalDurationSec,
    sceneIndex: clampedSceneIndex,
    localProgress: p,
    topCallout: activeCalloutText,
    topCalloutTone: scene.onScreenTone,
    topCalloutPopScale: p < 0.08 ? lerp(0.92, 1.03, p / 0.08) : 1.0,
    subtitleText: showSubtitles ? activeVoiceLine : '',
    activeCaptionChunk,
    textDirection: isEn ? 'ltr' : 'rtl',
    showGrass231Watermark: 0,
    camera: {
      pitchDeg,
      yawDeg,
      rollDeg,
      zoom: cameraZoom,
      panX,
      panY,
      shakeX,
      shakeY,
    },
    cameraZoom,
    cameraFocus: { x: panX, y: panY },
    freezeFrameStrength:
      (scene.povChoices && scene.povChoices.length > 0 && p < 0.72) || (scene.onScreenTone === 'red' && p < 0.35)
        ? 0.34
        : 0,
    rewindEffectStrength: scene.rewindEffect ? 0.72 * Math.sin(p * Math.PI) : 0,
    goalFlashOpacity: ball.isShot && ballShotProgress > 0.84 ? (ballShotProgress - 0.84) / 0.16 : 0,
    netRippleStrength: ball.isShot && ballShotProgress > 0.8 ? 0.82 : 0,
    energyWallStrength: 0,
    energyWallPoints: [],
    spotlightConeStrength:
      saveCard && saveCard.placement === 'center-minimal' ? 0 : hasSpotlight ? 0.56 : 0,
    passPreviews,
    turfBadges,
    tokens: [...oppTokens, ...goldTokens],
    ball,
    lines,
    polygons: [],
    corridor: null,
    arrows,
    presetPitchType: pitchFormat === '5v5' ? '5v5' : '7v7',
    visionCones,
    zoneBoxes,
    shieldArc,
    debatePillText,
    saveCard,
    followCard,
    pitchTheme,
    realisticSoccerBall: true,
    watermarkText:
      brandPack?.handle && brandPack.handle.toLowerCase() !== '@maydan.6v6'
        ? brandPack.handle
        : WATERMARK_HANDLE,
    watermarkOpacity: brandPack
      ? brandPack.watermarkOpacity
      : isLastScene
        ? Math.min(1, p * 2.5)
        : 0.22,
    brandPalette: brandPack
      ? {
          studioBg: brandPack.bgCanvas,
          stripeEven: brandPack.pitchStripeEven,
          stripeOdd: brandPack.pitchStripeOdd,
          lineColor: brandPack.pitchLineColor,
          accentGold: brandPack.accentGold,
          opponentSlate: brandPack.opponentSlate,
          watermarkHandle:
            brandPack.handle.toLowerCase() === '@maydan.6v6'
              ? '@Maydan.tactics'
              : brandPack.handle,
          watermarkOpacity: brandPack.watermarkOpacity,
        }
      : undefined,
    matchCutOverlay,
    reelsSafeBottom: true,
    playerCardOverlay,
    cinematicBroadcastPolish: true,
  };
}
