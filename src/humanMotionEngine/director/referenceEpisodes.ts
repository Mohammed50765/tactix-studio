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

export const REF_EPISODE_7V7_231_ID = 'ref-episode-7v7-231-buildup';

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
 * Flagship educational 7v7 (2-3-1 vs 3-2-1) reference episode built directly on MAYDAN's
 * Babylon.js 3D Human Motion Engine with 14 faceless 3D human athletes:
 *   1) Mistake (0.0–5.6s): Disconnected 2-3-1 forces a rushed central pass into a cover-shadow trap.
 *   2) Freeze Frame (5.6–10.6s): All 14 athletes hold balanced stance; 3D turf zones, crimson broken
 *      formation lines, and gold spotlight rings expose the exact spacing error.
 *   3) Correction / Reset (10.6–14.2s): Smooth reset into compact 2-3-1 with emerald run arrows
 *      and gold passing-triangle links before progressing.
 *   4) Textbook Solution (14.2–26.0s): 4 crisp passes break the press and end with a goal-bound shot.
 */
export function build7v7_231BuildUpEpisode(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph {
  const language: DirectorLanguage = options?.language ?? 'ar';
  const aspect: ProductionViewportAspect = options?.aspect ?? '9:16';
  const preset = MATCH_FORMAT_PRESETS['7v7'];
  const durationSec = 26.0;

  const players = [
    // Home 2-3-1 (Gold / Obsidian, attacking +Z toward z = +29.2m)
    createSceneGraphPlayer({
      id: 'home_gk_1',
      label: 'GK #1',
      jerseyNumber: 1,
      team: 'home',
      role: 'GK',
      startX: 0.0,
      startZ: -25.8,
      startHeadingDeg: 0,
    }),
    createSceneGraphPlayer({
      id: 'home_cb_5',
      label: 'CB #5',
      jerseyNumber: 5,
      team: 'home',
      role: 'CB',
      startX: -10.8,
      startZ: -15.5,
      startHeadingDeg: 28,
      tacticalRoleNoteAr: 'متباعد جداً في البداية — ينضم للداخل لإغلاق الفجوة',
      tacticalRoleNoteEn: 'Too wide initially — tucks inward to close the central split',
    }),
    createSceneGraphPlayer({
      id: 'home_cb_4',
      label: 'CB #4',
      jerseyNumber: 4,
      team: 'home',
      role: 'CB',
      startX: 5.8,
      startZ: -15.5,
      startHeadingDeg: -15,
      startsWithBall: true,
      tacticalRoleNoteAr: 'حامل الكرة — يُسرع في التمرير بالخطأ ثم يُبدّل الزاوية بذكاء',
      tacticalRoleNoteEn: 'Ball carrier — forces vertical pass first, then patiently switches angle',
    }),
    createSceneGraphPlayer({
      id: 'home_cdm_6',
      label: 'CDM #6',
      jerseyNumber: 6,
      team: 'home',
      role: 'CDM',
      startX: 1.8,
      startZ: -6.8,
      startHeadingDeg: 180,
      tacticalRoleNoteAr: 'المحور المفتاح — يخرج من ظل المهاجم ليصنع مثلث التمرير',
      tacticalRoleNoteEn: 'Key pivot — drops out of the cover shadow to complete the triangle',
    }),
    createSceneGraphPlayer({
      id: 'home_lw_7',
      label: 'LW #7',
      jerseyNumber: 7,
      team: 'home',
      role: 'LW',
      startX: -11.5,
      startZ: 3.5,
      startHeadingDeg: 0,
    }),
    createSceneGraphPlayer({
      id: 'home_rw_11',
      label: 'RW #11',
      jerseyNumber: 11,
      team: 'home',
      role: 'RW',
      startX: 11.5,
      startZ: 3.0,
      startHeadingDeg: 0,
    }),
    createSceneGraphPlayer({
      id: 'home_st_9',
      label: 'ST #9',
      jerseyNumber: 9,
      team: 'home',
      role: 'ST',
      startX: 0.0,
      startZ: 12.5,
      startHeadingDeg: 0,
    }),

    // Away 3-2-1 (Crimson, defending +Z goal at z = +29.2m)
    createSceneGraphPlayer({
      id: 'away_gk_1',
      label: 'GK #1',
      jerseyNumber: 1,
      team: 'away',
      role: 'GK',
      startX: 0.0,
      startZ: 26.2,
      startHeadingDeg: 180,
    }),
    createSceneGraphPlayer({
      id: 'away_rb_2',
      label: 'RB #2',
      jerseyNumber: 2,
      team: 'away',
      role: 'RB',
      startX: -8.5,
      startZ: 14.0,
      startHeadingDeg: 180,
    }),
    createSceneGraphPlayer({
      id: 'away_cb_4',
      label: 'CB #4',
      jerseyNumber: 4,
      team: 'away',
      role: 'CB',
      startX: 0.0,
      startZ: 15.0,
      startHeadingDeg: 180,
    }),
    createSceneGraphPlayer({
      id: 'away_lb_3',
      label: 'LB #3',
      jerseyNumber: 3,
      team: 'away',
      role: 'LB',
      startX: 8.5,
      startZ: 14.0,
      startHeadingDeg: 180,
    }),
    createSceneGraphPlayer({
      id: 'away_cm_8',
      label: 'CM #8',
      jerseyNumber: 8,
      team: 'away',
      role: 'CM',
      startX: -4.2,
      startZ: 1.5,
      startHeadingDeg: 180,
    }),
    createSceneGraphPlayer({
      id: 'away_cm_10',
      label: 'CM #10',
      jerseyNumber: 10,
      team: 'away',
      role: 'CM',
      startX: 4.0,
      startZ: 0.8,
      startHeadingDeg: 180,
    }),
    createSceneGraphPlayer({
      id: 'away_st_9',
      label: 'ST #9',
      jerseyNumber: 9,
      team: 'away',
      role: 'ST',
      startX: 2.4,
      startZ: -10.2,
      startHeadingDeg: 180,
    }),
  ];

  const beats: SceneGraphBeat[] = [
    {
      id: 'b1_mistake',
      order: 1,
      startSec: 0.0,
      endSec: 6.0,
      titleAr: 'أخطر غلطة بالسباعي',
      titleEn: 'Hook & Build-Up Trap',
      narrationAr:
        'التمريرة هي... هي سبب نص الأهداف اللي بتدخل عليكم بالسباعي! المدافع بيمرّر للعمق والمحور ظهره للملعب، الخصم قفل عليه ومرتدة مباشرة على مرماك.',
      narrationEn:
        'This single pass causes half the goals conceded in 7v7! The defender plays central with the pivot back-to-goal, trapped immediately.',
      captionAr: 'أخطر غلطة بالسباعي ❌',
      captionEn: 'Biggest 7v7 Mistake ❌',
      explanationAr: '',
      explanationEn: '',
      tone: 'crimson',
    },
    {
      id: 'b2_freeze',
      order: 2,
      startSec: 6.0,
      endSec: 10.5,
      titleAr: 'شوف الفجوة',
      titleEn: 'Freeze & Gap',
      narrationAr:
        'وقّف ثانية... الغلط مو من اللي مرّر وبس. شوف الأجنحة؟ واقفين بعيد ومختفين ورا الخصم، والعمق مخنوق.',
      narrationEn:
        'Freeze right here... it is not only on the passer. Look at the wingers pinned away behind defenders while the center is suffocated.',
      captionAr: 'شوف الفجوة 👀',
      captionEn: 'Spot the Gap 👀',
      explanationAr: '',
      explanationEn: '',
      tone: 'gold',
    },
    {
      id: 'b3_reset',
      order: 3,
      startSec: 10.5,
      endSec: 14.0,
      titleAr: 'نرجع ونصلّحها',
      titleEn: 'Rewind & Fix',
      narrationAr: 'نرجع ثلاث ثواني... ونصلّح التمركز بحركة وحدة بس.',
      narrationEn: 'Rewind three seconds... and fix the whole shape with one smart movement.',
      captionAr: 'نرجع ونصلّحها ⏪',
      captionEn: 'Rewind & Fix It ⏪',
      explanationAr: '',
      explanationEn: '',
      tone: 'white',
    },
    {
      id: 'b4_solution',
      order: 4,
      startSec: 14.0,
      endSec: 26.0,
      titleAr: 'كسر الضغط والهدف',
      titleEn: 'Wide Escape & Goal',
      narrationAr:
        'الجناح بيفتح على الخط وبيسحب الخصم معه... العمق فِضي لحاله، وتمريرة وحدة كسرت الفريق كامل! والنتيجة؟ انفراد صريح... وهدف من ثلاث لمسات. هلق بصراحة: بهاللقطة الغلط الأكبر على المدافع اللي مرّر... ولا على المحور اللي ما هرب؟',
      narrationEn:
        'The winger stretches wide, dragging the defender out... the center opens completely, one pass breaks the press, and a clean goal follows! Who is more at fault here: the defender or the pivot?',
      captionAr: 'افتح العرض ✅',
      captionEn: 'Stretch Wide ✅',
      explanationAr: '',
      explanationEn: '',
      tone: 'emerald',
    },
  ];

  const actions: SceneGraphActionNode[] = [
    // === BEAT 1: MISTAKE (0.0–5.6s) ===
    action('ep_b1_cb4_step', 'b1_mistake', 0.2, {
      actorId: 'home_cb_4',
      type: 'move',
      targetX: 4.8,
      targetZ: -13.4,
      pace: 'walk',
    }),
    action('ep_b1_cb5_wide', 'b1_mistake', 0.2, {
      actorId: 'home_cb_5',
      type: 'move',
      targetX: -11.4,
      targetZ: -14.8,
      pace: 'walk',
    }),
    action('ep_b1_lw_high', 'b1_mistake', 0.2, {
      actorId: 'home_lw_7',
      type: 'move',
      targetX: -11.8,
      targetZ: 5.5,
      pace: 'jog',
    }),
    action('ep_b1_rw_high', 'b1_mistake', 0.2, {
      actorId: 'home_rw_11',
      type: 'move',
      targetX: 11.8,
      targetZ: 5.2,
      pace: 'jog',
    }),
    action('ep_b1_away_st_shadow', 'b1_mistake', 0.3, {
      actorId: 'away_st_9',
      type: 'move',
      targetX: 2.6,
      targetZ: -10.0,
      pace: 'jockey',
      facingDeg: 165,
    }),
    action('ep_b1_away_cm10_pin', 'b1_mistake', 0.5, {
      actorId: 'away_cm_10',
      type: 'move',
      targetX: 3.3,
      targetZ: -3.2,
      pace: 'jog',
      facingDeg: 185,
    }),
    // Rushed central pass directly into the trap around #6
    action('ep_b1_rushed_pass', 'b1_mistake', 1.65, {
      actorId: 'home_cb_4',
      type: 'pass',
      targetActorId: 'home_cdm_6',
      passLoftType: 'ground-medium',
    }),
    // Away immediately double-presses #6 on receipt
    action('ep_b1_away_st_trap', 'b1_mistake', 2.45, {
      actorId: 'away_st_9',
      type: 'press',
      targetX: 1.9,
      targetZ: -8.3,
      pace: 'jog',
      facingDeg: 180,
    }),
    action('ep_b1_away_cm10_trap', 'b1_mistake', 2.55, {
      actorId: 'away_cm_10',
      type: 'press',
      targetX: 2.5,
      targetZ: -5.2,
      pace: 'jog',
      facingDeg: 195,
    }),
    action('ep_b1_cdm_shield', 'b1_mistake', 3.4, {
      actorId: 'home_cdm_6',
      type: 'shield',
      targetX: 1.6,
      targetZ: -6.8,
      dribbleStyle: 'shield-carry',
    }),

    // === BEAT 2: FREEZE FRAME (6.0–10.5s) — hold all active actors cleanly ===
    action('ep_b2_frz_cb4', 'b2_freeze', 6.0, { actorId: 'home_cb_4', type: 'hold_face', facingDeg: -10 }),
    action('ep_b2_frz_cb5', 'b2_freeze', 6.0, { actorId: 'home_cb_5', type: 'hold_face', facingDeg: 35 }),
    action('ep_b2_frz_cdm6', 'b2_freeze', 6.0, { actorId: 'home_cdm_6', type: 'hold_face', facingDeg: 180 }),
    action('ep_b2_frz_lw7', 'b2_freeze', 6.0, { actorId: 'home_lw_7', type: 'hold_face', facingDeg: 135 }),
    action('ep_b2_frz_rw11', 'b2_freeze', 6.0, { actorId: 'home_rw_11', type: 'hold_face', facingDeg: -135 }),
    action('ep_b2_frz_st9', 'b2_freeze', 6.0, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 180 }),
    action('ep_b2_frz_ast9', 'b2_freeze', 6.0, { actorId: 'away_st_9', type: 'hold_face', facingDeg: 190 }),
    action('ep_b2_frz_acm10', 'b2_freeze', 6.0, { actorId: 'away_cm_10', type: 'hold_face', facingDeg: 195 }),
    action('ep_b2_frz_acm8', 'b2_freeze', 6.0, { actorId: 'away_cm_8', type: 'hold_face', facingDeg: 165 }),

    // === BEAT 3: RESET & COMPACT FIX (10.5–14.0s) ===
    // All teammates tighten into compact 2-3-1 angles first
    action('ep_b3_cb5_in', 'b3_reset', 10.55, {
      actorId: 'home_cb_5',
      type: 'move',
      targetX: -5.4,
      targetZ: -15.0,
      pace: 'sprint',
      facingDeg: 25,
    }),
    action('ep_b3_cb4_in', 'b3_reset', 10.55, {
      actorId: 'home_cb_4',
      type: 'move',
      targetX: 4.8,
      targetZ: -15.2,
      pace: 'jog',
      facingDeg: -20,
    }),
    action('ep_b3_lw_drop', 'b3_reset', 10.6, {
      actorId: 'home_lw_7',
      type: 'move',
      targetX: -10.0,
      targetZ: -4.2,
      pace: 'sprint',
      facingDeg: 40,
    }),
    action('ep_b3_rw_drop', 'b3_reset', 10.6, {
      actorId: 'home_rw_11',
      type: 'move',
      targetX: 9.8,
      targetZ: -3.2,
      pace: 'sprint',
      facingDeg: -35,
    }),
    action('ep_b3_st_reset', 'b3_reset', 10.6, {
      actorId: 'home_st_9',
      type: 'move',
      targetX: 0.8,
      targetZ: 10.5,
      pace: 'walk',
      facingDeg: 180,
    }),
    action('ep_b3_away_st_back', 'b3_reset', 10.65, {
      actorId: 'away_st_9',
      type: 'move',
      targetX: -1.8,
      targetZ: -4.2,
      pace: 'jog',
      facingDeg: 185,
    }),
    action('ep_b3_away_cm10_back', 'b3_reset', 10.65, {
      actorId: 'away_cm_10',
      type: 'move',
      targetX: 4.6,
      targetZ: 3.0,
      pace: 'jog',
      facingDeg: 180,
    }),
    action('ep_b3_away_cm8_back', 'b3_reset', 10.65, {
      actorId: 'away_cm_8',
      type: 'move',
      targetX: -4.6,
      targetZ: 2.5,
      pace: 'jog',
      facingDeg: 180,
    }),
    // Safe back-pass to CB #5 once CB #5 tucks into the compact split
    action('ep_b3_reset_pass', 'b3_reset', 11.95, {
      actorId: 'home_cdm_6',
      type: 'pass',
      targetActorId: 'home_cb_5',
      passLoftType: 'ground-short',
    }),
    // Pivot drops diagonally out of the cover shadow into the open pocket after release
    action('ep_b3_cdm_drop', 'b3_reset', 12.55, {
      actorId: 'home_cdm_6',
      type: 'move',
      targetX: -0.4,
      targetZ: -9.8,
      pace: 'jog',
      facingDeg: -10,
    }),

    // === BEAT 4: TEXTBOOK 4-PASS PROGRESSION & GOAL (14.0–26.0s) ===
    // Pass 1: CB #5 -> CB #4 (shifts Away ST #9 laterally to open central seam)
    action('ep_b4_pass_1', 'b4_solution', 14.35, {
      actorId: 'home_cb_5',
      type: 'pass',
      targetActorId: 'home_cb_4',
      passLoftType: 'ground-medium',
    }),
    action('ep_b4_away_st_shift', 'b4_solution', 14.65, {
      actorId: 'away_st_9',
      type: 'move',
      targetX: 3.4,
      targetZ: -6.8,
      pace: 'jog',
      facingDeg: 170,
    }),
    action('ep_b4_cdm_pocket', 'b4_solution', 15.1, {
      actorId: 'home_cdm_6',
      type: 'move',
      targetX: -0.8,
      targetZ: -7.5,
      pace: 'walk',
      facingDeg: 20,
    }),
    // Pass 2: CB #4 -> CDM #6 in the free central pocket
    action('ep_b4_pass_2', 'b4_solution', 16.15, {
      actorId: 'home_cb_4',
      type: 'pass',
      targetActorId: 'home_cdm_6',
      passLoftType: 'ground-medium',
    }),
    // Wingers & ST explode forward together
    action('ep_b4_rw_run', 'b4_solution', 16.2, {
      actorId: 'home_rw_11',
      type: 'move',
      targetX: 9.2,
      targetZ: 6.4,
      pace: 'sprint',
    }),
    action('ep_b4_lw_weak', 'b4_solution', 16.4, {
      actorId: 'home_lw_7',
      type: 'move',
      targetX: -7.6,
      targetZ: 10.2,
      pace: 'jog',
    }),
    action('ep_b4_st_peel', 'b4_solution', 16.8, {
      actorId: 'home_st_9',
      type: 'move',
      targetX: 1.4,
      targetZ: 17.0,
      pace: 'sprint',
    }),
    // Away midfield & back line shift compactly but react slightly late
    action('ep_b4_away_lb_shift', 'b4_solution', 17.2, {
      actorId: 'away_lb_3',
      type: 'move',
      targetX: 8.0,
      targetZ: 11.4,
      pace: 'jog',
      facingDeg: 170,
    }),
    action('ep_b4_away_cb_cover', 'b4_solution', 17.4, {
      actorId: 'away_cb_4',
      type: 'move',
      targetX: -1.2,
      targetZ: 16.8,
      pace: 'jog',
      facingDeg: 175,
    }),
    action('ep_b4_away_rb_tuck', 'b4_solution', 17.4, {
      actorId: 'away_rb_2',
      type: 'move',
      targetX: -6.2,
      targetZ: 14.8,
      pace: 'jog',
      facingDeg: 165,
    }),
    // Pass 3: CDM #6 -> RW #11 wide progressive driven pass (loft 1.55m/s glides cleanly without dying on turf)
    action('ep_b4_pass_3', 'b4_solution', 17.95, {
      actorId: 'home_cdm_6',
      type: 'pass',
      targetActorId: 'home_rw_11',
      targetX: 9.2,
      targetZ: 6.4,
      powerMps: 17.5,
      loftMps: 1.55,
      passLoftType: 'ground-long',
    }),
    action('ep_b4_rw_drive', 'b4_solution', 19.9, {
      actorId: 'home_rw_11',
      type: 'move',
      targetX: 7.4,
      targetZ: 11.4,
      pace: 'jog',
      dribbleStyle: 'close-control',
    }),
    // Pass 4: RW #11 -> ST #9 cut-in pass into the box after clean trap!
    action('ep_b4_pass_4', 'b4_solution', 20.6, {
      actorId: 'home_rw_11',
      type: 'pass',
      targetActorId: 'home_st_9',
      targetX: 1.4,
      targetZ: 17.0,
      powerMps: 15.8,
      loftMps: 1.4,
      passLoftType: 'ground-medium',
    }),
    // Striker strikes decisively into the 7v7 goal net!
    action('ep_b4_gk_set', 'b4_solution', 20.5, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_set',
      ready: true,
      targetX: 0.4,
      targetZ: 26.2,
      facingDeg: 180,
    }),
    action('ep_b4_st_step', 'b4_solution', 21.6, {
      actorId: 'home_st_9',
      type: 'move',
      targetX: 1.1,
      targetZ: 19.2,
      pace: 'walk',
      facingDeg: -8,
    }),
    action('ep_b4_shot', 'b4_solution', 22.15, {
      actorId: 'home_st_9',
      type: 'shoot',
      targetX: -1.5,
      targetZ: 29.35,
      powerMps: 22.5,
      loftMps: 1.9,
    }),
    action('ep_b4_gk_dive', 'b4_solution', 22.35, {
      actorId: 'away_gk_1',
      type: 'goalkeeper_save',
      direction: 'right',
    }),
    // Celebrate / hold crisp finishing stance
    action('ep_b4_hold_st', 'b4_solution', 23.8, {
      actorId: 'home_st_9',
      type: 'hold_face',
      facingDeg: 0,
    }),
  ];

  const cameras: SceneGraphCameraShot[] = [
    {
      id: 'cam_b1',
      timeSec: 0.0,
      preset: 'tactical_overview',
      focusActorId: 'home_cdm_6',
      durationSec: 6.0,
      transition: 'cut',
      labelAr: 'نظرة تكتيكية — كمين الضغط',
      labelEn: 'Tactical View — Press Trap',
    },
    {
      id: 'cam_b2_freeze',
      timeSec: 6.0,
      preset: 'topdown',
      focusActorId: 'home_cdm_6',
      durationSec: 4.5,
      transition: 'smooth',
      labelAr: 'علوية — شوف الفجوة',
      labelEn: 'Overhead — Spot the Gap',
    },
    {
      id: 'cam_b3_reset',
      timeSec: 10.5,
      preset: 'tactical_overview',
      focusActorId: 'home_cdm_6',
      durationSec: 5.7,
      transition: 'smooth',
      labelAr: 'نظرة تكتيكية — إعادة وتصحيح',
      labelEn: 'Tactical View — Rewind & Fix',
    },
    {
      id: 'cam_b4_prog',
      timeSec: 16.2,
      // Keep tactical_overview so wide wingers at ±9.2–11.8m stay fully framed in 9:16 Reels
      preset: 'tactical_overview',
      focusActorId: 'centroid',
      durationSec: 4.0,
      transition: 'smooth',
      labelAr: 'تكتيكية — فتح العرض وكسر الضغط',
      labelEn: 'Tactical — Wide Escape & Progression',
    },
    {
      id: 'cam_b4_finish',
      timeSec: 20.2,
      preset: 'follow',
      focusActorId: 'home_st_9',
      durationSec: 5.8,
      transition: 'smooth',
      labelAr: 'تتبّع — الإنهاء في المرمى',
      labelEn: 'Follow — Goal Finish',
    },
  ];

  const overlays: SceneGraphOverlayCue[] = [
    // Phase 1 (0.0–6.0s): Hook & Trap
    {
      id: 'ov_b1_top',
      beatId: 'b1_mistake',
      startSec: 0.0,
      endSec: 5.95,
      kind: 'title',
      textAr: 'تحليل السباعي · 2-3-1',
      textEn: '7v7 Breakdown · 2-3-1',
      position: 'top',
      tone: 'crimson',
      rtl: language === 'ar',
    },
    {
      id: 'ov_b1_bot_hook',
      beatId: 'b1_mistake',
      startSec: 0.0,
      endSec: 3.0,
      kind: 'caption',
      textAr: 'أخطر غلطة بالسباعي ❌',
      textEn: 'Biggest 7v7 Mistake ❌',
      position: 'bottom',
      tone: 'crimson',
      rtl: language === 'ar',
    },
    {
      id: 'ov_b1_bot_trap',
      beatId: 'b1_mistake',
      startSec: 3.0,
      endSec: 5.95,
      kind: 'caption',
      textAr: 'كمين ضغط 🪤',
      textEn: 'Pressing Trap 🪤',
      position: 'bottom',
      tone: 'crimson',
      rtl: language === 'ar',
    },

    // Phase 2 (6.0–10.5s): Freeze & Gap
    {
      id: 'ov_b2_top',
      beatId: 'b2_freeze',
      startSec: 6.0,
      endSec: 10.45,
      kind: 'title',
      textAr: '⏸ وقّف ثانية',
      textEn: '⏸ FREEZE FRAME',
      position: 'top',
      tone: 'gold',
      rtl: language === 'ar',
    },
    {
      id: 'ov_b2_bot',
      beatId: 'b2_freeze',
      startSec: 6.0,
      endSec: 10.45,
      kind: 'caption',
      textAr: 'شوف الفجوة 👀',
      textEn: 'Spot the Gap 👀',
      position: 'bottom',
      tone: 'gold',
      rtl: language === 'ar',
    },

    // Phase 3 (10.5–14.0s): Rewind & Fix
    {
      id: 'ov_b3_top',
      beatId: 'b3_reset',
      startSec: 10.5,
      endSec: 13.95,
      kind: 'title',
      textAr: 'إعادة التمركز',
      textEn: 'RESET SHAPE',
      position: 'top',
      tone: 'white',
      rtl: language === 'ar',
    },
    {
      id: 'ov_b3_bot',
      beatId: 'b3_reset',
      startSec: 10.5,
      endSec: 13.95,
      kind: 'caption',
      textAr: 'نرجع ونصلّحها ⏪',
      textEn: 'Rewind & Fix It ⏪',
      position: 'bottom',
      tone: 'white',
      rtl: language === 'ar',
    },

    // Phase 4 (14.0–26.0s): Wide Escape, Goal & 50/50 Debate Loop
    {
      id: 'ov_b4_top',
      beatId: 'b4_solution',
      startSec: 14.0,
      endSec: 25.95,
      kind: 'title',
      textAr: 'الحل التكتيكي ✅',
      textEn: 'THE FIX ✅',
      position: 'top',
      tone: 'emerald',
      rtl: language === 'ar',
    },
    {
      id: 'ov_b4_bot_wide',
      beatId: 'b4_solution',
      startSec: 14.0,
      endSec: 18.5,
      kind: 'caption',
      textAr: 'افتح العرض ✅',
      textEn: 'Stretch Wide ✅',
      position: 'bottom',
      tone: 'emerald',
      rtl: language === 'ar',
    },
    {
      id: 'ov_b4_bot_break',
      beatId: 'b4_solution',
      startSec: 18.5,
      endSec: 22.5,
      kind: 'caption',
      textAr: 'كسر الضغط ⚽',
      textEn: 'Break the Press ⚽',
      position: 'bottom',
      tone: 'gold',
      rtl: language === 'ar',
    },
    {
      id: 'ov_b4_bot_debate',
      beatId: 'b4_solution',
      startSec: 22.5,
      endSec: 25.95,
      kind: 'summary',
      textAr: 'الغلط على مين؟ 👇',
      textEn: 'Whose Fault Is It? 👇',
      position: 'bottom',
      tone: 'white',
      rtl: language === 'ar',
    },
  ];

  // Broadcast 3D Turf AR Graphics directly on the grass under the players' boots
  const tacticalOverlays: SceneGraphTacticalOverlay[] = [
    // Beat 1 subtle warning ring on trapped pivot as pass arrives
    { id: 'to_b1_cb4_ring', kind: 'ring', startSec: 0.0, endSec: 2.2, actorId: 'home_cb_4', radiusM: 1.05, tone: 'gold' },
    { id: 'to_b1_trap_ring', kind: 'ring', startSec: 2.6, endSec: 6.0, actorId: 'home_cdm_6', radiusM: 1.25, tone: 'crimson' },

    // Beat 2 FREEZE FRAME (6.0–10.5s): full diagnostic 3D tactical drawing!
    {
      id: 'to_b2_zone_trap',
      kind: 'zone',
      startSec: 6.0,
      endSec: 10.5,
      x: 1.9,
      z: -6.9,
      radiusXM: 3.3,
      radiusZM: 2.9,
      tone: 'crimson',
    },
    {
      id: 'to_b2_zone_gap',
      kind: 'zone',
      startSec: 6.0,
      endSec: 10.5,
      x: -3.2,
      z: -11.4,
      radiusXM: 5.8,
      radiusZM: 2.6,
      tone: 'crimson',
    },
    { id: 'to_b2_line_cb', kind: 'line', startSec: 6.0, endSec: 10.5, fromActorId: 'home_cb_5', toActorId: 'home_cb_4', tone: 'crimson', dashed: true },
    { id: 'to_b2_line_blk', kind: 'line', startSec: 6.0, endSec: 10.5, fromActorId: 'home_cb_4', toActorId: 'home_cdm_6', tone: 'crimson', dashed: true },
    { id: 'to_b2_line_lw', kind: 'line', startSec: 6.0, endSec: 10.5, fromActorId: 'home_cdm_6', toActorId: 'home_lw_7', tone: 'crimson', dashed: true },
    { id: 'to_b2_line_rw', kind: 'line', startSec: 6.0, endSec: 10.5, fromActorId: 'home_cdm_6', toActorId: 'home_rw_11', tone: 'crimson', dashed: true },
    { id: 'to_b2_ring_cdm', kind: 'ring', startSec: 6.0, endSec: 10.5, actorId: 'home_cdm_6', radiusM: 1.3, tone: 'gold' },
    { id: 'to_b2_ring_cb4', kind: 'ring', startSec: 6.0, endSec: 10.5, actorId: 'home_cb_4', radiusM: 1.15, tone: 'gold' },
    { id: 'to_b2_ring_ast', kind: 'ring', startSec: 6.0, endSec: 10.5, actorId: 'away_st_9', radiusM: 1.05, tone: 'crimson' },
    { id: 'to_b2_ring_acm', kind: 'ring', startSec: 6.0, endSec: 10.5, actorId: 'away_cm_10', radiusM: 1.05, tone: 'crimson' },

    // Beat 3 RESET & CORRECTION (10.5–14.0s): emerald movement arrows + gold triangle
    { id: 'to_b3_arr_cb5', kind: 'arrow', startSec: 10.5, endSec: 13.5, fromActorId: 'home_cb_5', toX: -5.4, toZ: -15.0, tone: 'emerald' },
    { id: 'to_b3_arr_cdm', kind: 'arrow', startSec: 10.5, endSec: 13.9, fromActorId: 'home_cdm_6', toX: -0.4, toZ: -9.8, tone: 'emerald' },
    { id: 'to_b3_arr_lw', kind: 'arrow', startSec: 10.5, endSec: 13.5, fromActorId: 'home_lw_7', toX: -10.0, toZ: -4.2, tone: 'emerald' },
    { id: 'to_b3_arr_rw', kind: 'arrow', startSec: 10.5, endSec: 13.5, fromActorId: 'home_rw_11', toX: 9.8, toZ: -3.2, tone: 'emerald' },
    { id: 'to_b3_tri_1', kind: 'line', startSec: 12.5, endSec: 14.0, fromActorId: 'home_cb_5', toActorId: 'home_cb_4', tone: 'gold' },
    { id: 'to_b3_tri_2', kind: 'line', startSec: 12.5, endSec: 14.0, fromActorId: 'home_cb_5', toActorId: 'home_cdm_6', tone: 'gold' },
    { id: 'to_b3_tri_3', kind: 'line', startSec: 12.5, endSec: 14.0, fromActorId: 'home_cb_4', toActorId: 'home_cdm_6', tone: 'gold' },

    // Beat 4 TEXTBOOK SOLUTION (14.0–26.0s): emerald free pocket zone + live passing triangle + finish arrow!
    {
      id: 'to_b4_pocket_zone',
      kind: 'zone',
      startSec: 14.0,
      endSec: 18.8,
      x: -0.8,
      z: -7.5,
      radiusXM: 3.1,
      radiusZM: 2.5,
      tone: 'emerald',
    },
    { id: 'to_b4_ring_cdm', kind: 'ring', startSec: 14.0, endSec: 19.0, actorId: 'home_cdm_6', radiusM: 1.25, tone: 'emerald' },
    { id: 'to_b4_tri_a', kind: 'line', startSec: 14.0, endSec: 19.5, fromActorId: 'home_cb_4', toActorId: 'home_cdm_6', tone: 'emerald' },
    { id: 'to_b4_tri_b', kind: 'line', startSec: 14.0, endSec: 19.5, fromActorId: 'home_cdm_6', toActorId: 'home_rw_11', tone: 'emerald' },
    { id: 'to_b4_tri_c', kind: 'line', startSec: 14.0, endSec: 16.5, fromActorId: 'home_cb_5', toActorId: 'home_cdm_6', tone: 'emerald' },
    { id: 'to_b4_ring_rw', kind: 'ring', startSec: 18.0, endSec: 21.2, actorId: 'home_rw_11', radiusM: 1.2, tone: 'emerald' },
    { id: 'to_b4_arr_through', kind: 'arrow', startSec: 19.6, endSec: 22.0, fromActorId: 'home_rw_11', toX: 1.4, toZ: 17.5, tone: 'emerald' },
    { id: 'to_b4_ring_st', kind: 'ring', startSec: 20.4, endSec: 26.0, actorId: 'home_st_9', radiusM: 1.3, tone: 'gold' },
    { id: 'to_b4_arr_goal', kind: 'arrow', startSec: 21.8, endSec: 24.4, fromActorId: 'home_st_9', toX: -1.5, toZ: 28.5, tone: 'gold' },
  ];

  const audioCues: SceneGraphAudioCue[] = [
    ...beats.map((b) => ({
      id: `aud_nar_${b.id}`,
      timeSec: b.startSec,
      durationSec: Number((b.endSec - b.startSec).toFixed(2)),
      kind: 'narration-beat' as const,
      label: b.titleEn,
      text: language === 'ar' ? b.narrationAr : b.narrationEn,
      gain: 1.0,
    })),
    { id: 'aud_whistle_freeze', timeSec: 6.0, kind: 'whistle', label: 'Freeze whistle', gain: 0.35 },
    { id: 'aud_pass_b1', timeSec: 2.25, kind: 'pass-kick', label: 'Rushed pass', gain: 0.4 },
    { id: 'aud_pass_b3', timeSec: 11.95, kind: 'pass-kick', label: 'Reset pass', gain: 0.35 },
    { id: 'aud_pass_b4_1', timeSec: 14.9, kind: 'pass-kick', label: 'Switch pass', gain: 0.38 },
    { id: 'aud_pass_b4_2', timeSec: 16.6, kind: 'pass-kick', label: 'Vertical pocket pass', gain: 0.42 },
    { id: 'aud_pass_b4_3', timeSec: 18.55, kind: 'pass-kick', label: 'Wide progression pass', gain: 0.42 },
    { id: 'aud_pass_b4_4', timeSec: 20.7, kind: 'pass-kick', label: 'Through ball', gain: 0.45 },
    { id: 'aud_shot_goal', timeSec: 22.8, kind: 'shot-strike', label: 'Goal strike', gain: 0.58 },
  ];

  return {
    id: REF_EPISODE_7V7_231_ID,
    version: 1,
    createdAtIso: '2026-12-18T00:00:00.000Z',
    sourceScript:
      language === 'ar'
        ? beats.map((b) => b.narrationAr).join(' ')
        : beats.map((b) => b.narrationEn).join(' '),
    language,
    aspect,
    conceptId: 'buildup-7v7-231-mistake-vs-fix',
    titleAr: 'أخطر غلطة بالسباعي ❌ · 7v7 (2-3-1)',
    titleEn: 'Biggest 7v7 Mistake ❌ · 2-3-1 Build-Up',
    teachingObjectiveAr: 'تعلّم كيف تفتح العرض وتُخرج المحور من ظل المهاجم لكسر الضغط الجماعي 3-2-1.',
    teachingObjectiveEn: 'Learn how stretching wide releases the pivot from the cover shadow to break a 3-2-1 block.',
    homeFormation: '2-3-1',
    awayFormation: '3-2-1',
    matchFormat: '7v7',
    pitchBounds: { ...preset.playableBounds },
    goalDimensions: { ...preset.goalDimensions },
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    durationSec,
    loop: true,
    ballStart: { x: 5.8, y: 0.115, z: -14.7, ownerActorId: 'home_cb_4' },
    players,
    beats,
    actions,
    cameras,
    overlays,
    tacticalOverlays,
    audioCues,
  };
}
