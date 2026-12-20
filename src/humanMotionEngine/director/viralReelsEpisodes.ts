import { REELS_PITCH_PRESETS } from '../matchFormats';
import { ProductionViewportAspect, ScenarioPlayerSpec } from '../types';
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

export type ViralReelEpisodeId =
  | 'ep-7v7-buildup-321'
  | 'ep-6v6-sideline-trap'
  | 'ep-5v5-diamond-counter'
  | 'ep-7v7-blindside-run';

export interface ViralReelEpisodeMeta {
  id: ViralReelEpisodeId;
  format: '5v5' | '6v6' | '7v7';
  formationLabel: string;
  durationSec: number;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  badgeAr: string;
  badgeEn: string;
}

export const VIRAL_REEL_EPISODES: readonly ViralReelEpisodeMeta[] = [
  {
    id: 'ep-7v7-buildup-321',
    format: '7v7',
    formationLabel: '3-2-1',
    durationSec: 26.0,
    titleAr: 'أخطر غلطة بالسباعي ❌',
    titleEn: 'Biggest 7v7 Mistake ❌',
    subtitleAr: 'بناء الهجمة 3-2-1 · خطأ → تجميد → إعادة → هدف',
    subtitleEn: '3-2-1 Build-Up · Trap → Freeze → Rewind → Goal',
    badgeAr: '7v7 · 26ث',
    badgeEn: '7v7 · 26s',
  },
  {
    id: 'ep-6v6-sideline-trap',
    format: '6v6',
    formationLabel: '2-2-1',
    durationSec: 25.0,
    titleAr: 'فخ خط التماس بالسداسي 🪤',
    titleEn: '6v6 Sideline Trap 🪤',
    subtitleAr: 'اللاعب الثالث 2-2-1 · مثلث سريع وهدف',
    subtitleEn: 'Third-Man Triangle 2-2-1 · Escape & Finish',
    badgeAr: '6v6 · 25ث',
    badgeEn: '6v6 · 25s',
  },
  {
    id: 'ep-5v5-diamond-counter',
    format: '5v5',
    formationLabel: '1-2-1',
    durationSec: 24.5,
    titleAr: 'ليش بتتلقوا مرتدات بالخماسي؟ 🛑',
    titleEn: '5v5 Diamond Counter Trap 🛑',
    subtitleAr: 'توازن الماسة 1-2-1 · ون-تو وإنهاء حاسم',
    subtitleEn: '1-2-1 Balance · One-Two & Clinical Strike',
    badgeAr: '5v5 · 24.5ث',
    badgeEn: '5v5 · 24.5s',
  },
  {
    id: 'ep-7v7-blindside-run',
    format: '7v7',
    formationLabel: '3-2-1',
    durationSec: 25.5,
    titleAr: 'النقطة العمياء اللي بتقتل أي مدافع 👀',
    titleEn: 'The Blindside Run 👀',
    subtitleAr: 'توقيت الانطلاقة ورا كتف المدافع وهدف قاتل',
    subtitleEn: 'Behind-the-Shoulder Timing & Through Ball',
    badgeAr: '7v7 · 25.5ث',
    badgeEn: '7v7 · 25.5s',
  },
] as const;

function act(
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

/** Ensures EVERY active actor (all 10–14 players) receives hold_face during bullet-time freeze beats. */
function appendFullTeamFreezeHolds(
  prefix: string,
  freezeSec: number,
  players: readonly ScenarioPlayerSpec[],
  actions: SceneGraphActionNode[]
): void {
  const alreadyHeld = new Set(
    actions
      .filter((a) => a.beatId === 'b2_freeze' && a.type === 'hold_face')
      .map((a) => a.actorId)
  );
  for (const p of players) {
    if (alreadyHeld.has(p.id)) continue;
    actions.push(
      act(`${prefix}_hold_${p.id}`, 'b2_freeze', freezeSec, {
        actorId: p.id,
        type: 'hold_face',
        facingDeg: p.team === 'home' ? 0 : 180,
      })
    );
  }
}

function makeAudioCues(
  beats: SceneGraphBeat[],
  language: DirectorLanguage,
  freezeSec: number,
  sfx: Array<{ id: string; timeSec: number; kind: 'pass-kick' | 'shot-strike'; label: string; gain?: number }>
): SceneGraphAudioCue[] {
  return [
    ...beats.map((b) => ({
      id: `aud_nar_${b.id}`,
      timeSec: b.startSec,
      durationSec: Number((b.endSec - b.startSec).toFixed(2)),
      kind: 'narration-beat' as const,
      label: b.titleEn,
      text: language === 'ar' ? b.narrationAr : b.narrationEn,
      gain: 1.0,
    })),
    { id: 'aud_whistle_freeze', timeSec: freezeSec, kind: 'whistle' as const, label: 'Freeze whistle', gain: 0.34 },
    ...sfx.map((s) => ({
      id: s.id,
      timeSec: s.timeSec,
      kind: s.kind,
      label: s.label,
      gain: s.gain ?? (s.kind === 'shot-strike' ? 0.56 : 0.4),
    })),
  ];
}

/**
 * Viral Episode 1: `ep-7v7-buildup-321` (26s, 46m×28m pitch, Home 3-2-1 vs Away 2-3-1)
 * «أخطر غلطة بالسباعي ❌»
 */
export function buildEpisode7v7BuildUp321(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph {
  const language: DirectorLanguage = options?.language ?? 'ar';
  const aspect: ProductionViewportAspect = options?.aspect ?? '9:16';
  const preset = REELS_PITCH_PRESETS['7v7'];
  const durationSec = 26.0;

  const players = [
    // Home 3-2-1 attacking +Z (goal at z = +21.8m)
    createSceneGraphPlayer({ id: 'home_gk_1', label: 'الحارس', jerseyNumber: 1, team: 'home', role: 'GK', startX: 0.0, startZ: -19.2, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_lb_3', label: 'الظهير الأيسر', jerseyNumber: 3, team: 'home', role: 'LB', startX: -8.6, startZ: -12.6, startHeadingDeg: 22 }),
    createSceneGraphPlayer({ id: 'home_cb_4', label: 'المدافع', jerseyNumber: 4, team: 'home', role: 'CB', startX: 2.2, startZ: -13.0, startHeadingDeg: -10, startsWithBall: true }),
    createSceneGraphPlayer({ id: 'home_rb_2', label: 'الظهير الأيمن', jerseyNumber: 2, team: 'home', role: 'RB', startX: 8.8, startZ: -11.8, startHeadingDeg: -22 }),
    createSceneGraphPlayer({ id: 'home_cdm_6', label: 'المحور', jerseyNumber: 6, team: 'home', role: 'CDM', startX: 0.6, startZ: -5.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'home_rw_11', label: 'الجناح الأيمن', jerseyNumber: 11, team: 'home', role: 'RW', startX: 8.2, startZ: 2.8, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_st_9', label: 'المهاجم', jerseyNumber: 9, team: 'home', role: 'ST', startX: -1.4, startZ: 10.6, startHeadingDeg: 0 }),

    // Away 2-3-1 defending +Z goal
    createSceneGraphPlayer({ id: 'away_gk_1', label: 'حارس الخصم', jerseyNumber: 1, team: 'away', role: 'GK', startX: 0.0, startZ: 19.6, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_5', label: 'مدافع الخصم', jerseyNumber: 5, team: 'away', role: 'CB', startX: -4.2, startZ: 11.4, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_4', label: 'قلب الدفاع', jerseyNumber: 4, team: 'away', role: 'CB', startX: 3.6, startZ: 11.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_lw_7', label: 'جناح الخصم', jerseyNumber: 7, team: 'away', role: 'LW', startX: -6.8, startZ: 2.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cm_8', label: 'وسط الخصم', jerseyNumber: 8, team: 'away', role: 'CM', startX: 3.2, startZ: 1.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_rw_11', label: 'ظهير الخصم', jerseyNumber: 11, team: 'away', role: 'RW', startX: 7.4, startZ: 4.4, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_st_9', label: 'مهاجم الخصم', jerseyNumber: 9, team: 'away', role: 'ST', startX: 1.2, startZ: -8.2, startHeadingDeg: 180 }),
  ];

  const beats: SceneGraphBeat[] = [
    {
      id: 'b1_mistake',
      order: 1,
      startSec: 0.0,
      endSec: 6.0,
      titleAr: 'الخطأ',
      titleEn: 'The Mistake',
      narrationAr:
        'التمريرة هي... هي سبب نص الأهداف اللي بتدخل عليكم بالسباعي! المدافع بيمرّر للعمق والمحور ظهره للملعب، الخصم قفل عليه ومرتدة مباشرة على مرماك.',
      narrationEn:
        'This single pass causes half the goals conceded in 7v7! The defender plays straight into the pivot back-to-goal, trapped right away.',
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
      titleAr: 'تجميد',
      titleEn: 'Freeze',
      narrationAr:
        'وقّف ثانية... الغلط مو من اللي مرّر وبس. شوف الأجنحة؟ واقفين بعيد ومختفين ورا الخصم، والعمق مخنوق.',
      narrationEn:
        'Freeze for a second... it is not only the passer. Look at the wide outlets hidden behind defenders while the center is suffocated.',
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
      titleAr: 'إعادة',
      titleEn: 'Rewind',
      narrationAr: 'نرجع ثلاث ثواني... ونصلّح التمركز بحركة وحدة بس.',
      narrationEn: 'Rewind three seconds... and fix the shape with one smart movement.',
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
      titleAr: 'الحل والهدف',
      titleEn: 'Solution & Goal',
      narrationAr:
        'الجناح بيفتح على الخط وبيسحب الخصم معه... العمق فِضي لحاله، وتمريرة وحدة كسرت الفريق كامل! والنتيجة؟ انفراد صريح... وهدف من ثلاث لمسات. هلق بصراحة: بهاللقطة الغلط الأكبر على المدافع اللي مرّر... ولا على المحور اللي ما هرب؟',
      narrationEn:
        'The winger stretches wide, dragging the marker out... the center opens completely, one pass breaks the press, and a clean goal follows! Whose fault is it more: the defender or the pivot?',
      captionAr: 'افتح العرض ✅',
      captionEn: 'Stretch Wide ✅',
      explanationAr: '',
      explanationEn: '',
      tone: 'emerald',
    },
  ];

  const actions: SceneGraphActionNode[] = [
    // Beat 1: Rushed central pass into pressing trap
    act('e1_b1_cb', 'b1_mistake', 0.2, { actorId: 'home_cb_4', type: 'move', targetX: 1.6, targetZ: -11.4, pace: 'walk' }),
    act('e1_b1_lb', 'b1_mistake', 0.25, { actorId: 'home_lb_3', type: 'move', targetX: -9.4, targetZ: -11.8, pace: 'walk' }),
    act('e1_b1_rb', 'b1_mistake', 0.25, { actorId: 'home_rb_2', type: 'move', targetX: 9.6, targetZ: -9.5, pace: 'jog' }),
    act('e1_b1_rw', 'b1_mistake', 0.25, { actorId: 'home_rw_11', type: 'move', targetX: 9.4, targetZ: 4.5, pace: 'jog' }),
    act('e1_b1_st', 'b1_mistake', 0.35, { actorId: 'home_st_9', type: 'move', targetX: -1.8, targetZ: 11.4, pace: 'walk' }),
    act('e1_b1_ast', 'b1_mistake', 0.3, { actorId: 'away_st_9', type: 'move', targetX: 1.2, targetZ: -7.8, pace: 'jockey', facingDeg: 170 }),
    act('e1_b1_acm', 'b1_mistake', 0.4, { actorId: 'away_cm_8', type: 'move', targetX: 2.2, targetZ: -1.8, pace: 'jog', facingDeg: 185 }),
    act('e1_b1_pass', 'b1_mistake', 1.55, { actorId: 'home_cb_4', type: 'pass', targetActorId: 'home_cdm_6', passLoftType: 'ground-medium' }),
    act('e1_b1_press1', 'b1_mistake', 2.35, { actorId: 'away_st_9', type: 'press', targetX: 0.7, targetZ: -6.7, pace: 'jog', facingDeg: 180 }),
    act('e1_b1_press2', 'b1_mistake', 2.45, { actorId: 'away_cm_8', type: 'press', targetX: 1.4, targetZ: -3.5, pace: 'jog', facingDeg: 195 }),
    act('e1_b1_shield', 'b1_mistake', 3.4, { actorId: 'home_cdm_6', type: 'shield', targetX: 0.5, targetZ: -5.2, dribbleStyle: 'shield-carry' }),

    // Beat 2: Freeze frame (6.0–10.5s)
    act('e1_b2_f1', 'b2_freeze', 6.0, { actorId: 'home_cb_4', type: 'hold_face', facingDeg: -8 }),
    act('e1_b2_f2', 'b2_freeze', 6.0, { actorId: 'home_lb_3', type: 'hold_face', facingDeg: 28 }),
    act('e1_b2_f3', 'b2_freeze', 6.0, { actorId: 'home_rb_2', type: 'hold_face', facingDeg: -28 }),
    act('e1_b2_f4', 'b2_freeze', 6.0, { actorId: 'home_cdm_6', type: 'hold_face', facingDeg: 180 }),
    act('e1_b2_f5', 'b2_freeze', 6.0, { actorId: 'home_rw_11', type: 'hold_face', facingDeg: -140 }),
    act('e1_b2_f6', 'b2_freeze', 6.0, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 175 }),
    act('e1_b2_f7', 'b2_freeze', 6.0, { actorId: 'away_st_9', type: 'hold_face', facingDeg: 185 }),
    act('e1_b2_f8', 'b2_freeze', 6.0, { actorId: 'away_cm_8', type: 'hold_face', facingDeg: 190 }),

    // Beat 3: Rewind & compact fix (10.5–14.0s)
    act('e1_b3_lb', 'b3_reset', 10.55, { actorId: 'home_lb_3', type: 'move', targetX: -4.8, targetZ: -12.4, pace: 'sprint', facingDeg: 24 }),
    act('e1_b3_cb', 'b3_reset', 10.55, { actorId: 'home_cb_4', type: 'move', targetX: 3.4, targetZ: -12.6, pace: 'jog', facingDeg: -18 }),
    act('e1_b3_rb', 'b3_reset', 10.6, { actorId: 'home_rb_2', type: 'move', targetX: 9.2, targetZ: -5.2, pace: 'sprint', facingDeg: -26 }),
    act('e1_b3_rw', 'b3_reset', 10.6, { actorId: 'home_rw_11', type: 'move', targetX: 10.2, targetZ: 0.4, pace: 'sprint', facingDeg: -30 }),
    act('e1_b3_st', 'b3_reset', 10.6, { actorId: 'home_st_9', type: 'move', targetX: 0.0, targetZ: 8.8, pace: 'walk', facingDeg: 180 }),
    act('e1_b3_ast', 'b3_reset', 10.65, { actorId: 'away_st_9', type: 'move', targetX: -1.4, targetZ: -4.2, pace: 'jog', facingDeg: 180 }),
    act('e1_b3_acm', 'b3_reset', 10.65, { actorId: 'away_cm_8', type: 'move', targetX: 4.8, targetZ: 1.6, pace: 'jog', facingDeg: 180 }),
    act('e1_b3_back', 'b3_reset', 11.85, { actorId: 'home_cdm_6', type: 'pass', targetActorId: 'home_lb_3', passLoftType: 'ground-short' }),
    act('e1_b3_drop', 'b3_reset', 12.5, { actorId: 'home_cdm_6', type: 'move', targetX: -0.6, targetZ: -7.2, pace: 'jog', facingDeg: 0 }),

    // Beat 4: Wide escape drags defender, opens central seam, 3-touch goal!
    act('e1_b4_p1', 'b4_solution', 14.25, { actorId: 'home_lb_3', type: 'pass', targetActorId: 'home_cb_4', passLoftType: 'ground-medium' }),
    act('e1_b4_ast', 'b4_solution', 14.55, { actorId: 'away_st_9', type: 'move', targetX: 2.6, targetZ: -6.2, pace: 'jog', facingDeg: 170 }),
    act('e1_b4_arw', 'b4_solution', 14.7, { actorId: 'away_rw_11', type: 'move', targetX: 10.0, targetZ: 2.8, pace: 'jog', facingDeg: 180 }),
    act('e1_b4_rw', 'b4_solution', 14.6, { actorId: 'home_rw_11', type: 'move', targetX: 9.8, targetZ: 4.6, pace: 'sprint' }),
    act('e1_b4_p2', 'b4_solution', 16.05, { actorId: 'home_cb_4', type: 'pass', targetActorId: 'home_cdm_6', passLoftType: 'ground-medium' }),
    act('e1_b4_st_run', 'b4_solution', 16.6, { actorId: 'home_st_9', type: 'move', targetX: 0.8, targetZ: 12.6, pace: 'sprint' }),
    act('e1_b4_acb5', 'b4_solution', 16.9, { actorId: 'away_cb_5', type: 'move', targetX: -5.4, targetZ: 12.4, pace: 'jog' }),
    act('e1_b4_acb4', 'b4_solution', 16.9, { actorId: 'away_cb_4', type: 'move', targetX: 4.4, targetZ: 12.8, pace: 'jog' }),
    act('e1_b4_p3', 'b4_solution', 17.85, {
      actorId: 'home_cdm_6',
      type: 'pass',
      targetActorId: 'home_rw_11',
      targetX: 9.8,
      targetZ: 4.6,
      powerMps: 16.5,
      loftMps: 1.45,
      passLoftType: 'ground-long',
    }),
    act('e1_b4_rw_cut', 'b4_solution', 19.45, { actorId: 'home_rw_11', type: 'move', targetX: 6.4, targetZ: 9.6, pace: 'jog', dribbleStyle: 'close-control' }),
    act('e1_b4_p4', 'b4_solution', 20.15, {
      actorId: 'home_rw_11',
      type: 'pass',
      targetActorId: 'home_st_9',
      targetX: 0.8,
      targetZ: 12.6,
      powerMps: 14.5,
      loftMps: 1.15,
      passLoftType: 'ground-medium',
    }),
    act('e1_b4_gk_set', 'b4_solution', 20.2, { actorId: 'away_gk_1', type: 'goalkeeper_set', ready: true, targetX: 0.3, targetZ: 19.6, facingDeg: 180 }),
    act('e1_b4_st_step', 'b4_solution', 21.15, { actorId: 'home_st_9', type: 'move', targetX: 0.6, targetZ: 14.2, pace: 'walk', facingDeg: -8 }),
    act('e1_b4_shot', 'b4_solution', 21.85, {
      actorId: 'home_st_9',
      type: 'shoot',
      targetX: -1.1,
      targetZ: preset.playableBounds.halfLengthM + 0.2,
      powerMps: 21.5,
      loftMps: 1.75,
    }),
    act('e1_b4_gk_dive', 'b4_solution', 22.05, { actorId: 'away_gk_1', type: 'goalkeeper_save', direction: 'right' }),
    act('e1_b4_hold', 'b4_solution', 23.4, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 0 }),
  ];
  appendFullTeamFreezeHolds('e1_b2', 6.0, players, actions);

  const cameras: SceneGraphCameraShot[] = [
    { id: 'cam_b1', timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'home_cdm_6', durationSec: 6.0, transition: 'cut', labelAr: 'الخطأ', labelEn: 'Mistake' },
    { id: 'cam_b2', timeSec: 6.0, preset: 'topdown', focusActorId: 'home_cdm_6', durationSec: 4.5, transition: 'smooth', labelAr: 'تجميد', labelEn: 'Freeze' },
    { id: 'cam_b3', timeSec: 10.5, preset: 'tactical_overview', focusActorId: 'home_cdm_6', durationSec: 5.5, transition: 'smooth', labelAr: 'إعادة', labelEn: 'Rewind' },
    { id: 'cam_b4', timeSec: 16.0, preset: 'tactical_overview', focusActorId: 'centroid', durationSec: 4.2, transition: 'smooth', labelAr: 'فتح العرض', labelEn: 'Wide Escape' },
    { id: 'cam_b5', timeSec: 20.2, preset: 'follow', focusActorId: 'home_st_9', durationSec: 1.5, transition: 'smooth', labelAr: 'الاختراق', labelEn: 'Approach' },
    { id: 'cam_b6', timeSec: 21.65, preset: 'low_action', focusActorId: 'home_st_9', durationSec: 4.35, transition: 'cut', labelAr: 'الهدف', labelEn: 'Goal' },
  ];

  const overlays: SceneGraphOverlayCue[] = [
    { id: 'o1t', beatId: 'b1_mistake', startSec: 0.0, endSec: 5.95, kind: 'title', textAr: 'تحليل السباعي · 3-2-1', textEn: '7v7 · 3-2-1', position: 'top', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o1a', beatId: 'b1_mistake', startSec: 0.0, endSec: 3.0, kind: 'caption', textAr: 'أخطر غلطة بالسباعي ❌', textEn: 'Biggest 7v7 Mistake ❌', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o1b', beatId: 'b1_mistake', startSec: 3.0, endSec: 5.95, kind: 'caption', textAr: 'كمين ضغط 🪤', textEn: 'Pressing Trap 🪤', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o2t', beatId: 'b2_freeze', startSec: 6.0, endSec: 10.45, kind: 'title', textAr: 'وقّف ثانية', textEn: 'FREEZE', position: 'top', tone: 'gold', rtl: language === 'ar' },
    { id: 'o2b', beatId: 'b2_freeze', startSec: 6.0, endSec: 10.45, kind: 'caption', textAr: 'شوف الفجوة 👀', textEn: 'Spot the Gap 👀', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o3t', beatId: 'b3_reset', startSec: 10.5, endSec: 13.95, kind: 'title', textAr: 'إعادة التمركز', textEn: 'REWIND', position: 'top', tone: 'white', rtl: language === 'ar' },
    { id: 'o3b', beatId: 'b3_reset', startSec: 10.5, endSec: 13.95, kind: 'caption', textAr: 'نرجع ونصلّحها ⏪', textEn: 'Rewind & Fix It ⏪', position: 'bottom', tone: 'white', rtl: language === 'ar' },
    { id: 'o4t', beatId: 'b4_solution', startSec: 14.0, endSec: 25.95, kind: 'title', textAr: 'الحل والهدف ✅', textEn: 'THE FIX ✅', position: 'top', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o4a', beatId: 'b4_solution', startSec: 14.0, endSec: 18.5, kind: 'caption', textAr: 'افتح العرض ✅', textEn: 'Stretch Wide ✅', position: 'bottom', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o4b', beatId: 'b4_solution', startSec: 18.5, endSec: 22.5, kind: 'caption', textAr: 'كسر الضغط ⚽', textEn: 'Break the Press ⚽', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o4c', beatId: 'b4_solution', startSec: 22.5, endSec: 25.95, kind: 'summary', textAr: 'الغلط على مين؟ 👇', textEn: 'Whose Fault Is It? 👇', position: 'bottom', tone: 'white', rtl: language === 'ar' },
  ];

  const tacticalOverlays: SceneGraphTacticalOverlay[] = [
    { id: 't1_r', kind: 'ring', startSec: 2.5, endSec: 6.0, actorId: 'home_cdm_6', radiusM: 1.25, tone: 'crimson' },
    { id: 't2_z1', kind: 'zone', startSec: 6.0, endSec: 10.5, x: 0.9, z: -5.2, radiusXM: 3.0, radiusZM: 2.6, tone: 'crimson' },
    { id: 't2_l1', kind: 'line', startSec: 6.0, endSec: 10.5, fromActorId: 'home_cb_4', toActorId: 'home_cdm_6', tone: 'crimson', dashed: true },
    { id: 't2_l2', kind: 'line', startSec: 6.0, endSec: 10.5, fromActorId: 'home_cdm_6', toActorId: 'home_rw_11', tone: 'crimson', dashed: true },
    { id: 't2_r1', kind: 'ring', startSec: 6.0, endSec: 10.5, actorId: 'home_cdm_6', radiusM: 1.25, tone: 'gold' },
    { id: 't3_a1', kind: 'arrow', startSec: 10.5, endSec: 13.6, fromActorId: 'home_lb_3', toX: -4.8, toZ: -12.4, tone: 'emerald' },
    { id: 't3_a2', kind: 'arrow', startSec: 10.5, endSec: 13.6, fromActorId: 'home_rw_11', toX: 10.2, toZ: 0.4, tone: 'emerald' },
    { id: 't3_tri1', kind: 'line', startSec: 12.2, endSec: 14.0, fromActorId: 'home_lb_3', toActorId: 'home_cb_4', tone: 'gold' },
    { id: 't3_tri2', kind: 'line', startSec: 12.2, endSec: 14.0, fromActorId: 'home_lb_3', toActorId: 'home_cdm_6', tone: 'gold' },
    { id: 't4_z', kind: 'zone', startSec: 14.0, endSec: 18.8, x: -0.6, z: -7.2, radiusXM: 2.8, radiusZM: 2.4, tone: 'emerald' },
    { id: 't4_a', kind: 'arrow', startSec: 20.0, endSec: 24.0, fromActorId: 'home_st_9', toX: -1.1, toZ: 21.0, tone: 'gold' },
  ];

  return {
    id: 'ep-7v7-buildup-321',
    version: 1,
    createdAtIso: '2026-12-19T00:00:00.000Z',
    sourceScript: language === 'ar' ? beats.map((b) => b.narrationAr).join(' ') : beats.map((b) => b.narrationEn).join(' '),
    language,
    aspect,
    conceptId: 'viral-7v7-buildup-321',
    titleAr: 'أخطر غلطة بالسباعي ❌',
    titleEn: 'Biggest 7v7 Mistake ❌',
    teachingObjectiveAr: 'فتح العرض لسحب الخصم وكسر الضغط المركزي في 7v7.',
    teachingObjectiveEn: 'Stretch wide to drag markers and break central pressure in 7v7.',
    homeFormation: '3-2-1',
    awayFormation: '2-3-1',
    matchFormat: '7v7',
    pitchBounds: { ...preset.playableBounds },
    goalDimensions: { ...preset.goalDimensions },
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    durationSec,
    loop: true,
    ballStart: { x: 2.2, y: 0.115, z: -12.3, ownerActorId: 'home_cb_4' },
    players,
    beats,
    actions,
    cameras,
    overlays,
    tacticalOverlays,
    audioCues: makeAudioCues(beats, language, 6.0, [
      { id: 's1', timeSec: 2.15, kind: 'pass-kick', label: 'Trap pass' },
      { id: 's2', timeSec: 12.4, kind: 'pass-kick', label: 'Reset pass' },
      { id: 's3', timeSec: 14.8, kind: 'pass-kick', label: 'Switch' },
      { id: 's4', timeSec: 16.6, kind: 'pass-kick', label: 'Pocket pass' },
      { id: 's5', timeSec: 18.4, kind: 'pass-kick', label: 'Wide ball' },
      { id: 's6', timeSec: 20.6, kind: 'pass-kick', label: 'Through ball' },
      { id: 's7', timeSec: 22.4, kind: 'shot-strike', label: 'Goal shot' },
    ]),
  };
}

/**
 * Viral Episode 2: `ep-6v6-sideline-trap` (25s, 40m×24m pitch, Home 2-2-1 vs Away 2-1-2)
 * «فخ خط التماس بالسداسي 🪤»
 */
export function buildEpisode6v6SidelineTrap(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph {
  const language: DirectorLanguage = options?.language ?? 'ar';
  const aspect: ProductionViewportAspect = options?.aspect ?? '9:16';
  const preset = REELS_PITCH_PRESETS['6v6'];
  const durationSec = 25.0;

  const players = [
    // Home 2-2-1 attacking +Z (goal at z = +18.8m)
    createSceneGraphPlayer({ id: 'home_gk_1', label: 'الحارس', jerseyNumber: 1, team: 'home', role: 'GK', startX: 0.0, startZ: -16.6, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_lb_3', label: 'المدافع الأيسر', jerseyNumber: 3, team: 'home', role: 'LB', startX: -4.2, startZ: -10.8, startHeadingDeg: 10 }),
    createSceneGraphPlayer({ id: 'home_rb_2', label: 'المدافع الأيمن', jerseyNumber: 2, team: 'home', role: 'RB', startX: 4.0, startZ: -10.8, startHeadingDeg: -10, startsWithBall: true }),
    createSceneGraphPlayer({ id: 'home_lw_7', label: 'الجناح الأيسر', jerseyNumber: 7, team: 'home', role: 'LW', startX: -5.4, startZ: -1.8, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_rw_11', label: 'الجناح الأيمن', jerseyNumber: 11, team: 'home', role: 'RW', startX: 8.6, startZ: -2.2, startHeadingDeg: 165 }),
    createSceneGraphPlayer({ id: 'home_st_9', label: 'المهاجم', jerseyNumber: 9, team: 'home', role: 'ST', startX: 0.8, startZ: 7.4, startHeadingDeg: 0 }),

    // Away 2-1-2 defending +Z goal
    createSceneGraphPlayer({ id: 'away_gk_1', label: 'حارس الخصم', jerseyNumber: 1, team: 'away', role: 'GK', startX: 0.0, startZ: 16.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_4', label: 'قلب الدفاع', jerseyNumber: 4, team: 'away', role: 'CB', startX: -3.2, startZ: 9.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_5', label: 'المدافع', jerseyNumber: 5, team: 'away', role: 'CB', startX: 3.4, startZ: 10.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cdm_6', label: 'الارتكاز', jerseyNumber: 6, team: 'away', role: 'CDM', startX: 5.4, startZ: 1.4, startHeadingDeg: 160 }),
    createSceneGraphPlayer({ id: 'away_st_9', label: 'مهاجم الخصم', jerseyNumber: 9, team: 'away', role: 'ST', startX: 5.6, startZ: -6.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_st_10', label: 'المهاجم الثاني', jerseyNumber: 10, team: 'away', role: 'ST', startX: -2.8, startZ: -5.2, startHeadingDeg: 180 }),
  ];

  const beats: SceneGraphBeat[] = [
    {
      id: 'b1_mistake',
      order: 1,
      startSec: 0.0,
      endSec: 5.6,
      titleAr: 'الخطأ',
      titleEn: 'The Trap',
      narrationAr:
        'أول ما تستلم هون على خط التماس... الخصم خلص عليك! الخط بيصير مدافع إضافي، ولاعبك انحبس بين خصمين وضاعت الكرة.',
      narrationEn:
        'The moment you receive pinned on the touchline, the press is complete! The sideline acts as an extra defender.',
      captionAr: 'فخ خط التماس 🪤',
      captionEn: 'Sideline Trap 🪤',
      explanationAr: '',
      explanationEn: '',
      tone: 'crimson',
    },
    {
      id: 'b2_freeze',
      order: 2,
      startSec: 5.6,
      endSec: 10.2,
      titleAr: 'تجميد',
      titleEn: 'Freeze',
      narrationAr:
        'وقّف ثانية... ليش ما لقى حل؟ لأن الكل واقف يتفرج وما في لاعب ثالث يكسر الزاوية.',
      narrationEn:
        'Freeze here... why is there no outlet? Everyone is watching and no third man breaks the angle.',
      captionAr: 'ما عنده مخرج 👀',
      captionEn: 'No Way Out 👀',
      explanationAr: '',
      explanationEn: '',
      tone: 'gold',
    },
    {
      id: 'b3_reset',
      order: 3,
      startSec: 10.2,
      endSec: 13.6,
      titleAr: 'إعادة',
      titleEn: 'Rewind',
      narrationAr: 'نرجع خطوتين... ونبني مثلث سريع.',
      narrationEn: 'Step back two moments... and build a fast passing triangle.',
      captionAr: 'الحل باللاعب الثالث ⏪',
      captionEn: 'Third-Man Solution ⏪',
      explanationAr: '',
      explanationEn: '',
      tone: 'white',
    },
    {
      id: 'b4_solution',
      order: 4,
      startSec: 13.6,
      endSec: 25.0,
      titleAr: 'الحل والهدف',
      titleEn: 'Triangle & Goal',
      narrationAr:
        'المهاجم بينزل خطوة يسحب المدافع، الجناح بيلعبها لمسة وحدة للعمق... وتمريرة الرجل الثالث بتحط زميلك وجهاً لوجه مع الحارس! هدف نظيف بأقل مجهود. برأيك: مين أهم بهالهجمة... اللي نزل يستلم ولا اللي اخترق؟',
      narrationEn:
        'The striker drops to drag the defender out, one-touch link inside, and the third-man pass puts the runner clean through on goal! Who mattered more: the dropper or the runner?',
      captionAr: 'مثلث سريع ✅',
      captionEn: 'Fast Triangle ✅',
      explanationAr: '',
      explanationEn: '',
      tone: 'emerald',
    },
  ];

  const actions: SceneGraphActionNode[] = [
    // Beat 1: Trapped on the right touchline
    act('e2_b1_rb', 'b1_mistake', 0.25, { actorId: 'home_rb_2', type: 'move', targetX: 4.8, targetZ: -9.6, pace: 'walk' }),
    act('e2_b1_lw', 'b1_mistake', 0.3, { actorId: 'home_lw_7', type: 'move', targetX: -6.2, targetZ: -1.4, pace: 'walk' }),
    act('e2_b1_st', 'b1_mistake', 0.35, { actorId: 'home_st_9', type: 'move', targetX: 0.2, targetZ: 8.2, pace: 'walk' }),
    act('e2_b1_pass', 'b1_mistake', 1.4, { actorId: 'home_rb_2', type: 'pass', targetActorId: 'home_rw_11', passLoftType: 'ground-medium' }),
    act('e2_b1_ast', 'b1_mistake', 2.0, { actorId: 'away_st_9', type: 'press', targetX: 7.4, targetZ: -3.6, pace: 'sprint' }),
    act('e2_b1_acdm', 'b1_mistake', 2.1, { actorId: 'away_cdm_6', type: 'press', targetX: 7.2, targetZ: -0.6, pace: 'jog' }),
    act('e2_b1_shield', 'b1_mistake', 3.1, { actorId: 'home_rw_11', type: 'shield', targetX: 8.6, targetZ: -2.2, dribbleStyle: 'shield-carry' }),

    // Beat 2: Freeze (5.6–10.2s)
    act('e2_b2_f1', 'b2_freeze', 5.6, { actorId: 'home_rw_11', type: 'hold_face', facingDeg: 180 }),
    act('e2_b2_f2', 'b2_freeze', 5.6, { actorId: 'home_rb_2', type: 'hold_face', facingDeg: 25 }),
    act('e2_b2_f3', 'b2_freeze', 5.6, { actorId: 'home_lw_7', type: 'hold_face', facingDeg: 70 }),
    act('e2_b2_f4', 'b2_freeze', 5.6, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 165 }),
    act('e2_b2_f5', 'b2_freeze', 5.6, { actorId: 'away_st_9', type: 'hold_face', facingDeg: 35 }),
    act('e2_b2_f6', 'b2_freeze', 5.6, { actorId: 'away_cdm_6', type: 'hold_face', facingDeg: 135 }),

    // Beat 3: Rewind & build triangle (10.2–13.6s)
    act('e2_b3_st_drop', 'b3_reset', 10.3, { actorId: 'home_st_9', type: 'move', targetX: 2.2, targetZ: 2.4, pace: 'sprint', facingDeg: 165 }),
    act('e2_b3_lw_in', 'b3_reset', 10.35, { actorId: 'home_lw_7', type: 'move', targetX: -2.4, targetZ: 4.2, pace: 'sprint', facingDeg: 15 }),
    act('e2_b3_rb_sup', 'b3_reset', 10.4, { actorId: 'home_rb_2', type: 'move', targetX: 4.4, targetZ: -7.8, pace: 'jog' }),
    act('e2_b3_acdm', 'b3_reset', 10.5, { actorId: 'away_cdm_6', type: 'move', targetX: 4.4, targetZ: 0.4, pace: 'jog' }),
    act('e2_b3_acb5', 'b3_reset', 10.6, { actorId: 'away_cb_5', type: 'move', targetX: 3.6, targetZ: 6.2, pace: 'jog' }),
    act('e2_b3_reset_pass', 'b3_reset', 11.4, { actorId: 'home_rw_11', type: 'pass', targetActorId: 'home_rb_2', passLoftType: 'ground-short' }),

    // Beat 4: Third-man triangle & clean finish
    act('e2_b4_p1', 'b4_solution', 13.75, { actorId: 'home_rb_2', type: 'pass', targetActorId: 'home_rw_11', passLoftType: 'ground-medium' }),
    act('e2_b4_lw_run', 'b4_solution', 14.3, { actorId: 'home_lw_7', type: 'move', targetX: -0.6, targetZ: 11.2, pace: 'sprint' }),
    act('e2_b4_acb4', 'b4_solution', 14.6, { actorId: 'away_cb_4', type: 'move', targetX: -4.2, targetZ: 11.4, pace: 'jog' }),
    act('e2_b4_p2', 'b4_solution', 15.65, {
      actorId: 'home_rw_11',
      type: 'pass',
      targetActorId: 'home_st_9',
      targetX: 2.2,
      targetZ: 2.4,
      powerMps: 15.5,
      loftMps: 0.9,
      passLoftType: 'ground-medium',
    }),
    act('e2_b4_p3', 'b4_solution', 17.55, {
      actorId: 'home_st_9',
      type: 'pass',
      targetActorId: 'home_lw_7',
      targetX: -0.6,
      targetZ: 11.2,
      powerMps: 16.0,
      loftMps: 1.1,
      passLoftType: 'through-ball',
    }),
    act('e2_b4_gk_set', 'b4_solution', 18.2, { actorId: 'away_gk_1', type: 'goalkeeper_set', ready: true, targetX: 0.2, targetZ: 16.8, facingDeg: 180 }),
    act('e2_b4_lw_drib', 'b4_solution', 19.25, { actorId: 'home_lw_7', type: 'move', targetX: 0.2, targetZ: 12.6, pace: 'walk', facingDeg: 4 }),
    act('e2_b4_shot', 'b4_solution', 19.95, {
      actorId: 'home_lw_7',
      type: 'shoot',
      targetX: 1.0,
      targetZ: preset.playableBounds.halfLengthM + 0.2,
      powerMps: 21.0,
      loftMps: 1.65,
    }),
    act('e2_b4_gk_dive', 'b4_solution', 20.15, { actorId: 'away_gk_1', type: 'goalkeeper_save', direction: 'left' }),
    act('e2_b4_hold', 'b4_solution', 21.6, { actorId: 'home_lw_7', type: 'hold_face', facingDeg: 0 }),
  ];
  appendFullTeamFreezeHolds('e2_b2', 5.6, players, actions);

  const cameras: SceneGraphCameraShot[] = [
    { id: 'c2_1', timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'home_rw_11', durationSec: 5.6, transition: 'cut', labelAr: 'الخطأ', labelEn: 'Trap' },
    { id: 'c2_2', timeSec: 5.6, preset: 'topdown', focusActorId: 'home_rw_11', durationSec: 4.6, transition: 'smooth', labelAr: 'تجميد', labelEn: 'Freeze' },
    { id: 'c2_3', timeSec: 10.2, preset: 'tactical_overview', focusActorId: 'centroid', durationSec: 7.4, transition: 'smooth', labelAr: 'مثلث اللاعب الثالث', labelEn: 'Triangle' },
    { id: 'c2_4', timeSec: 17.6, preset: 'follow', focusActorId: 'home_lw_7', durationSec: 2.15, transition: 'smooth', labelAr: 'الانفراد', labelEn: 'Approach' },
    { id: 'c2_5', timeSec: 19.75, preset: 'low_action', focusActorId: 'home_lw_7', durationSec: 5.25, transition: 'cut', labelAr: 'الهدف', labelEn: 'Goal' },
  ];

  const overlays: SceneGraphOverlayCue[] = [
    { id: 'o2_1t', beatId: 'b1_mistake', startSec: 0.0, endSec: 5.55, kind: 'title', textAr: 'السداسي · 2-2-1', textEn: '6v6 · 2-2-1', position: 'top', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o2_1a', beatId: 'b1_mistake', startSec: 0.0, endSec: 2.8, kind: 'caption', textAr: 'فخ خط التماس 🪤', textEn: 'Sideline Trap 🪤', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o2_1b', beatId: 'b1_mistake', startSec: 2.8, endSec: 5.55, kind: 'caption', textAr: 'انحبس على الخط ❌', textEn: 'Pinned on the Line ❌', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o2_2t', beatId: 'b2_freeze', startSec: 5.6, endSec: 10.15, kind: 'title', textAr: 'وقّف ثانية', textEn: 'FREEZE', position: 'top', tone: 'gold', rtl: language === 'ar' },
    { id: 'o2_2b', beatId: 'b2_freeze', startSec: 5.6, endSec: 10.15, kind: 'caption', textAr: 'ما عنده مخرج 👀', textEn: 'No Way Out 👀', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o2_3t', beatId: 'b3_reset', startSec: 10.2, endSec: 13.55, kind: 'title', textAr: 'نرجع خطوتين', textEn: 'REWIND', position: 'top', tone: 'white', rtl: language === 'ar' },
    { id: 'o2_3b', beatId: 'b3_reset', startSec: 10.2, endSec: 13.55, kind: 'caption', textAr: 'الحل باللاعب الثالث ⏪', textEn: 'Third-Man Solution ⏪', position: 'bottom', tone: 'white', rtl: language === 'ar' },
    { id: 'o2_4t', beatId: 'b4_solution', startSec: 13.6, endSec: 24.95, kind: 'title', textAr: 'مثلث سريع ✅', textEn: 'THE FIX ✅', position: 'top', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o2_4a', beatId: 'b4_solution', startSec: 13.6, endSec: 17.5, kind: 'caption', textAr: 'مثلث سريع ✅', textEn: 'Fast Triangle ✅', position: 'bottom', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o2_4b', beatId: 'b4_solution', startSec: 17.5, endSec: 21.2, kind: 'caption', textAr: 'كسر المصيدة ⚽', textEn: 'Trap Broken ⚽', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o2_4c', beatId: 'b4_solution', startSec: 21.2, endSec: 24.95, kind: 'summary', textAr: 'بتلعبها لمسة وحدة؟ 👇', textEn: 'One-Touch Play? 👇', position: 'bottom', tone: 'white', rtl: language === 'ar' },
  ];

  const tacticalOverlays: SceneGraphTacticalOverlay[] = [
    { id: 't2_trap', kind: 'zone', startSec: 5.6, endSec: 10.2, x: 7.8, z: -2.0, radiusXM: 2.6, radiusZM: 2.8, tone: 'crimson' },
    { id: 't2_ring', kind: 'ring', startSec: 5.6, endSec: 10.2, actorId: 'home_rw_11', radiusM: 1.2, tone: 'gold' },
    { id: 't2_arr1', kind: 'arrow', startSec: 10.2, endSec: 13.4, fromActorId: 'home_st_9', toX: 2.2, toZ: 2.4, tone: 'emerald' },
    { id: 't2_arr2', kind: 'arrow', startSec: 10.2, endSec: 13.4, fromActorId: 'home_lw_7', toX: -2.4, toZ: 4.2, tone: 'emerald' },
    { id: 't2_tri1', kind: 'line', startSec: 13.6, endSec: 18.0, fromActorId: 'home_rw_11', toActorId: 'home_st_9', tone: 'emerald' },
    { id: 't2_tri2', kind: 'line', startSec: 13.6, endSec: 18.0, fromActorId: 'home_st_9', toActorId: 'home_lw_7', tone: 'gold' },
    { id: 't2_goal', kind: 'arrow', startSec: 18.5, endSec: 22.0, fromActorId: 'home_lw_7', toX: 1.0, toZ: 18.2, tone: 'gold' },
  ];

  return {
    id: 'ep-6v6-sideline-trap',
    version: 1,
    createdAtIso: '2026-12-19T00:00:00.000Z',
    sourceScript: language === 'ar' ? beats.map((b) => b.narrationAr).join(' ') : beats.map((b) => b.narrationEn).join(' '),
    language,
    aspect,
    conceptId: 'viral-6v6-sideline-trap',
    titleAr: 'فخ خط التماس بالسداسي 🪤',
    titleEn: '6v6 Sideline Trap 🪤',
    teachingObjectiveAr: 'كسر مصيدة خط التماس باستخدام المثلث وتمريرة الرجل الثالث.',
    teachingObjectiveEn: 'Escape sideline traps using a fast third-man triangle.',
    homeFormation: '2-2-1',
    awayFormation: '2-1-2',
    matchFormat: '6v6',
    pitchBounds: { ...preset.playableBounds },
    goalDimensions: { ...preset.goalDimensions },
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    durationSec,
    loop: true,
    ballStart: { x: 4.0, y: 0.115, z: -10.1, ownerActorId: 'home_rb_2' },
    players,
    beats,
    actions,
    cameras,
    overlays,
    tacticalOverlays,
    audioCues: makeAudioCues(beats, language, 5.6, [
      { id: 's2_1', timeSec: 1.9, kind: 'pass-kick', label: 'Trap feed' },
      { id: 's2_2', timeSec: 11.9, kind: 'pass-kick', label: 'Reset pass' },
      { id: 's2_3', timeSec: 14.3, kind: 'pass-kick', label: 'Return pass' },
      { id: 's2_4', timeSec: 16.2, kind: 'pass-kick', label: 'Drop link' },
      { id: 's2_5', timeSec: 18.1, kind: 'pass-kick', label: 'Third-man pass' },
      { id: 's2_6', timeSec: 20.5, kind: 'shot-strike', label: 'Finish' },
    ]),
  };
}

/**
 * Viral Episode 3: `ep-5v5-diamond-counter` (24.5s, 34m×20m pitch, Home 1-2-1 vs Away 2-2)
 * «ليش بتتلقوا مرتدات بالخماسي؟ 🛑»
 */
export function buildEpisode5v5DiamondCounter(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph {
  const language: DirectorLanguage = options?.language ?? 'ar';
  const aspect: ProductionViewportAspect = options?.aspect ?? '9:16';
  const preset = REELS_PITCH_PRESETS['5v5'];
  const durationSec = 24.5;

  const players = [
    // Home 1-2-1 Diamond attacking +Z (goal at z = +16.0m)
    createSceneGraphPlayer({ id: 'home_gk_1', label: 'الحارس', jerseyNumber: 1, team: 'home', role: 'GK', startX: 0.0, startZ: -13.8, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_cdm_6', label: 'المحور', jerseyNumber: 6, team: 'home', role: 'CDM', startX: 0.0, startZ: -7.8, startHeadingDeg: 0, startsWithBall: true }),
    createSceneGraphPlayer({ id: 'home_lw_7', label: 'الجناح الأيسر', jerseyNumber: 7, team: 'home', role: 'LW', startX: -5.4, startZ: -0.6, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_rw_11', label: 'الجناح الأيمن', jerseyNumber: 11, team: 'home', role: 'RW', startX: 5.4, startZ: -0.2, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_st_9', label: 'المهاجم', jerseyNumber: 9, team: 'home', role: 'ST', startX: 0.2, startZ: 6.8, startHeadingDeg: 0 }),

    // Away 2-2 defending +Z goal
    createSceneGraphPlayer({ id: 'away_gk_1', label: 'حارس الخصم', jerseyNumber: 1, team: 'away', role: 'GK', startX: 0.0, startZ: 14.0, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_4', label: 'المدافع الأيسر', jerseyNumber: 4, team: 'away', role: 'CB', startX: -3.2, startZ: 7.4, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_5', label: 'المدافع الأيمن', jerseyNumber: 5, team: 'away', role: 'CB', startX: 3.2, startZ: 7.4, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cm_8', label: 'وسط الخصم', jerseyNumber: 8, team: 'away', role: 'CM', startX: -2.8, startZ: -2.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_st_9', label: 'مهاجم الخصم', jerseyNumber: 9, team: 'away', role: 'ST', startX: 2.2, startZ: -2.6, startHeadingDeg: 180 }),
  ];

  const beats: SceneGraphBeat[] = [
    {
      id: 'b1_mistake',
      order: 1,
      startSec: 0.0,
      endSec: 5.5,
      titleAr: 'الخطأ',
      titleEn: 'Open Goal',
      narrationAr:
        'إذا كلكم ركضتوا لقدام بالخماسي... مرماكم فاضي قبل ما تلمس الكرة! هجمة وحدة بتنقطع، والخصم بيلاقي نص الملعب مفتوح على مصراعيه.',
      narrationEn:
        'When everyone sprints forward in 5v5, your goal is wide open before you even lose the ball!',
      captionAr: 'مرماك انكشف 🛑',
      captionEn: 'Goal Exposed 🛑',
      explanationAr: '',
      explanationEn: '',
      tone: 'crimson',
    },
    {
      id: 'b2_freeze',
      order: 2,
      startSec: 5.5,
      endSec: 9.8,
      titleAr: 'تجميد',
      titleEn: 'Freeze',
      narrationAr:
        'وقّف ثانية... وين لاعب الأمان؟ الكل هجم بنفس الخط وتركوا ظهرهم مكشوف.',
      narrationEn:
        'Freeze here... where is the balance anchor? Everyone pushed flat and left the back completely exposed.',
      captionAr: 'وين المحور؟ 👀',
      captionEn: 'Where Is the Anchor? 👀',
      explanationAr: '',
      explanationEn: '',
      tone: 'gold',
    },
    {
      id: 'b3_reset',
      order: 3,
      startSec: 9.8,
      endSec: 13.0,
      titleAr: 'إعادة',
      titleEn: 'Rewind',
      narrationAr: 'نرجع ونرتب شكل الماسة الصح.',
      narrationEn: 'Rewind and restore the true diamond balance.',
      captionAr: 'توازن الدايموند ⏪',
      captionEn: 'Diamond Balance ⏪',
      explanationAr: '',
      explanationEn: '',
      tone: 'white',
    },
    {
      id: 'b4_solution',
      order: 4,
      startSec: 13.0,
      endSec: 24.5,
      titleAr: 'الحل والهدف',
      titleEn: 'One-Two & Goal',
      narrationAr:
        'المحور بيمسك العمق، والجناح بيلعب معه تمريرة وخُذ وهات سريعة... الدفاع انضرب بلمستين، وتسديدة وحدة حسمت اللقطة! بالخماسي بصراحة: بتفضل تهاجم مع الكل... ولا تمسك التوازن؟',
      narrationEn:
        'The anchor holds the center, exchanges a lightning one-two with the winger, splits the block in two touches, and finishes! Attack with everyone or keep balance?',
      captionAr: 'ون-تو سريعة ✅',
      captionEn: 'Quick One-Two ✅',
      explanationAr: '',
      explanationEn: '',
      tone: 'emerald',
    },
  ];

  const actions: SceneGraphActionNode[] = [
    // Beat 1: Everyone rushes forward recklessly
    act('e3_b1_cdm', 'b1_mistake', 0.25, { actorId: 'home_cdm_6', type: 'move', targetX: 0.4, targetZ: 2.2, pace: 'sprint', dribbleStyle: 'close-control' }),
    act('e3_b1_lw', 'b1_mistake', 0.25, { actorId: 'home_lw_7', type: 'move', targetX: -5.8, targetZ: 5.8, pace: 'sprint' }),
    act('e3_b1_rw', 'b1_mistake', 0.25, { actorId: 'home_rw_11', type: 'move', targetX: 5.6, targetZ: 6.0, pace: 'sprint' }),
    act('e3_b1_st', 'b1_mistake', 0.3, { actorId: 'home_st_9', type: 'move', targetX: 0.0, targetZ: 9.2, pace: 'jog' }),
    act('e3_b1_ast', 'b1_mistake', 0.5, { actorId: 'away_st_9', type: 'move', targetX: 2.0, targetZ: -1.4, pace: 'jog' }),
    act('e3_b1_acm', 'b1_mistake', 0.6, { actorId: 'away_cm_8', type: 'move', targetX: -2.6, targetZ: -1.6, pace: 'jog' }),
    act('e3_b1_pass', 'b1_mistake', 2.2, { actorId: 'home_cdm_6', type: 'pass', targetActorId: 'home_rw_11', passLoftType: 'ground-short' }),
    act('e3_b1_press', 'b1_mistake', 2.7, { actorId: 'away_cb_5', type: 'press', targetX: 4.6, targetZ: 6.2, pace: 'sprint' }),

    // Beat 2: Freeze (5.5–9.8s)
    act('e3_b2_f1', 'b2_freeze', 5.5, { actorId: 'home_cdm_6', type: 'hold_face', facingDeg: 35 }),
    act('e3_b2_f2', 'b2_freeze', 5.5, { actorId: 'home_rw_11', type: 'hold_face', facingDeg: 180 }),
    act('e3_b2_f3', 'b2_freeze', 5.5, { actorId: 'home_lw_7', type: 'hold_face', facingDeg: 90 }),
    act('e3_b2_f4', 'b2_freeze', 5.5, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 180 }),

    // Beat 3: Rewind & anchor restores diamond balance
    act('e3_b3_cdm', 'b3_reset', 9.9, { actorId: 'home_cdm_6', type: 'move', targetX: 0.0, targetZ: -5.4, pace: 'sprint', facingDeg: 0 }),
    act('e3_b3_lw', 'b3_reset', 9.95, { actorId: 'home_lw_7', type: 'move', targetX: -4.8, targetZ: 0.6, pace: 'sprint', facingDeg: 25 }),
    act('e3_b3_rw', 'b3_reset', 9.95, { actorId: 'home_rw_11', type: 'move', targetX: 4.6, targetZ: 0.4, pace: 'sprint', facingDeg: -25 }),
    act('e3_b3_back', 'b3_reset', 10.65, { actorId: 'home_rw_11', type: 'pass', targetActorId: 'home_cdm_6', passLoftType: 'ground-medium' }),
    act('e3_b3_cb4', 'b3_reset', 10.5, { actorId: 'away_cb_4', type: 'move', targetX: -3.6, targetZ: 7.2, pace: 'jog' }),
    act('e3_b3_cb5', 'b3_reset', 10.5, { actorId: 'away_cb_5', type: 'move', targetX: 3.4, targetZ: 6.4, pace: 'jog' }),

    // Beat 4: Crisp diamond one-two & finish
    act('e3_b4_p1', 'b4_solution', 13.35, { actorId: 'home_cdm_6', type: 'pass', targetActorId: 'home_rw_11', passLoftType: 'ground-short' }),
    act('e3_b4_run', 'b4_solution', 13.9, { actorId: 'home_rw_11', type: 'move', targetX: 3.8, targetZ: 4.2, pace: 'sprint' }),
    act('e3_b4_st_cut', 'b4_solution', 14.3, { actorId: 'home_st_9', type: 'move', targetX: -0.6, targetZ: 9.8, pace: 'sprint' }),
    act('e3_b4_p2', 'b4_solution', 15.25, {
      actorId: 'home_rw_11',
      type: 'pass',
      targetActorId: 'home_cdm_6',
      targetX: 0.0,
      targetZ: -2.0,
      powerMps: 14.0,
      loftMps: 0.7,
      passLoftType: 'wall-pass',
    }),
    act('e3_b4_cdm_step', 'b4_solution', 13.7, { actorId: 'home_cdm_6', type: 'move', targetX: 0.0, targetZ: -2.0, pace: 'jog' }),
    act('e3_b4_p3', 'b4_solution', 17.05, {
      actorId: 'home_cdm_6',
      type: 'pass',
      targetActorId: 'home_st_9',
      targetX: -0.6,
      targetZ: 9.8,
      powerMps: 16.0,
      loftMps: 1.0,
      passLoftType: 'through-ball',
    }),
    act('e3_b4_gk_set', 'b4_solution', 17.6, { actorId: 'away_gk_1', type: 'goalkeeper_set', ready: true, targetX: -0.2, targetZ: 14.0, facingDeg: 180 }),
    act('e3_b4_st_set', 'b4_solution', 18.8, { actorId: 'home_st_9', type: 'move', targetX: -0.4, targetZ: 10.6, pace: 'walk', facingDeg: 4 }),
    act('e3_b4_shot', 'b4_solution', 19.55, {
      actorId: 'home_st_9',
      type: 'shoot',
      targetX: 0.8,
      targetZ: preset.playableBounds.halfLengthM + 0.2,
      powerMps: 20.5,
      loftMps: 1.55,
    }),
    act('e3_b4_gk_dive', 'b4_solution', 19.75, { actorId: 'away_gk_1', type: 'goalkeeper_save', direction: 'left' }),
    act('e3_b4_hold', 'b4_solution', 21.1, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 0 }),
  ];
  appendFullTeamFreezeHolds('e3_b2', 5.5, players, actions);

  const cameras: SceneGraphCameraShot[] = [
    { id: 'c3_1', timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid', durationSec: 5.5, transition: 'cut', labelAr: 'الخطأ', labelEn: 'Mistake' },
    { id: 'c3_2', timeSec: 5.5, preset: 'topdown', focusActorId: 'centroid', durationSec: 4.3, transition: 'smooth', labelAr: 'تجميد', labelEn: 'Freeze' },
    { id: 'c3_3', timeSec: 9.8, preset: 'tactical_overview', focusActorId: 'centroid', durationSec: 7.2, transition: 'smooth', labelAr: 'الماسة المتوازنة', labelEn: 'Diamond' },
    { id: 'c3_4', timeSec: 17.0, preset: 'follow', focusActorId: 'home_st_9', durationSec: 2.35, transition: 'smooth', labelAr: 'الانطلاق', labelEn: 'Approach' },
    { id: 'c3_5', timeSec: 19.35, preset: 'low_action', focusActorId: 'home_st_9', durationSec: 5.15, transition: 'cut', labelAr: 'الهدف', labelEn: 'Goal' },
  ];

  const overlays: SceneGraphOverlayCue[] = [
    { id: 'o3_1t', beatId: 'b1_mistake', startSec: 0.0, endSec: 5.45, kind: 'title', textAr: 'الخماسي · 1-2-1', textEn: '5v5 · 1-2-1', position: 'top', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o3_1a', beatId: 'b1_mistake', startSec: 0.0, endSec: 2.75, kind: 'caption', textAr: 'مرماك انكشف 🛑', textEn: 'Goal Exposed 🛑', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o3_1b', beatId: 'b1_mistake', startSec: 2.75, endSec: 5.45, kind: 'caption', textAr: 'الكل ركض لقدام ❌', textEn: 'All Rushed Forward ❌', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o3_2t', beatId: 'b2_freeze', startSec: 5.5, endSec: 9.75, kind: 'title', textAr: 'وقّف ثانية', textEn: 'FREEZE', position: 'top', tone: 'gold', rtl: language === 'ar' },
    { id: 'o3_2b', beatId: 'b2_freeze', startSec: 5.5, endSec: 9.75, kind: 'caption', textAr: 'وين المحور؟ 👀', textEn: 'Where Is the Anchor? 👀', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o3_3t', beatId: 'b3_reset', startSec: 9.8, endSec: 12.95, kind: 'title', textAr: 'رتّب الماسة', textEn: 'REWIND', position: 'top', tone: 'white', rtl: language === 'ar' },
    { id: 'o3_3b', beatId: 'b3_reset', startSec: 9.8, endSec: 12.95, kind: 'caption', textAr: 'توازن الدايموند ⏪', textEn: 'Diamond Balance ⏪', position: 'bottom', tone: 'white', rtl: language === 'ar' },
    { id: 'o3_4t', beatId: 'b4_solution', startSec: 13.0, endSec: 24.45, kind: 'title', textAr: 'الحل والهدف ✅', textEn: 'THE FIX ✅', position: 'top', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o3_4a', beatId: 'b4_solution', startSec: 13.0, endSec: 16.9, kind: 'caption', textAr: 'ون-تو سريعة ✅', textEn: 'Quick One-Two ✅', position: 'bottom', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o3_4b', beatId: 'b4_solution', startSec: 16.9, endSec: 20.6, kind: 'caption', textAr: 'إنهاء حاسم ⚽', textEn: 'Clinical Finish ⚽', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o3_4c', beatId: 'b4_solution', startSec: 20.6, endSec: 24.45, kind: 'summary', textAr: 'بتلتزم بمركزك؟ 👇', textEn: 'Hold Position? 👇', position: 'bottom', tone: 'white', rtl: language === 'ar' },
  ];

  const tacticalOverlays: SceneGraphTacticalOverlay[] = [
    { id: 't3_gap', kind: 'zone', startSec: 5.5, endSec: 9.8, x: 0.0, z: -6.8, radiusXM: 5.6, radiusZM: 4.2, tone: 'crimson' },
    { id: 't3_arr_cdm', kind: 'arrow', startSec: 9.8, endSec: 12.8, fromActorId: 'home_cdm_6', toX: 0.0, toZ: -5.4, tone: 'emerald' },
    { id: 't3_tri1', kind: 'line', startSec: 12.2, endSec: 16.6, fromActorId: 'home_cdm_6', toActorId: 'home_rw_11', tone: 'emerald' },
    { id: 't3_tri2', kind: 'line', startSec: 12.2, endSec: 16.6, fromActorId: 'home_cdm_6', toActorId: 'home_lw_7', tone: 'gold' },
    { id: 't3_goal', kind: 'arrow', startSec: 17.6, endSec: 21.2, fromActorId: 'home_st_9', toX: 0.8, toZ: 15.5, tone: 'gold' },
  ];

  return {
    id: 'ep-5v5-diamond-counter',
    version: 1,
    createdAtIso: '2026-12-19T00:00:00.000Z',
    sourceScript: language === 'ar' ? beats.map((b) => b.narrationAr).join(' ') : beats.map((b) => b.narrationEn).join(' '),
    language,
    aspect,
    conceptId: 'viral-5v5-diamond-counter',
    titleAr: 'ليش بتتلقوا مرتدات بالخماسي؟ 🛑',
    titleEn: '5v5 Diamond Counter Trap 🛑',
    teachingObjectiveAr: 'حفظ توازن الماسة 1-2-1 وعدم اندفاع الجميع بنفس الخط.',
    teachingObjectiveEn: 'Maintain 1-2-1 diamond balance so the anchor protects against counters.',
    homeFormation: '1-2-1',
    awayFormation: '2-2',
    matchFormat: '5v5',
    pitchBounds: { ...preset.playableBounds },
    goalDimensions: { ...preset.goalDimensions },
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    durationSec,
    loop: true,
    ballStart: { x: 0.0, y: 0.115, z: -7.1, ownerActorId: 'home_cdm_6' },
    players,
    beats,
    actions,
    cameras,
    overlays,
    tacticalOverlays,
    audioCues: makeAudioCues(beats, language, 5.5, [
      { id: 's3_1', timeSec: 2.75, kind: 'pass-kick', label: 'Wide pass' },
      { id: 's3_2', timeSec: 11.2, kind: 'pass-kick', label: 'Reset pass' },
      { id: 's3_3', timeSec: 13.9, kind: 'pass-kick', label: 'One-two feed' },
      { id: 's3_4', timeSec: 15.8, kind: 'pass-kick', label: 'Wall pass' },
      { id: 's3_5', timeSec: 17.6, kind: 'pass-kick', label: 'Through ball' },
      { id: 's3_6', timeSec: 20.1, kind: 'shot-strike', label: 'Finish' },
    ]),
  };
}

/**
 * Viral Episode 4: `ep-7v7-blindside-run` (25.5s, 46m×28m pitch, Home 3-2-1 vs Away 2-3-1)
 * «النقطة العمياء اللي بتقتل أي مدافع 👀»
 */
export function buildEpisode7v7BlindsideRun(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph {
  const language: DirectorLanguage = options?.language ?? 'ar';
  const aspect: ProductionViewportAspect = options?.aspect ?? '9:16';
  const preset = REELS_PITCH_PRESETS['7v7'];
  const durationSec = 25.5;

  const players = [
    // Home 3-2-1 attacking +Z (goal at z = +21.8m)
    createSceneGraphPlayer({ id: 'home_gk_1', label: 'الحارس', jerseyNumber: 1, team: 'home', role: 'GK', startX: 0.0, startZ: -19.2, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_lb_3', label: 'الظهير الأيسر', jerseyNumber: 3, team: 'home', role: 'LB', startX: -7.8, startZ: -10.8, startHeadingDeg: 18 }),
    createSceneGraphPlayer({ id: 'home_cb_4', label: 'المدافع', jerseyNumber: 4, team: 'home', role: 'CB', startX: 0.0, startZ: -11.4, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_rb_2', label: 'الظهير الأيمن', jerseyNumber: 2, team: 'home', role: 'RB', startX: 7.8, startZ: -10.8, startHeadingDeg: -18 }),
    createSceneGraphPlayer({ id: 'home_cm_8', label: 'صانع اللعب', jerseyNumber: 8, team: 'home', role: 'CM', startX: -1.6, startZ: -2.6, startHeadingDeg: 0, startsWithBall: true }),
    createSceneGraphPlayer({ id: 'home_rw_11', label: 'الجناح', jerseyNumber: 11, team: 'home', role: 'RW', startX: 8.6, startZ: 3.4, startHeadingDeg: -20 }),
    createSceneGraphPlayer({ id: 'home_st_9', label: 'المهاجم', jerseyNumber: 9, team: 'home', role: 'ST', startX: 0.2, startZ: 6.2, startHeadingDeg: 180 }),

    // Away 2-3-1 defending +Z goal
    createSceneGraphPlayer({ id: 'away_gk_1', label: 'حارس الخصم', jerseyNumber: 1, team: 'away', role: 'GK', startX: 0.0, startZ: 19.6, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_4', label: 'المدافع', jerseyNumber: 4, team: 'away', role: 'CB', startX: 0.4, startZ: 10.6, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_5', label: 'قلب الدفاع الثاني', jerseyNumber: 5, team: 'away', role: 'CB', startX: -5.6, startZ: 11.4, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_lw_7', label: 'ظهير الخصم', jerseyNumber: 7, team: 'away', role: 'LW', startX: 6.8, startZ: 4.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cm_6', label: 'وسط الخصم', jerseyNumber: 6, team: 'away', role: 'CM', startX: 1.8, startZ: 0.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_rw_11', label: 'جناح الخصم', jerseyNumber: 11, team: 'away', role: 'RW', startX: -6.4, startZ: 1.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_st_9', label: 'مهاجم الخصم', jerseyNumber: 9, team: 'away', role: 'ST', startX: 0.6, startZ: -6.8, startHeadingDeg: 180 }),
  ];

  const beats: SceneGraphBeat[] = [
    {
      id: 'b1_mistake',
      order: 1,
      startSec: 0.0,
      endSec: 5.8,
      titleAr: 'الخطأ',
      titleEn: 'In Plain Sight',
      narrationAr:
        'لا تطلب الكرة قدام عيون المدافع... لأنك عم تسهل عليه شغله! طول ما إنت قدامه، بيقرا التمريرة وبيقطعها قبل ما توصلك.',
      narrationEn:
        'Never ask for the ball directly in front of the defender! He can read both you and the ball effortlessly.',
      captionAr: 'حركة مكشوفة ❌',
      captionEn: 'Too Easy to Read ❌',
      explanationAr: '',
      explanationEn: '',
      tone: 'crimson',
    },
    {
      id: 'b2_freeze',
      order: 2,
      startSec: 5.8,
      endSec: 10.2,
      titleAr: 'تجميد',
      titleEn: 'Freeze',
      narrationAr:
        'وقّف ثانية... شوف المساحة اللي ورا كتفه؟ هي النقطة العمياء اللي ما بيقدر يراقبك فيها هو والكرة سوا.',
      narrationEn:
        'Freeze here... look at the space behind his shoulder. That is the blind side where he cannot track both you and the ball.',
      captionAr: 'اهرب ورا كتفه 👀',
      captionEn: 'Attack His Blind Side 👀',
      explanationAr: '',
      explanationEn: '',
      tone: 'gold',
    },
    {
      id: 'b3_reset',
      order: 3,
      startSec: 10.2,
      endSec: 13.8,
      titleAr: 'إعادة',
      titleEn: 'Rewind',
      narrationAr: 'نرجع ونغيّر التوقيت... خطوة وحدة ورا ظهره، وبمجرد ما يلتفت للكرة... انطلق بالعمق!',
      narrationEn: 'Rewind and time the run... peel behind his shoulder, then explode the instant he watches the ball!',
      captionAr: 'توقيت الانطلاقة ⏪',
      captionEn: 'Time the Run ⏪',
      explanationAr: '',
      explanationEn: '',
      tone: 'white',
    },
    {
      id: 'b4_solution',
      order: 4,
      startSec: 13.8,
      endSec: 25.5,
      titleAr: 'الحل والهدف',
      titleEn: 'Blindside Goal',
      narrationAr:
        'تمريرة بينية وحدة، استلام بالمساحة... والكرة بالشباك. سؤال للاعبين: هي أصعب على المدافع... ولا بتحتاج ذكاء أكبر من المهاجم؟',
      narrationEn:
        'One crisp through ball, calm touch into space, and into the net! Harder for the defender, or smarter from the striker?',
      captionAr: 'انطلاقة عمياء ✅',
      captionEn: 'Blindside Run ✅',
      explanationAr: '',
      explanationEn: '',
      tone: 'emerald',
    },
  ];

  const actions: SceneGraphActionNode[] = [
    // Beat 1: Striker shows straight in front of defender
    act('e4_b1_cm', 'b1_mistake', 0.25, { actorId: 'home_cm_8', type: 'move', targetX: -1.0, targetZ: -1.0, pace: 'walk', dribbleStyle: 'close-control' }),
    act('e4_b1_rw', 'b1_mistake', 0.3, { actorId: 'home_rw_11', type: 'move', targetX: 9.2, targetZ: 4.8, pace: 'jog' }),
    act('e4_b1_st', 'b1_mistake', 0.3, { actorId: 'home_st_9', type: 'move', targetX: 0.4, targetZ: 7.4, pace: 'jog', facingDeg: 180 }),
    act('e4_b1_acb', 'b1_mistake', 0.5, { actorId: 'away_cb_4', type: 'move', targetX: 0.4, targetZ: 9.2, pace: 'jockey', facingDeg: 180 }),
    act('e4_b1_pass', 'b1_mistake', 1.65, { actorId: 'home_cm_8', type: 'pass', targetActorId: 'home_st_9', passLoftType: 'ground-medium' }),
    act('e4_b1_shield', 'b1_mistake', 3.0, { actorId: 'home_st_9', type: 'shield', targetX: 0.4, targetZ: 7.4, dribbleStyle: 'shield-carry' }),

    // Beat 2: Freeze (5.8–10.2s)
    act('e4_b2_f1', 'b2_freeze', 5.8, { actorId: 'home_cm_8', type: 'hold_face', facingDeg: 10 }),
    act('e4_b2_f2', 'b2_freeze', 5.8, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 180 }),
    act('e4_b2_f3', 'b2_freeze', 5.8, { actorId: 'away_cb_4', type: 'hold_face', facingDeg: 180 }),
    act('e4_b2_f4', 'b2_freeze', 5.8, { actorId: 'home_rw_11', type: 'hold_face', facingDeg: -25 }),

    // Beat 3: Rewind & step behind defender's blind shoulder
    act('e4_b3_back', 'b3_reset', 10.65, { actorId: 'home_st_9', type: 'pass', targetActorId: 'home_cm_8', passLoftType: 'ground-short' }),
    act('e4_b3_st_peel', 'b3_reset', 11.45, { actorId: 'home_st_9', type: 'move', targetX: -3.2, targetZ: 10.6, pace: 'jog', facingDeg: 15 }),
    act('e4_b3_rw_wide', 'b3_reset', 10.4, { actorId: 'home_rw_11', type: 'move', targetX: 10.0, targetZ: 7.2, pace: 'jog' }),
    act('e4_b3_acb_watch', 'b3_reset', 11.0, { actorId: 'away_cb_4', type: 'move', targetX: 1.4, targetZ: 10.4, pace: 'walk', facingDeg: 170 }),

    // Beat 4: Timed blindside burst, through ball & goal
    act('e4_b4_cm_link', 'b4_solution', 14.0, { actorId: 'home_cm_8', type: 'pass', targetActorId: 'home_rw_11', passLoftType: 'ground-medium' }),
    act('e4_b4_alw', 'b4_solution', 14.4, { actorId: 'away_lw_7', type: 'move', targetX: 8.4, targetZ: 6.8, pace: 'jog' }),
    act('e4_b4_acb_turn', 'b4_solution', 14.8, { actorId: 'away_cb_4', type: 'move', targetX: 2.8, targetZ: 11.2, pace: 'walk', facingDeg: 120 }),
    act('e4_b4_st_burst', 'b4_solution', 15.2, { actorId: 'home_st_9', type: 'move', targetX: -1.4, targetZ: 14.6, pace: 'sprint' }),
    act('e4_b4_through', 'b4_solution', 16.05, {
      actorId: 'home_rw_11',
      type: 'pass',
      targetActorId: 'home_st_9',
      targetX: -1.4,
      targetZ: 14.6,
      powerMps: 17.5,
      loftMps: 1.35,
      passLoftType: 'through-ball',
    }),
    act('e4_b4_gk_set', 'b4_solution', 17.0, { actorId: 'away_gk_1', type: 'goalkeeper_set', ready: true, targetX: -0.2, targetZ: 19.6, facingDeg: 180 }),
    act('e4_b4_st_touch', 'b4_solution', 18.2, { actorId: 'home_st_9', type: 'move', targetX: -0.8, targetZ: 15.6, pace: 'walk', facingDeg: 6 }),
    act('e4_b4_shot', 'b4_solution', 19.1, {
      actorId: 'home_st_9',
      type: 'shoot',
      targetX: 1.1,
      targetZ: preset.playableBounds.halfLengthM + 0.2,
      powerMps: 21.5,
      loftMps: 1.7,
    }),
    act('e4_b4_gk_dive', 'b4_solution', 19.3, { actorId: 'away_gk_1', type: 'goalkeeper_save', direction: 'left' }),
    act('e4_b4_hold', 'b4_solution', 21.0, { actorId: 'home_st_9', type: 'hold_face', facingDeg: 0 }),
  ];
  appendFullTeamFreezeHolds('e4_b2', 5.8, players, actions);

  const cameras: SceneGraphCameraShot[] = [
    { id: 'c4_1', timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'home_st_9', durationSec: 5.8, transition: 'cut', labelAr: 'الخطأ', labelEn: 'Exposed' },
    { id: 'c4_2', timeSec: 5.8, preset: 'topdown', focusActorId: 'away_cb_4', durationSec: 4.4, transition: 'smooth', labelAr: 'النقطة العمياء', labelEn: 'Blind Side' },
    { id: 'c4_3', timeSec: 10.2, preset: 'tactical_overview', focusActorId: 'centroid', durationSec: 6.2, transition: 'smooth', labelAr: 'توقيت الانطلاقة', labelEn: 'Timing' },
    { id: 'c4_4', timeSec: 16.4, preset: 'follow', focusActorId: 'home_st_9', durationSec: 2.5, transition: 'smooth', labelAr: 'الاختراق', labelEn: 'Approach' },
    { id: 'c4_5', timeSec: 18.9, preset: 'low_action', focusActorId: 'home_st_9', durationSec: 6.6, transition: 'cut', labelAr: 'الهدف', labelEn: 'Goal' },
  ];

  const overlays: SceneGraphOverlayCue[] = [
    { id: 'o4_1t', beatId: 'b1_mistake', startSec: 0.0, endSec: 5.75, kind: 'title', textAr: 'السباعي · 3-2-1', textEn: '7v7 · 3-2-1', position: 'top', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o4_1a', beatId: 'b1_mistake', startSec: 0.0, endSec: 2.9, kind: 'caption', textAr: 'حركة مكشوفة ❌', textEn: 'Too Easy to Read ❌', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o4_1b', beatId: 'b1_mistake', startSec: 2.9, endSec: 5.75, kind: 'caption', textAr: 'المدافع شايفك 👁️', textEn: 'Defender Sees You 👁️', position: 'bottom', tone: 'crimson', rtl: language === 'ar' },
    { id: 'o4_2t', beatId: 'b2_freeze', startSec: 5.8, endSec: 10.15, kind: 'title', textAr: 'وقّف ثانية', textEn: 'FREEZE', position: 'top', tone: 'gold', rtl: language === 'ar' },
    { id: 'o4_2b', beatId: 'b2_freeze', startSec: 5.8, endSec: 10.15, kind: 'caption', textAr: 'اهرب ورا كتفه 👀', textEn: 'Attack His Blind Side 👀', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o4_3t', beatId: 'b3_reset', startSec: 10.2, endSec: 13.75, kind: 'title', textAr: 'غيّر التوقيت', textEn: 'TIMING', position: 'top', tone: 'white', rtl: language === 'ar' },
    { id: 'o4_3b', beatId: 'b3_reset', startSec: 10.2, endSec: 13.75, kind: 'caption', textAr: 'توقيت الانطلاقة ⏪', textEn: 'Time the Run ⏪', position: 'bottom', tone: 'white', rtl: language === 'ar' },
    { id: 'o4_4t', beatId: 'b4_solution', startSec: 13.8, endSec: 25.45, kind: 'title', textAr: 'النقطة العمياء ✅', textEn: 'BLIND SIDE ✅', position: 'top', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o4_4a', beatId: 'b4_solution', startSec: 13.8, endSec: 17.5, kind: 'caption', textAr: 'انطلاقة عمياء ✅', textEn: 'Blindside Run ✅', position: 'bottom', tone: 'emerald', rtl: language === 'ar' },
    { id: 'o4_4b', beatId: 'b4_solution', startSec: 17.5, endSec: 21.5, kind: 'caption', textAr: 'هدف قاتل ⚽', textEn: 'Killer Goal ⚽', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'o4_4c', beatId: 'b4_solution', startSec: 21.5, endSec: 25.45, kind: 'summary', textAr: 'بتطبقها بمباراتك؟ 👇', textEn: 'Use This in Games? 👇', position: 'bottom', tone: 'white', rtl: language === 'ar' },
  ];

  const tacticalOverlays: SceneGraphTacticalOverlay[] = [
    { id: 't4_blind', kind: 'zone', startSec: 5.8, endSec: 10.2, x: -2.2, z: 12.6, radiusXM: 2.8, radiusZM: 2.5, tone: 'gold' },
    { id: 't4_ring_cb', kind: 'ring', startSec: 5.8, endSec: 10.2, actorId: 'away_cb_4', radiusM: 1.2, tone: 'crimson' },
    { id: 't4_arr_peel', kind: 'arrow', startSec: 10.2, endSec: 15.0, fromActorId: 'home_st_9', toX: -3.2, toZ: 10.6, tone: 'emerald' },
    { id: 't4_arr_burst', kind: 'arrow', startSec: 15.0, endSec: 18.8, fromActorId: 'home_st_9', toX: -1.4, toZ: 14.6, tone: 'gold' },
    { id: 't4_arr_goal', kind: 'arrow', startSec: 18.2, endSec: 21.8, fromActorId: 'home_st_9', toX: 1.1, toZ: 21.2, tone: 'gold' },
  ];

  return {
    id: 'ep-7v7-blindside-run',
    version: 1,
    createdAtIso: '2026-12-19T00:00:00.000Z',
    sourceScript: language === 'ar' ? beats.map((b) => b.narrationAr).join(' ') : beats.map((b) => b.narrationEn).join(' '),
    language,
    aspect,
    conceptId: 'viral-7v7-blindside-run',
    titleAr: 'النقطة العمياء اللي بتقتل أي مدافع 👀',
    titleEn: 'The Blindside Run 👀',
    teachingObjectiveAr: 'الهروب خلف كتف المدافع واستغلال النقطة العمياء عند التفاته للكرة.',
    teachingObjectiveEn: 'Peel behind the defender shoulder and burst when he turns to watch the ball.',
    homeFormation: '3-2-1',
    awayFormation: '2-3-1',
    matchFormat: '7v7',
    pitchBounds: { ...preset.playableBounds },
    goalDimensions: { ...preset.goalDimensions },
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    durationSec,
    loop: true,
    ballStart: { x: -1.6, y: 0.115, z: -1.9, ownerActorId: 'home_cm_8' },
    players,
    beats,
    actions,
    cameras,
    overlays,
    tacticalOverlays,
    audioCues: makeAudioCues(beats, language, 5.8, [
      { id: 's4_1', timeSec: 2.2, kind: 'pass-kick', label: 'Exposed feed' },
      { id: 's4_2', timeSec: 11.2, kind: 'pass-kick', label: 'Reset pass' },
      { id: 's4_3', timeSec: 14.55, kind: 'pass-kick', label: 'Wide link' },
      { id: 's4_4', timeSec: 16.6, kind: 'pass-kick', label: 'Through ball' },
      { id: 's4_5', timeSec: 19.65, kind: 'shot-strike', label: 'Finish' },
    ]),
  };
}

export function buildViralReelEpisodeById(
  episodeId: ViralReelEpisodeId,
  options?: { language?: DirectorLanguage; aspect?: ProductionViewportAspect }
): TacticalSceneGraph {
  switch (episodeId) {
    case 'ep-7v7-buildup-321':
      return buildEpisode7v7BuildUp321(options);
    case 'ep-6v6-sideline-trap':
      return buildEpisode6v6SidelineTrap(options);
    case 'ep-5v5-diamond-counter':
      return buildEpisode5v5DiamondCounter(options);
    case 'ep-7v7-blindside-run':
      return buildEpisode7v7BlindsideRun(options);
  }
}

export function buildAllViralReelEpisodes(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph[] {
  return VIRAL_REEL_EPISODES.map((meta) => buildViralReelEpisodeById(meta.id, options));
}
