import { MATCH_FORMAT_PRESETS } from '../matchFormats';
import { ProductionViewportAspect } from '../types';
import {
  createSceneGraphPlayer,
  DirectorLanguage,
  inferActionExecutionMetadata,
  SceneGraphActionNode,
  SceneGraphAudioCue,
  SceneGraphBeat,
  SceneGraphCameraShot,
  SceneGraphOverlayCue,
  SceneGraphTacticalOverlay,
  TacticalSceneGraph,
} from './sceneGraph';

export const REF_EPISODE_7V7_MASTER_ID = 'ref-episode-7v7-231-master';

function action(
  id: string,
  beatId: string,
  timeSec: number,
  cmd: Omit<SceneGraphActionNode, 'id' | 'beatId' | 'timeSec' | 'executionSource' | 'clipOrMethodLabel'>
): SceneGraphActionNode {
  const meta = inferActionExecutionMetadata(cmd);
  return {
    id,
    beatId,
    timeSec,
    ...cmd,
    executionSource: meta.executionSource,
    clipOrMethodLabel: meta.clipOrMethodLabel,
  };
}

/**
 * Complete 7v7 (2-3-1 vs 3-2-1) Master Showcase Episode (61.5s) demonstrating:
 *   1) Mistake & 2-Man Counter-Attack Goal (away CM #10 + ST #9 break through split 2-3-1 & score)
 *   2) Freeze Frame Tactical Diagnosis with 3D turf zones/lines/rings
 *   3) Fixed 2-3-1 + Dribble + Through-Ball + Lofted High Cross + Header Goal
 *   4) Synchronized Defensive Recovery (4 home players sprint back together, close angles, block shot)
 *   5) Goalkeeper Sync Test #1: Weak Shot -> Diving SAVE
 *   6) Goalkeeper Sync Test #2: Power Shot -> Full-Stretch Dive, GOAL
 *   7) Goalkeeper Sync Test #3: Curved R2 Finesse Shot -> Magnus Bend, GOAL · R2
 *
 * Uses explicit `phase_reset` TV-replay cuts between chapters with >= 1.1s settle clearance
 * before kick wind-ups so live play inside every chapter runs 100% pure physics with ZERO ball teleporting.
 */
export function build7v7_231MasterShowcaseEpisode(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph {
  const language: DirectorLanguage = options?.language ?? 'ar';
  const aspect: ProductionViewportAspect = options?.aspect ?? '9:16';
  const preset = MATCH_FORMAT_PRESETS['7v7'];
  const durationSec = 61.5;

  const players = [
    // Home 2-3-1 (Gold / Obsidian, attacking +Z toward z = +29.2m)
    createSceneGraphPlayer({ id: 'home_gk_1', label: 'GK #1', jerseyNumber: 1, team: 'home', role: 'GK', startX: 0.8, startZ: -26.0, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_cb_5', label: 'CB #5', jerseyNumber: 5, team: 'home', role: 'CB', startX: -11.4, startZ: -11.0, startHeadingDeg: 25 }),
    createSceneGraphPlayer({ id: 'home_cb_4', label: 'CB #4', jerseyNumber: 4, team: 'home', role: 'CB', startX: 9.6, startZ: -10.5, startHeadingDeg: -15, startsWithBall: true }),
    createSceneGraphPlayer({ id: 'home_cdm_6', label: 'CDM #6', jerseyNumber: 6, team: 'home', role: 'CDM', startX: 2.0, startZ: -1.5, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'home_lw_7', label: 'LW #7', jerseyNumber: 7, team: 'home', role: 'LW', startX: -12.0, startZ: 8.5, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_rw_11', label: 'RW #11', jerseyNumber: 11, team: 'home', role: 'RW', startX: 12.0, startZ: 8.5, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_st_9', label: 'ST #9', jerseyNumber: 9, team: 'home', role: 'ST', startX: 0.0, startZ: 15.0, startHeadingDeg: 0 }),

    // Away 3-2-1 (Crimson, attacking -Z toward Home goal at z = -29.2m)
    createSceneGraphPlayer({ id: 'away_gk_1', label: 'GK #1', jerseyNumber: 1, team: 'away', role: 'GK', startX: 0.0, startZ: 26.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_rb_2', label: 'RB #2', jerseyNumber: 2, team: 'away', role: 'RB', startX: -8.5, startZ: 15.0, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_4', label: 'CB #4', jerseyNumber: 4, team: 'away', role: 'CB', startX: 0.0, startZ: 16.0, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_lb_3', label: 'LB #3', jerseyNumber: 3, team: 'away', role: 'LB', startX: 8.5, startZ: 15.0, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cm_8', label: 'CM #8', jerseyNumber: 8, team: 'away', role: 'CM', startX: -5.2, startZ: 3.5, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cm_10', label: 'CM #10', jerseyNumber: 10, team: 'away', role: 'CM', startX: 4.4, startZ: -5.8, startHeadingDeg: 185 }),
    createSceneGraphPlayer({ id: 'away_st_9', label: 'ST #9', jerseyNumber: 9, team: 'away', role: 'ST', startX: -1.6, startZ: -6.2, startHeadingDeg: 180 }),
  ];

  const beats: SceneGraphBeat[] = [
    {
      id: 'm1_counter',
      order: 1,
      startSec: 0.0,
      endSec: 10.5,
      titleAr: 'خطأ 2-3-1 ومرتدة ثنائية',
      titleEn: '2-3-1 Error & 2-Man Counter',
      narrationAr: 'المدافعان متباعدان، خطأ في الخروج يسمح لاثنين من الخصم بتمريرتين سريعتين وتسجيل هدف مرتد.',
      narrationEn: 'Split CBs gift a turnover; two attackers combine with a quick 1-2 counter and score.',
      captionAr: '❌ خطأ 2-3-1 → مرتدة ثنائية خصم → هدف',
      captionEn: '❌ 2-3-1 Error → 2-Man Counter → Goal',
      explanationAr: 'الفجوة الواسعة بين قلبي الدفاع تركت العمق مكشوفاً تماماً أمام المرتدة.',
      explanationEn: 'The huge split between the center-backs left the central lane wide open.',
      tone: 'crimson',
    },
    {
      id: 'm2_freeze',
      order: 2,
      startSec: 10.5,
      endSec: 15.0,
      titleAr: 'تجميد وشرح الفجوة',
      titleEn: 'Freeze Frame Diagnosis',
      narrationAr: 'لاحظ المنطقة الحمراء المفتوحة خلف الدفاع: لو تقارب الخطان قبل التمرير لما نجحت المرتدة.',
      narrationEn: 'Look at the red central corridor behind the split CBs that enabled the counter.',
      captionAr: '⏸ تجميد · الفجوة التي فتحت المرتدة',
      captionEn: '⏸ Freeze · The Gap Behind 2-3-1',
      explanationAr: 'الخطوط الحمراء المتقطعة تكشف انعدام التغطية والارتباط مع المحور.',
      explanationEn: 'Dashed red links reveal zero cover depth and an isolated pivot.',
      tone: 'crimson',
    },
    {
      id: 'm3_attack',
      order: 3,
      startSec: 15.0,
      endSec: 27.5,
      titleAr: 'مراوغة + بينية + عالية + رأسية',
      titleEn: 'Dribble · Through-Ball · Cross · Header',
      narrationAr: 'بعد تصحيح التمركز: مراوغة، بينية للجناح، كرة عالية، ونطحة رأس متقنة في الشباك!',
      narrationEn: 'After fixing 2-3-1: dribble, through-ball wide, lofted cross, and a powered header finish!',
      captionAr: '✓ مراوغة + بينية + كرة عالية + نطحة رأس',
      captionEn: '✓ Dribble + Through-Ball + Cross + Header',
      explanationAr: 'تنويع الحلول الهجومية بعد تثبيت التوازن الجماعي في 2-3-1.',
      explanationEn: 'Balanced 2-3-1 structure unlocks dribbling, wide runs, and aerial finishing.',
      tone: 'emerald',
    },
    {
      id: 'm4_recovery',
      order: 4,
      startSec: 27.5,
      endSec: 36.5,
      titleAr: 'ارتداد دفاعي وإغلاق الزوايا',
      titleEn: 'Collective Defensive Recovery',
      narrationAr: 'يرتد الرباعي الدفاعي معاً بسرعة متزامنة، يغلقون زوايا التمرير والتسديد، ويمنعون الهدف ببلوك حاسم!',
      narrationEn: 'Four defenders sprint back in unison, close shooting lanes, and block the strike!',
      captionAr: '🛡 ارتداد دفاعي جماعي وإغلاق الزوايا',
      captionEn: '🛡 Collective Recovery & Shot Block',
      explanationAr: 'الحفاظ على المسافة المتقاربة أثناء الارتداد يجبر المهاجم على التسديد داخل الجدار.',
      explanationEn: 'Compact recovery spacing closes angles and forces a blocked attempt.',
      tone: 'gold',
    },
    {
      id: 'm5_gk_weak',
      order: 5,
      startSec: 36.5,
      endSec: 44.5,
      titleAr: 'الحارس (1): تسديدة ضعيفة ← تصدّي',
      titleEn: 'GK Sync (1): Weak Shot Saved',
      narrationAr: 'تسديدة ضعيفة داخل متناول الحارس؛ يرتمي الحارس بتزامن كامل ويبعدها عن المرمى.',
      narrationEn: 'A low-power shot stays inside the keeper wingspan; timed dive parries it clear.',
      captionAr: '🧤 تسديدة ضعيفة → الحارس يتصدى بارتماء',
      captionEn: '🧤 Weak Shot → Diving GK Save',
      explanationAr: 'سرعة الكرة تحت حد الصد الفيزيائي فتتحول إلى تصدّي حقيقي.',
      explanationEn: 'Arrival speed is below the save limit so physics triggers a clean deflection.',
      tone: 'neutral',
    },
    {
      id: 'm6_gk_power',
      order: 6,
      startSec: 44.5,
      endSec: 52.5,
      titleAr: 'الحارس (2): تسديدة قوية ← هدف',
      titleEn: 'GK Sync (2): Power Shot Goal',
      narrationAr: 'نفس التوقيت لكن بتسديدة صاروخية للزاوية: يرتمي الحارس بأقصى امتداد لكنها تسكن الشباك!',
      narrationEn: 'Same angle, full power drive: keeper dives at full stretch but cannot stop it.',
      captionAr: '⚡ تسديدة قوية → هدف رغم ارتماء الحارس',
      captionEn: '⚡ Power Shot → Goal Past Full Dive',
      explanationAr: 'القوة والزاوية تتجاوزان سرعة ارتماء الحارس المحددة فيزيائياً.',
      explanationEn: 'Power and placement beat the keeper reaction speed envelope.',
      tone: 'emerald',
    },
    {
      id: 'm7_gk_r2',
      order: 7,
      startSec: 52.5,
      endSec: 61.5,
      titleAr: 'الحارس (3): تسديدة مقوّسة R2 ← هدف',
      titleEn: 'GK Sync (3): R2 Finesse Goal',
      narrationAr: 'دخول للداخل ثم تسديدة مقوّسة R2 بدوران قوي تلفّ حول الحارس إلى الزاوية البعيدة!',
      narrationEn: 'Cut inside and whip a curled R2 finesse shot bending past the keeper into the far corner!',
      captionAr: '🎯 هدف R2 مقوّس بالزاوية البعيدة!',
      captionEn: '🎯 Curved R2 Finesse Goal!',
      explanationAr: 'قوة ماغنوس (curveSpin) تنحني بالكرة هوائياً بعيداً عن قفازات الحارس.',
      explanationEn: 'Magnus curl bends the flight arc away from the diving keeper.',
      tone: 'gold',
    },
  ];

  const actions: SceneGraphActionNode[] = [
    // === CH 1: MISTAKE & 2-MAN COUNTER-ATTACK GOAL (0.0–10.5s) ===
    // away_cm_10 anticipates the lane as CB #4 plays a rushed central pass!
    action('ms_c1_cm10_read', 'm1_counter', 0.35, {
      actorId: 'away_cm_10',
      type: 'move',
      targetX: 4.5,
      targetZ: -4.5,
      pace: 'sprint',
    }),
    action('ms_c1_cb4_bad_pass', 'm1_counter', 0.80, {
      actorId: 'home_cb_4',
      type: 'pass',
      targetActorId: 'home_cdm_6',
      targetX: 4.4,
      targetZ: -4.4,
      powerMps: 14.5,
      loftMps: 0.1,
      passLoftType: 'ground-short',
    }),
    action('ms_c1_cm10_step', 'm1_counter', 1.15, {
      actorId: 'away_cm_10',
      type: 'intercept',
      targetX: 4.5,
      targetZ: -4.5,
      pace: 'sprint',
    }),
    action('ms_c1_ast_run', 'm1_counter', 2.4, {
      actorId: 'away_st_9',
      type: 'move',
      targetX: -2.4,
      targetZ: -14.2,
      pace: 'sprint',
    }),
    action('ms_c1_acm10_run', 'm1_counter', 3.4, {
      actorId: 'away_cm_10',
      type: 'move',
      targetX: 3.4,
      targetZ: -13.5,
      pace: 'sprint',
    }),
    // Pass 1 of counter: CM #10 -> ST #9
    action('ms_c1_cnt_pass1', 'm1_counter', 3.7, {
      actorId: 'away_cm_10',
      type: 'pass',
      targetActorId: 'away_st_9',
      passLoftType: 'through-ball',
    }),
    // Home CBs + entire 2-3-1 block scramble back together on turnover
    action('ms_c1_cb5_chase', 'm1_counter', 3.6, { actorId: 'home_cb_5', type: 'move', targetX: -6.8, targetZ: -19.0, pace: 'sprint' }),
    action('ms_c1_cb4_chase', 'm1_counter', 3.6, { actorId: 'home_cb_4', type: 'move', targetX: 6.2, targetZ: -18.5, pace: 'sprint' }),
    action('ms_c1_cdm_chase', 'm1_counter', 2.9, { actorId: 'home_cdm_6', type: 'move', targetX: -0.2, targetZ: -11.5, pace: 'sprint' }),
    action('ms_c1_lw_drop', 'm1_counter', 3.1, { actorId: 'home_lw_7', type: 'move', targetX: -8.2, targetZ: -4.5, pace: 'sprint' }),
    action('ms_c1_rw_drop', 'm1_counter', 3.1, { actorId: 'home_rw_11', type: 'move', targetX: 8.2, targetZ: -4.5, pace: 'sprint' }),
    action('ms_c1_st_drop', 'm1_counter', 3.3, { actorId: 'home_st_9', type: 'move', targetX: 0.0, targetZ: 2.5, pace: 'jog' }),
    // Away 3-2-1 pushes UP together as one compact unit supporting the counter!
    action('ms_c1_acm8_push', 'm1_counter', 2.8, { actorId: 'away_cm_8', type: 'move', targetX: -4.5, targetZ: -5.5, pace: 'sprint' }),
    action('ms_c1_arb_push', 'm1_counter', 2.9, { actorId: 'away_rb_2', type: 'move', targetX: -7.5, targetZ: 5.5, pace: 'jog' }),
    action('ms_c1_acb4_push', 'm1_counter', 2.9, { actorId: 'away_cb_4', type: 'move', targetX: 0.0, targetZ: 6.5, pace: 'jog' }),
    action('ms_c1_alb_push', 'm1_counter', 2.9, { actorId: 'away_lb_3', type: 'move', targetX: 7.5, targetZ: 5.5, pace: 'jog' }),
    // Pass 2 of counter (1-2 give-and-go): ST #9 -> CM #10 entering box!
    action('ms_c1_cnt_pass2', 'm1_counter', 5.6, {
      actorId: 'away_st_9',
      type: 'pass',
      targetActorId: 'away_cm_10',
      passLoftType: 'ground-medium',
    }),
    action('ms_c1_acm10_box', 'm1_counter', 6.2, {
      actorId: 'away_cm_10',
      type: 'move',
      targetX: 1.6,
      targetZ: -19.2,
      pace: 'sprint',
    }),
    action('ms_c1_hgk_set', 'm1_counter', 6.4, {
      actorId: 'home_gk_1',
      type: 'goalkeeper_set',
      ready: true,
      targetX: 1.1,
      targetZ: -26.0,
      facingDeg: 0,
    }),
    // Counter finish into Home's -Z goal opposite corner past the diving keeper!
    action('ms_c1_cnt_shot', 'm1_counter', 7.5, {
      actorId: 'away_cm_10',
      type: 'shoot',
      targetX: -2.2,
      targetZ: -29.35,
      powerMps: 26.0,
      loftMps: 1.9,
    }),
    action('ms_c1_hgk_dive', 'm1_counter', 7.85, {
      actorId: 'home_gk_1',
      type: 'goalkeeper_save',
      direction: 'right',
    }),

    // === CH 2: FREEZE FRAME (10.5–15.0s) ===
    action('ms_c2_frz_1', 'm2_freeze', 10.5, { actorId: 'home_cb_4', type: 'hold_face', facingDeg: 180 }),
    action('ms_c2_frz_2', 'm2_freeze', 10.5, { actorId: 'home_cb_5', type: 'hold_face', facingDeg: 165 }),
    action('ms_c2_frz_3', 'm2_freeze', 10.5, { actorId: 'home_cdm_6', type: 'hold_face', facingDeg: 180 }),
    action('ms_c2_frz_4', 'm2_freeze', 10.5, { actorId: 'away_cm_10', type: 'hold_face', facingDeg: 180 }),
    action('ms_c2_frz_5', 'm2_freeze', 10.5, { actorId: 'away_st_9', type: 'hold_face', facingDeg: 180 }),

    // === CH 3: FIXED 2-3-1 + DRIBBLE + THROUGH-BALL + HIGH CROSS + HEADER (15.0–27.5s) ===
    action('ms_c3_reset', 'm3_attack', 15.0, {
      actorId: 'home_cb_4',
      type: 'phase_reset',
      targetX: 4.0,
      targetZ: -11.2,
      positions: [
        { actorId: 'home_gk_1', x: 0.0, z: -26.0, headingDeg: 0 },
        { actorId: 'home_cb_5', x: -4.8, z: -12.0, headingDeg: 15 },
        { actorId: 'home_cb_4', x: 4.0, z: -12.0, headingDeg: -10 },
        { actorId: 'home_cdm_6', x: -0.4, z: -5.8, headingDeg: 10 },
        { actorId: 'home_lw_7', x: -9.5, z: 3.5, headingDeg: 15 },
        { actorId: 'home_rw_11', x: 9.8, z: 4.5, headingDeg: -10 },
        { actorId: 'home_st_9', x: 0.2, z: 14.0, headingDeg: 0 },
        { actorId: 'away_gk_1', x: 1.5, z: 26.2, headingDeg: 180 },
        { actorId: 'away_rb_2', x: -7.5, z: 16.0, headingDeg: 180 },
        { actorId: 'away_cb_4', x: -2.8, z: 17.8, headingDeg: 180 },
        { actorId: 'away_lb_3', x: 8.6, z: 13.5, headingDeg: 175 },
        { actorId: 'away_cm_8', x: -5.0, z: 2.0, headingDeg: 180 },
        { actorId: 'away_cm_10', x: 4.5, z: 0.5, headingDeg: 180 },
        { actorId: 'away_st_9', x: 2.0, z: -2.0, headingDeg: 180 },
      ],
    }),
    // Pass into pivot #6 (>= 1.1s settle clearance after phase_reset!)
    action('ms_c3_pass_cdm', 'm3_attack', 16.1, {
      actorId: 'home_cb_4',
      type: 'pass',
      targetActorId: 'home_cdm_6',
      passLoftType: 'ground-medium',
    }),
    // Pivot dribbles diagonally past striker pressing lane!
    action('ms_c3_cdm_dribble', 'm3_attack', 17.6, {
      actorId: 'home_cdm_6',
      type: 'move',
      targetX: 1.4,
      targetZ: 1.8,
      pace: 'jog',
      dribbleStyle: 'cut-inside',
    }),
    action('ms_c3_rw_surge', 'm3_attack', 17.8, {
      actorId: 'home_rw_11',
      type: 'move',
      targetX: 10.6,
      targetZ: 14.2,
      pace: 'sprint',
    }),
    action('ms_c3_st_box_run', 'm3_attack', 19.2, {
      actorId: 'home_st_9',
      type: 'move',
      targetX: 0.4,
      targetZ: 20.6,
      pace: 'sprint',
    }),
    // Calibrated driven diagonal ball into surging RW #11's stride (glides cleanly over 16m+)
    action('ms_c3_through_rw', 'm3_attack', 19.35, {
      actorId: 'home_cdm_6',
      type: 'pass',
      targetActorId: 'home_rw_11',
      targetX: 10.4,
      targetZ: 13.8,
      powerMps: 17.0,
      loftMps: 1.55,
      passLoftType: 'ground-long',
    }),
    // Home 2-3-1 advances TOGETHER as one connected unit behind the ball
    action('ms_c3_cb5_step', 'm3_attack', 17.9, { actorId: 'home_cb_5', type: 'move', targetX: -4.2, targetZ: -1.5, pace: 'jog' }),
    action('ms_c3_cb4_step', 'm3_attack', 17.9, { actorId: 'home_cb_4', type: 'move', targetX: 4.2, targetZ: -1.0, pace: 'jog' }),
    action('ms_c3_lw_farpost', 'm3_attack', 19.3, { actorId: 'home_lw_7', type: 'move', targetX: -5.8, targetZ: 17.8, pace: 'sprint' }),
    // Away 3-2-1 defends intelligently as ONE COMPACT UNIT: drops, slides ball-side, collapses into box!
    action('ms_c3_ast_screen', 'm3_attack', 16.6, { actorId: 'away_st_9', type: 'move', targetX: 0.5, targetZ: 2.2, pace: 'jockey' }),
    action('ms_c3_acm8_drop', 'm3_attack', 17.4, { actorId: 'away_cm_8', type: 'move', targetX: -2.6, targetZ: 9.2, pace: 'jog' }),
    action('ms_c3_acm10_drop', 'm3_attack', 17.4, { actorId: 'away_cm_10', type: 'move', targetX: 3.4, targetZ: 9.0, pace: 'jog' }),
    action('ms_c3_alb_slide', 'm3_attack', 19.6, { actorId: 'away_lb_3', type: 'move', targetX: 8.8, targetZ: 16.8, pace: 'jockey' }),
    action('ms_c3_acb4_slide', 'm3_attack', 19.6, { actorId: 'away_cb_4', type: 'move', targetX: 2.6, targetZ: 21.0, pace: 'jog' }),
    action('ms_c3_arb_slide', 'm3_attack', 19.6, { actorId: 'away_rb_2', type: 'move', targetX: -5.2, targetZ: 20.5, pace: 'jog' }),
    // Lofted high cross into the box for ST #9's header!
    action('ms_c3_high_cross', 'm3_attack', 21.8, {
      actorId: 'home_rw_11',
      type: 'pass',
      targetActorId: 'home_st_9',
      passLoftType: 'loft-cross',
      desiredApexM: 3.1,
    }),
    // Header strike into the goal!
    action('ms_c3_header', 'm3_attack', 23.65, {
      actorId: 'home_st_9',
      type: 'header',
      targetX: -1.4,
      targetZ: 29.35,
      powerMps: 17.5,
      loftMps: 1.35,
    }),
    action('ms_c3_gk_dive_hdr', 'm3_attack', 23.9, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_save',
      direction: 'right',
    }),

    // === CH 4: COLLECTIVE DEFENSIVE RECOVERY & SHOT BLOCK (27.5–36.5s) ===
    action('ms_c4_reset', 'm4_recovery', 27.5, {
      actorId: 'away_st_9',
      type: 'phase_reset',
      targetX: 0.0,
      targetZ: 1.2,
      positions: [
        { actorId: 'home_gk_1', x: 0.0, z: -26.0, headingDeg: 0 },
        { actorId: 'home_cb_5', x: -5.5, z: -2.0, headingDeg: 180 },
        { actorId: 'home_cb_4', x: 2.2, z: -1.5, headingDeg: 180 },
        { actorId: 'home_cdm_6', x: -1.4, z: 3.2, headingDeg: 180 },
        { actorId: 'home_lw_7', x: -9.0, z: 2.5, headingDeg: 165 },
        { actorId: 'home_rw_11', x: 8.8, z: 2.5, headingDeg: -165 },
        { actorId: 'home_st_9', x: 0.0, z: 9.0, headingDeg: 180 },
        { actorId: 'away_gk_1', x: 0.0, z: 26.2, headingDeg: 180 },
        { actorId: 'away_rb_2', x: -8.0, z: 14.0, headingDeg: 180 },
        { actorId: 'away_cb_4', x: 0.0, z: 15.0, headingDeg: 180 },
        { actorId: 'away_lb_3', x: 8.0, z: 14.0, headingDeg: 180 },
        { actorId: 'away_cm_8', x: -6.5, z: -1.0, headingDeg: 180 },
        { actorId: 'away_cm_10', x: 6.5, z: -1.5, headingDeg: 180 },
        { actorId: 'away_st_9', x: 0.0, z: 2.0, headingDeg: 180 },
      ],
    }),
    // Home 2-3-1 (all 6 outfielders including ST #9!) sprints back together into one compact block!
    action('ms_c4_rec_cb5', 'm4_recovery', 27.65, { actorId: 'home_cb_5', type: 'move', targetX: -3.2, targetZ: -15.5, pace: 'sprint', facingDeg: 180 }),
    action('ms_c4_rec_cb4', 'm4_recovery', 27.65, { actorId: 'home_cb_4', type: 'move', targetX: 0.2, targetZ: -14.8, pace: 'sprint', facingDeg: 180 }),
    action('ms_c4_rec_cdm', 'm4_recovery', 27.65, { actorId: 'home_cdm_6', type: 'move', targetX: -1.5, targetZ: -11.5, pace: 'sprint', facingDeg: 180 }),
    action('ms_c4_rec_lw', 'm4_recovery', 27.65, { actorId: 'home_lw_7', type: 'move', targetX: -6.8, targetZ: -13.5, pace: 'sprint', facingDeg: 170 }),
    action('ms_c4_rec_rw', 'm4_recovery', 27.65, { actorId: 'home_rw_11', type: 'move', targetX: 6.5, targetZ: -13.5, pace: 'sprint', facingDeg: -170 }),
    action('ms_c4_rec_st', 'm4_recovery', 27.65, { actorId: 'home_st_9', type: 'move', targetX: 0.0, targetZ: -6.5, pace: 'sprint', facingDeg: 180 }),
    // Away 3-2-1 attacks together as one coordinated unit supporting ST #9!
    action('ms_c4_ast_drive', 'm4_recovery', 27.8, { actorId: 'away_st_9', type: 'move', targetX: 0.0, targetZ: -11.8, pace: 'jog', dribbleStyle: 'close-control' }),
    action('ms_c4_acm8_sup', 'm4_recovery', 27.75, { actorId: 'away_cm_8', type: 'move', targetX: -5.8, targetZ: -9.8, pace: 'sprint' }),
    action('ms_c4_acm10_sup', 'm4_recovery', 27.75, { actorId: 'away_cm_10', type: 'move', targetX: 5.6, targetZ: -9.5, pace: 'sprint' }),
    action('ms_c4_arb_push', 'm4_recovery', 27.8, { actorId: 'away_rb_2', type: 'move', targetX: -7.5, targetZ: 1.5, pace: 'jog' }),
    action('ms_c4_acb4_push', 'm4_recovery', 27.8, { actorId: 'away_cb_4', type: 'move', targetX: 0.0, targetZ: 2.5, pace: 'jog' }),
    action('ms_c4_alb_push', 'm4_recovery', 27.8, { actorId: 'away_lb_3', type: 'move', targetX: 7.5, targetZ: 1.5, pace: 'jog' }),
    // Defender steps up & executes synchronized block!
    action('ms_c4_ast_shot', 'm4_recovery', 31.3, {
      actorId: 'away_st_9',
      type: 'shoot',
      targetX: 0.1,
      targetZ: -29.35,
      powerMps: 17.5,
      loftMps: 1.0,
    }),
    action('ms_c4_def_block', 'm4_recovery', 31.35, {
      actorId: 'home_cb_4',
      type: 'defender_block',
      targetX: 2.0,
      targetZ: -4.0,
    }),

    // === CH 5: GK SYNC #1 — WEAK SHOT -> SAVED BY DIVING KEEPER (36.5–44.5s) ===
    action('ms_c5_reset', 'm5_gk_weak', 36.5, {
      actorId: 'home_st_9',
      type: 'phase_reset',
      targetX: 0.2,
      targetZ: 18.6,
      positions: [
        { actorId: 'home_st_9', x: 0.2, z: 17.8, headingDeg: 0 },
        { actorId: 'away_gk_1', x: 0.0, z: 26.2, headingDeg: 180 },
        { actorId: 'home_rw_11', x: 9.0, z: 14.0, headingDeg: -20 },
        { actorId: 'home_lw_7', x: -8.5, z: 14.0, headingDeg: 20 },
        { actorId: 'away_cb_4', x: -4.8, z: 20.5, headingDeg: 165 },
        { actorId: 'away_lb_3', x: 5.5, z: 20.5, headingDeg: -165 },
        { actorId: 'away_rb_2', x: -9.8, z: 18.5, headingDeg: 165 },
      ],
    }),
    action('ms_c5_gk_set', 'm5_gk_weak', 36.7, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_set',
      ready: true,
      targetX: 0.2,
      targetZ: 26.2,
      facingDeg: 180,
    }),
    // 1.15s settle clearance after phase_reset so windup starts cleanly after stance settles
    action('ms_c5_weak_shot', 'm5_gk_weak', 37.65, {
      actorId: 'home_st_9',
      type: 'shoot',
      targetX: 0.4,
      targetZ: 29.35,
      powerMps: 13.5,
      loftMps: 0.9,
    }),
    action('ms_c5_gk_save', 'm5_gk_weak', 38.05, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_save',
      direction: 'left',
    }),

    // === CH 6: GK SYNC #2 — STRONG POWER SHOT -> GOAL (44.5–52.5s) ===
    action('ms_c6_reset', 'm6_gk_power', 44.5, {
      actorId: 'home_st_9',
      type: 'phase_reset',
      targetX: 0.2,
      targetZ: 17.8,
      positions: [
        { actorId: 'home_st_9', x: 0.2, z: 17.0, headingDeg: -8 },
        { actorId: 'away_gk_1', x: 0.2, z: 26.2, headingDeg: 180 },
        { actorId: 'away_cb_4', x: -4.8, z: 19.5, headingDeg: 165 },
        { actorId: 'away_lb_3', x: 5.5, z: 19.5, headingDeg: -165 },
      ],
    }),
    action('ms_c6_gk_set', 'm6_gk_power', 44.7, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_set',
      ready: true,
      targetX: 0.2,
      targetZ: 26.2,
      facingDeg: 180,
    }),
    // 1.15s settle clearance after phase_reset so windup starts cleanly after stance settles
    action('ms_c6_power_shot', 'm6_gk_power', 45.65, {
      actorId: 'home_st_9',
      type: 'shoot',
      targetX: -2.0,
      targetZ: 29.35,
      powerMps: 25.0,
      loftMps: 1.9,
    }),
    action('ms_c6_gk_dive', 'm6_gk_power', 45.95, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_save',
      direction: 'right',
    }),

    // === CH 7: GK SYNC #3 — CURVED R2 FINESSE SHOT -> GOAL · R2 (52.5–61.5s) ===
    action('ms_c7_reset', 'm7_gk_r2', 52.5, {
      actorId: 'home_rw_11',
      type: 'phase_reset',
      targetX: 5.4,
      targetZ: 15.8,
      positions: [
        { actorId: 'home_rw_11', x: 5.6, z: 15.0, headingDeg: -24 },
        { actorId: 'home_st_9', x: -2.8, z: 19.0, headingDeg: 15 },
        { actorId: 'away_gk_1', x: 0.6, z: 26.2, headingDeg: 180 },
        { actorId: 'away_lb_3', x: 6.8, z: 17.8, headingDeg: -150 },
        { actorId: 'away_cb_4', x: -1.8, z: 18.8, headingDeg: 170 },
      ],
    }),
    action('ms_c7_rw_cut', 'm7_gk_r2', 52.7, {
      actorId: 'home_rw_11',
      type: 'move',
      targetX: 4.5,
      targetZ: 16.5,
      pace: 'walk',
      dribbleStyle: 'cut-inside',
    }),
    // Away back line shifts across compactly to close shooting lane (while leaving R2 far-post curl!)
    action('ms_c7_alb_close', 'm7_gk_r2', 52.75, { actorId: 'away_lb_3', type: 'move', targetX: 5.5, targetZ: 17.5, pace: 'jockey' }),
    action('ms_c7_acb4_close', 'm7_gk_r2', 52.75, { actorId: 'away_cb_4', type: 'move', targetX: -0.6, targetZ: 19.8, pace: 'jockey' }),
    // Curled R2 Finesse Shot: 1.30s settle clearance, calibrated loft under crossbar + strong Magnus curl!
    action('ms_c7_r2_shot', 'm7_gk_r2', 53.8, {
      actorId: 'home_rw_11',
      type: 'shoot',
      targetX: -0.6,
      targetZ: 29.35,
      powerMps: 21.0,
      loftMps: 1.95,
      curveSpin: 6.2,
    }),
    action('ms_c7_gk_dive', 'm7_gk_r2', 54.2, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_save',
      direction: 'right',
    }),
  ];

  const cameras: SceneGraphCameraShot[] = [
    { id: 'mc_1', timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'away_cm_10', durationSec: 6.2, transition: 'cut' },
    { id: 'mc_1b', timeSec: 6.2, preset: 'follow', focusActorId: 'away_cm_10', durationSec: 4.3, transition: 'smooth' },
    { id: 'mc_2', timeSec: 10.5, preset: 'topdown', focusActorId: 'away_cm_10', durationSec: 4.5, transition: 'smooth' },
    { id: 'mc_3', timeSec: 15.0, preset: 'tactical_overview', focusActorId: 'home_cdm_6', durationSec: 5.0, transition: 'cut' },
    { id: 'mc_3b', timeSec: 20.0, preset: 'broadcast', focusActorId: 'home_st_9', durationSec: 7.5, transition: 'smooth' },
    { id: 'mc_4', timeSec: 27.5, preset: 'tactical_overview', focusActorId: 'home_cb_4', durationSec: 9.0, transition: 'cut' },
    { id: 'mc_5', timeSec: 36.5, preset: 'follow', focusActorId: 'home_st_9', durationSec: 8.0, transition: 'cut' },
    { id: 'mc_6', timeSec: 44.5, preset: 'follow', focusActorId: 'home_st_9', durationSec: 8.0, transition: 'cut' },
    { id: 'mc_7', timeSec: 52.5, preset: 'low_action', focusActorId: 'home_rw_11', durationSec: 9.0, transition: 'cut' },
  ];

  const overlays: SceneGraphOverlayCue[] = beats.flatMap((b) => [
    {
      id: `ov_top_${b.id}`,
      beatId: b.id,
      startSec: b.startSec,
      endSec: b.endSec - 0.02,
      kind: 'title' as const,
      textAr: `${b.order}/7 · ${b.titleAr}`,
      textEn: `${b.order}/7 · ${b.titleEn}`,
      position: 'top' as const,
      tone: b.tone,
      rtl: language === 'ar',
    },
    {
      id: `ov_bot_${b.id}`,
      beatId: b.id,
      startSec: b.startSec,
      endSec: b.endSec - 0.02,
      kind: 'caption' as const,
      textAr: b.captionAr,
      textEn: b.captionEn,
      subtextAr: b.explanationAr,
      subtextEn: b.explanationEn,
      position: 'bottom' as const,
      tone: b.tone,
      rtl: language === 'ar',
    },
  ]);

  const tacticalOverlays: SceneGraphTacticalOverlay[] = [
    // Ch 1 counter arrows
    { id: 'mto_c1_a1', kind: 'arrow', startSec: 3.0, endSec: 6.0, fromActorId: 'away_cm_10', toX: -2.4, toZ: -14.2, tone: 'crimson' },
    { id: 'mto_c1_a2', kind: 'arrow', startSec: 5.4, endSec: 8.2, fromActorId: 'away_st_9', toX: 1.6, toZ: -19.2, tone: 'crimson' },
    { id: 'mto_c1_r1', kind: 'ring', startSec: 2.5, endSec: 10.5, actorId: 'away_cm_10', radiusM: 1.15, tone: 'crimson' },
    { id: 'mto_c1_r2', kind: 'ring', startSec: 3.2, endSec: 10.5, actorId: 'away_st_9', radiusM: 1.15, tone: 'crimson' },

    // Ch 2 FREEZE diagnosis
    { id: 'mto_c2_z', kind: 'zone', startSec: 10.5, endSec: 15.0, x: 0.0, z: -15.5, radiusXM: 6.2, radiusZM: 4.8, tone: 'crimson' },
    { id: 'mto_c2_l1', kind: 'line', startSec: 10.5, endSec: 15.0, fromActorId: 'home_cb_5', toActorId: 'home_cb_4', tone: 'crimson', dashed: true },
    { id: 'mto_c2_l2', kind: 'line', startSec: 10.5, endSec: 15.0, fromActorId: 'away_cm_10', toActorId: 'away_st_9', tone: 'gold' },
    { id: 'mto_c2_r1', kind: 'ring', startSec: 10.5, endSec: 15.0, actorId: 'home_cb_4', radiusM: 1.2, tone: 'gold' },
    { id: 'mto_c2_r2', kind: 'ring', startSec: 10.5, endSec: 15.0, actorId: 'home_cb_5', radiusM: 1.2, tone: 'gold' },

    // Ch 3 Fixed 2-3-1 triangle + cross + header target
    { id: 'mto_c3_t1', kind: 'line', startSec: 15.0, endSec: 19.6, fromActorId: 'home_cb_5', toActorId: 'home_cb_4', tone: 'emerald' },
    { id: 'mto_c3_t2', kind: 'line', startSec: 15.0, endSec: 19.6, fromActorId: 'home_cb_4', toActorId: 'home_cdm_6', tone: 'emerald' },
    { id: 'mto_c3_t3', kind: 'line', startSec: 15.0, endSec: 19.6, fromActorId: 'home_cb_5', toActorId: 'home_cdm_6', tone: 'emerald' },
    { id: 'mto_c3_ar', kind: 'arrow', startSec: 19.4, endSec: 22.2, fromActorId: 'home_cdm_6', toX: 10.6, toZ: 14.2, tone: 'emerald' },
    { id: 'mto_c3_cr', kind: 'arrow', startSec: 21.8, endSec: 24.6, fromActorId: 'home_rw_11', toX: 0.4, toZ: 20.6, tone: 'gold' },
    { id: 'mto_c3_rs', kind: 'ring', startSec: 22.8, endSec: 27.5, actorId: 'home_st_9', radiusM: 1.35, tone: 'gold' },

    // Ch 4 Collective defensive recovery wall
    { id: 'mto_c4_l1', kind: 'line', startSec: 29.0, endSec: 36.5, fromActorId: 'home_lw_7', toActorId: 'home_cb_5', tone: 'emerald' },
    { id: 'mto_c4_l2', kind: 'line', startSec: 29.0, endSec: 36.5, fromActorId: 'home_cb_5', toActorId: 'home_cb_4', tone: 'emerald' },
    { id: 'mto_c4_l3', kind: 'line', startSec: 29.0, endSec: 36.5, fromActorId: 'home_cb_4', toActorId: 'home_rw_11', tone: 'emerald' },
    { id: 'mto_c4_z', kind: 'zone', startSec: 30.0, endSec: 36.5, x: 0.0, z: -14.0, radiusXM: 4.8, radiusZM: 2.6, tone: 'emerald' },
    { id: 'mto_c4_r', kind: 'ring', startSec: 31.3, endSec: 36.5, actorId: 'home_cb_4', radiusM: 1.25, tone: 'gold' },

    // Ch 5 GK weak shot save ring
    { id: 'mto_c5_rg', kind: 'ring', startSec: 36.5, endSec: 44.5, actorId: 'away_gk_1', radiusM: 1.35, tone: 'neutral' },
    { id: 'mto_c5_ar', kind: 'arrow', startSec: 36.8, endSec: 39.2, fromActorId: 'home_st_9', toX: 0.4, toZ: 28.5, tone: 'neutral' },

    // Ch 6 Power shot
    { id: 'mto_c6_ar', kind: 'arrow', startSec: 44.8, endSec: 47.4, fromActorId: 'home_st_9', toX: -2.0, toZ: 28.8, tone: 'emerald' },
    { id: 'mto_c6_rg', kind: 'ring', startSec: 44.5, endSec: 52.5, actorId: 'home_st_9', radiusM: 1.25, tone: 'emerald' },

    // Ch 7 R2 Finesse shot
    { id: 'mto_c7_ar', kind: 'arrow', startSec: 53.3, endSec: 56.0, fromActorId: 'home_rw_11', toX: -1.8, toZ: 28.8, tone: 'gold' },
    { id: 'mto_c7_rg', kind: 'ring', startSec: 52.5, endSec: 61.5, actorId: 'home_rw_11', radiusM: 1.3, tone: 'gold' },
  ];

  const audioCues: SceneGraphAudioCue[] = [
    ...beats.map((b) => ({
      id: `maud_${b.id}`,
      timeSec: b.startSec,
      durationSec: Number((b.endSec - b.startSec).toFixed(2)),
      kind: 'narration-beat' as const,
      label: b.titleEn,
      text: language === 'ar' ? b.narrationAr : b.narrationEn,
      gain: 1.0,
    })),
    { id: 'maud_w1', timeSec: 10.5, kind: 'whistle', label: 'Freeze whistle', gain: 0.36 },
    { id: 'maud_s1', timeSec: 7.5, kind: 'shot-strike', label: 'Counter goal strike', gain: 0.56 },
    { id: 'maud_s2', timeSec: 23.65, kind: 'shot-strike', label: 'Header strike', gain: 0.52 },
    { id: 'maud_s3', timeSec: 31.3, kind: 'shot-strike', label: 'Blocked shot', gain: 0.45 },
    { id: 'maud_s4', timeSec: 37.65, kind: 'shot-strike', label: 'Weak shot', gain: 0.34 },
    { id: 'maud_s5', timeSec: 45.65, kind: 'shot-strike', label: 'Power shot', gain: 0.62 },
    { id: 'maud_s6', timeSec: 53.8, kind: 'shot-strike', label: 'R2 finesse curl', gain: 0.58 },
  ];

  return {
    id: REF_EPISODE_7V7_MASTER_ID,
    version: 1,
    createdAtIso: '2026-12-18T00:00:00.000Z',
    sourceScript:
      language === 'ar'
        ? 'الحلقة الشاملة 7v7 (2-3-1): مرتدة ثنائية خصم وهدف، تجميد، تصحيح مع مراوغة وبينية وكرة عالية ورأسية، ارتداد دفاعي وإغلاق زوايا، وتحدي الحارس (ضعيفة تُصد، قوية هدف، وR2 مقوّسة).'
        : 'Complete 7v7 (2-3-1) Master Showcase: counter-attack goal, freeze, dribble + through-ball + high cross + header, collective recovery block, and GK sync (save, power goal, R2 finesse goal).',
    language,
    aspect,
    conceptId: 'buildup-7v7-231-master-showcase',
    titleAr: 'الحلقة الشاملة 7v7 · 2-3-1 (مرتدة · رأسية · ارتداد · R2)',
    titleEn: '7v7 Master Showcase · 2-3-1 (Counter · Header · Recovery · R2)',
    teachingObjectiveAr: 'دليل تطبيقي كامل لخطة 2-3-1 هجوماً ودفاعاً مع مزامنة واقعية للكرة وحارس المرمى.',
    teachingObjectiveEn: 'Full tactical showcase for 2-3-1 attack/defence with realistic ball & goalkeeper physics sync.',
    homeFormation: '2-3-1',
    awayFormation: '3-2-1',
    matchFormat: '7v7',
    pitchBounds: { ...preset.playableBounds },
    goalDimensions: { ...preset.goalDimensions },
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    durationSec,
    loop: true,
    ballStart: { x: 9.2, y: 0.115, z: -10.5, ownerActorId: 'home_cb_4' },
    players,
    beats,
    actions,
    cameras,
    overlays,
    tacticalOverlays,
    audioCues,
  };
}
