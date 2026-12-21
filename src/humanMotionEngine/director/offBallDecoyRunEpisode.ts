import { REELS_PITCH_PRESETS } from '../matchFormats';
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

const EPISODE_ID = 'ep-7v7-off-ball-decoy-run';

function action(
  id: string,
  beatId: string,
  timeSec: number,
  cmd: Omit<SceneGraphActionNode, 'id' | 'beatId' | 'timeSec' | 'executionSource' | 'clipOrMethodLabel'>
): SceneGraphActionNode {
  const meta = inferActionExecutionMetadata(cmd);
  return { id, beatId, timeSec, ...cmd, ...meta };
}

/**
 * MAYDAN flagship 38s Reel: a decoy run drags a centre-back away, opening the
 * central channel for a second attacker. The decoy never receives the ball.
 */
export function buildOffBallDecoyRunEpisode(options?: {
  language?: DirectorLanguage;
  aspect?: ProductionViewportAspect;
}): TacticalSceneGraph {
  const language = options?.language ?? 'ar';
  const aspect = options?.aspect ?? '9:16';
  const pitch = REELS_PITCH_PRESETS['7v7'];
  const durationSec = 38;

  const players = [
    createSceneGraphPlayer({ id: 'home_gk_1', label: 'الحارس', jerseyNumber: 1, team: 'home', role: 'GK', startX: 0, startZ: -19.2, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_lb_3', label: 'الظهير الأيسر', jerseyNumber: 3, team: 'home', role: 'LB', startX: -8.2, startZ: -12.4, startHeadingDeg: 15 }),
    createSceneGraphPlayer({ id: 'home_cb_4', label: 'قلب الدفاع', jerseyNumber: 4, team: 'home', role: 'CB', startX: 0, startZ: -12.6, startHeadingDeg: 0 }),
    createSceneGraphPlayer({ id: 'home_rb_2', label: 'الظهير الأيمن', jerseyNumber: 2, team: 'home', role: 'RB', startX: 8.2, startZ: -12.4, startHeadingDeg: -15 }),
    createSceneGraphPlayer({ id: 'home_cm_8', label: 'صانع اللعب', jerseyNumber: 8, team: 'home', role: 'CM', startX: 0, startZ: -2.8, startHeadingDeg: 0, startsWithBall: true }),
    createSceneGraphPlayer({ id: 'home_rw_11', label: 'الجناح الأيمن', jerseyNumber: 11, team: 'home', role: 'RW', startX: 8.0, startZ: 4.0, startHeadingDeg: -20 }),
    createSceneGraphPlayer({ id: 'home_st_9', label: 'المهاجم الوهمي', jerseyNumber: 9, team: 'home', role: 'ST', startX: 0.0, startZ: 8.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_gk_1', label: 'حارس الخصم', jerseyNumber: 1, team: 'away', role: 'GK', startX: 0, startZ: 19.6, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_4', label: 'قلب الدفاع المتحرك', jerseyNumber: 4, team: 'away', role: 'CB', startX: -3.2, startZ: 12.0, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cb_5', label: 'قلب الدفاع المغطي', jerseyNumber: 5, team: 'away', role: 'CB', startX: 4.2, startZ: 12.8, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_lw_7', label: 'جناح الخصم', jerseyNumber: 7, team: 'away', role: 'LW', startX: -7.0, startZ: 3.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_cm_6', label: 'محور الخصم', jerseyNumber: 6, team: 'away', role: 'CM', startX: 0.0, startZ: 2.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_rw_11', label: 'جناح الخصم الأيمن', jerseyNumber: 11, team: 'away', role: 'RW', startX: 7.0, startZ: 3.2, startHeadingDeg: 180 }),
    createSceneGraphPlayer({ id: 'away_st_9', label: 'مهاجم الخصم', jerseyNumber: 9, team: 'away', role: 'ST', startX: 0.8, startZ: -8.0, startHeadingDeg: 180 }),
  ];

  const beats: SceneGraphBeat[] = [
    {
      id: 'b1_hook', order: 1, startSec: 0, endSec: 5.8,
      titleAr: 'أخطر لاعب لا يلمس الكرة', titleEn: 'The Player Who Never Touches the Ball',
      narrationAr: 'بتعرف مين أخطر لاعب بالهجمة؟ مو دائماً اللي معه الكرة... أحياناً هو اللاعب اللي ما لمسها أبداً!',
      narrationEn: 'Who is the most dangerous player in an attack? Not always the one on the ball. Sometimes it is the player who never touches it.',
      captionAr: 'أخطر لاعب... بلا كرة!', captionEn: 'The Most Dangerous Player Has No Ball',
      explanationAr: '', explanationEn: '', tone: 'gold',
    },
    {
      id: 'b2_decoy', order: 2, startSec: 5.8, endSec: 11.2,
      titleAr: 'راقب حركة المهاجم', titleEn: 'Watch the Decoy Run',
      narrationAr: 'شوف هالمشهد... المدافع مركز على حامل الكرة، والمهاجم عم يتحرك بعيد عنه.',
      narrationEn: 'Watch closely. The defender is focused on the ball carrier while the striker moves away from the ball.',
      captionAr: 'الحركة بدأت بدون كرة', captionEn: 'The Run Starts Without the Ball',
      explanationAr: '', explanationEn: '', tone: 'white',
    },
    {
      id: 'b3_freeze', order: 3, startSec: 11.2, endSec: 16.5,
      titleAr: 'كشف الخدعة', titleEn: 'Reveal the Displacement',
      narrationAr: 'بس هون السر! المهاجم مو عم يهرب من الرقابة... هو عم يسحب المدافع معه، ويفتح مساحة خلفه.',
      narrationEn: 'Here is the trick. The striker is not simply escaping his marker. He is dragging the defender away and opening space behind him.',
      captionAr: 'اسحب المدافع وافتح المساحة', captionEn: 'Drag the Marker. Open the Space.',
      explanationAr: '', explanationEn: '', tone: 'gold',
    },
    {
      id: 'b4_exploit', order: 4, startSec: 16.5, endSec: 25,
      titleAr: 'استغلال المساحة', titleEn: 'Exploit the Space',
      narrationAr: 'بمجرد ما يتحرك المدافع، بيفتح ممر التمرير... لاعب الوسط بيستغل المساحة، وبيوصل للمهاجم التاني.',
      narrationEn: 'As the defender moves, the passing lane opens. The midfielder sees it, and the second attacker attacks the space.',
      captionAr: 'الممر صار مفتوحاً', captionEn: 'The Passing Lane Is Open',
      explanationAr: '', explanationEn: '', tone: 'emerald',
    },
    {
      id: 'b5_finish', order: 5, startSec: 25, endSec: 32,
      titleAr: 'التمريرة والإنهاء', titleEn: 'Through Ball & Finish',
      narrationAr: 'تمريرة واحدة، دفاع كامل خارج اللعبة... والفرصة صارت شبه هدف.',
      narrationEn: 'One through ball takes the defensive line out of the play, and the chance becomes almost a goal.',
      captionAr: 'تمريرة واحدة كسرت الدفاع', captionEn: 'One Pass Breaks the Line',
      explanationAr: '', explanationEn: '', tone: 'gold',
    },
    {
      id: 'b6_cta', order: 6, startSec: 32, endSec: 38,
      titleAr: 'افهم اللعبة قبل ما تلعبها', titleEn: 'Understand the Game Before You Play',
      narrationAr: 'هاي هي كرة القدم الذكية... مو المهم وين بتستلم الكرة، المهم وين بتتحرك حتى تخلق المساحة. برأيك مين أخطر؟',
      narrationEn: 'That is intelligent football. It is not only where you receive the ball, but where you move to create space. Who is more dangerous?',
      captionAr: 'مين الأخطر: حامل الكرة أم صانع المساحة؟', captionEn: 'Who Is More Dangerous: The Ball Carrier or the Space Creator?',
      explanationAr: '', explanationEn: '', tone: 'white',
    },
  ];

  const actions: SceneGraphActionNode[] = [
    // The decoy moves first; his marker follows. He is deliberately never a pass target.
    action('decoy_start_run', 'b2_decoy', 6.0, { actorId: 'home_st_9', type: 'move', targetX: -6.0, targetZ: 12.2, pace: 'sprint', facingDeg: 18 }),
    action('marker_follows_decoy', 'b2_decoy', 7.15, { actorId: 'away_cb_4', type: 'move', targetX: -5.0, targetZ: 12.8, pace: 'jog', facingDeg: 10 }),
    action('carrier_scan', 'b2_decoy', 8.0, { actorId: 'home_cm_8', type: 'move', targetX: 0.2, targetZ: -1.0, pace: 'walk', facingDeg: 8 }),
    action('wide_runner_hold', 'b2_decoy', 8.2, { actorId: 'home_rw_11', type: 'move', targetX: 8.8, targetZ: 5.0, pace: 'jog', facingDeg: 0 }),

    // Freeze the complete 14-player scene to make the created central lane legible.
    ...players.map((p) => action(`freeze_${p.id}`, 'b3_freeze', 11.2, {
      actorId: p.id, type: 'hold_face', facingDeg: p.team === 'home' ? 0 : 180,
    })),

    // The second attacker attacks the space; the ball travels through the wide link.
    action('second_runner_burst', 'b4_exploit', 17.0, { actorId: 'home_rw_11', type: 'move', targetX: 1.0, targetZ: 16.0, pace: 'sprint', facingDeg: 8 }),
    action('midfielder_to_wide', 'b4_exploit', 17.65, { actorId: 'home_cm_8', type: 'pass', targetActorId: 'home_rw_11', passLoftType: 'ground-medium', powerMps: 14.5 }),
    action('cover_defender_reacts', 'b4_exploit', 18.1, { actorId: 'away_cb_5', type: 'move', targetX: 3.1, targetZ: 14.0, pace: 'jog', facingDeg: 150 }),
    action('wide_first_touch', 'b4_exploit', 19.25, { actorId: 'home_rw_11', type: 'receive', targetX: 6.4, targetZ: 7.1, facingDeg: 18 }),
    action('wide_through_ball', 'b5_finish', 22.1, {
      actorId: 'home_rw_11', type: 'pass', targetActorId: 'home_rw_11',
      targetX: 1.0, targetZ: 16.0, passLoftType: 'through-ball', powerMps: 17.8, loftMps: 1.25,
    }),
    action('runner_control', 'b5_finish', 24.0, { actorId: 'home_rw_11', type: 'receive', targetX: 1.0, targetZ: 16.0, facingDeg: 0 }),
    action('keeper_ready', 'b5_finish', 24.1, { actorId: 'away_gk_1', type: 'goalkeeper_set', ready: true, targetX: 0, targetZ: 19.6, facingDeg: 180 }),
    action('finish_shot', 'b5_finish', 26.0, { actorId: 'home_rw_11', type: 'shoot', targetX: 0.8, targetZ: pitch.playableBounds.halfLengthM + 0.2, powerMps: 21.0, loftMps: 1.5 }),
    action('finish_hold', 'b5_finish', 29.0, { actorId: 'home_rw_11', type: 'hold_face', facingDeg: 0 }),
  ];

  const cameras: SceneGraphCameraShot[] = [
    { id: 'decoy_cam_1', timeSec: 0, preset: 'low_action', focusActorId: 'home_cm_8', durationSec: 5.8, transition: 'cut', labelAr: 'الخطاف', labelEn: 'Hook' },
    { id: 'decoy_cam_2', timeSec: 5.8, preset: 'broadcast', focusActorId: 'home_st_9', durationSec: 5.4, transition: 'smooth', labelAr: 'حركة بدون كرة', labelEn: 'Off-Ball Run' },
    { id: 'decoy_cam_3', timeSec: 11.2, preset: 'topdown', focusActorId: 'away_cb_4', durationSec: 5.3, transition: 'smooth', labelAr: 'المساحة المفتوحة', labelEn: 'Opened Space' },
    { id: 'decoy_cam_4', timeSec: 16.5, preset: 'tactical_overview', focusActorId: 'centroid', durationSec: 5.6, transition: 'smooth', labelAr: 'استغلال المساحة', labelEn: 'Exploit' },
    { id: 'decoy_cam_5', timeSec: 22.1, preset: 'follow', focusActorId: 'home_rw_11', durationSec: 3.9, transition: 'smooth', labelAr: 'التمريرة البينية', labelEn: 'Through Ball' },
    { id: 'decoy_cam_6', timeSec: 26.0, preset: 'low_action', focusActorId: 'home_rw_11', durationSec: 6.0, transition: 'cut', labelAr: 'الإنهاء', labelEn: 'Finish' },
    { id: 'decoy_cam_7', timeSec: 32.0, preset: 'topdown', focusActorId: 'centroid', durationSec: 6.0, transition: 'smooth', labelAr: 'الخلاصة', labelEn: 'Takeaway' },
  ];

  const overlays: SceneGraphOverlayCue[] = [
    { id: 'decoy_title', beatId: 'b1_hook', startSec: 0, endSec: 5.8, kind: 'title', textAr: 'أخطر لاعب...', textEn: 'The Most Dangerous Player...', position: 'top', tone: 'gold', rtl: language === 'ar' },
    { id: 'decoy_hook', beatId: 'b1_hook', startSec: 0, endSec: 5.8, kind: 'caption', textAr: 'قد لا يلمس الكرة!', textEn: 'May Never Touch the Ball!', position: 'bottom', tone: 'white', rtl: language === 'ar' },
    { id: 'decoy_move', beatId: 'b2_decoy', startSec: 5.8, endSec: 11.2, kind: 'caption', textAr: 'راقب المهاجم بدون كرة', textEn: 'Watch the Off-Ball Runner', position: 'bottom', tone: 'white', rtl: language === 'ar' },
    { id: 'decoy_freeze', beatId: 'b3_freeze', startSec: 11.2, endSec: 16.5, kind: 'title', textAr: 'المدافع انسحب من مكانه', textEn: 'The Defender Has Been Pulled Away', position: 'top', tone: 'gold', rtl: language === 'ar' },
    { id: 'decoy_lane', beatId: 'b3_freeze', startSec: 11.2, endSec: 16.5, kind: 'caption', textAr: 'المساحة صارت مفتوحة', textEn: 'The Lane Is Open', position: 'bottom', tone: 'emerald', rtl: language === 'ar' },
    { id: 'decoy_exploit', beatId: 'b4_exploit', startSec: 16.5, endSec: 25, kind: 'caption', textAr: 'انطلق بالمساحة!', textEn: 'Attack the Space!', position: 'bottom', tone: 'emerald', rtl: language === 'ar' },
    { id: 'decoy_goal', beatId: 'b5_finish', startSec: 25, endSec: 32, kind: 'caption', textAr: 'تمريرة واحدة... وفرصة هدف', textEn: 'One Pass. A Goal Chance.', position: 'bottom', tone: 'gold', rtl: language === 'ar' },
    { id: 'decoy_cta', beatId: 'b6_cta', startSec: 32, endSec: 38, kind: 'summary', textAr: 'مين الأخطر؟ حامل الكرة أم صانع المساحة؟', textEn: 'Who Is More Dangerous?', position: 'bottom', tone: 'white', rtl: language === 'ar' },
  ];

  const tacticalOverlays: SceneGraphTacticalOverlay[] = [
    { id: 'decoy_runner_ring', kind: 'ring', startSec: 6, endSec: 11.2, actorId: 'home_st_9', radiusM: 1.15, tone: 'gold' },
    { id: 'decoy_marker_ring', kind: 'ring', startSec: 7.15, endSec: 11.2, actorId: 'away_cb_4', radiusM: 1.1, tone: 'crimson' },
    { id: 'decoy_open_zone', kind: 'zone', startSec: 11.2, endSec: 22.5, x: 0.8, z: 15.0, radiusXM: 3.1, radiusZM: 3.8, tone: 'emerald' },
    { id: 'decoy_pull_arrow', kind: 'arrow', startSec: 6, endSec: 11.2, fromActorId: 'home_st_9', toX: -6.0, toZ: 12.2, tone: 'gold' },
    { id: 'decoy_marker_arrow', kind: 'arrow', startSec: 7.15, endSec: 11.2, fromActorId: 'away_cb_4', toX: -5.0, toZ: 12.8, tone: 'crimson' },
    { id: 'decoy_run_arrow', kind: 'arrow', startSec: 16.5, endSec: 22.5, fromActorId: 'home_rw_11', toX: 1.0, toZ: 16.0, tone: 'emerald' },
    { id: 'decoy_pass_arrow', kind: 'arrow', startSec: 22.1, endSec: 25.5, fromActorId: 'home_rw_11', toX: 1.0, toZ: 16.0, tone: 'gold' },
  ];

  const audioCues: SceneGraphAudioCue[] = [
    ...beats.map((beat) => ({
      id: `decoy_narration_${beat.id}`,
      timeSec: beat.startSec,
      durationSec: Number((beat.endSec - beat.startSec).toFixed(2)),
      kind: 'narration-beat' as const,
      label: beat.titleEn,
      text: language === 'ar' ? beat.narrationAr : beat.narrationEn,
      gain: 1,
    })),
    { id: 'decoy_freeze_whistle', timeSec: 11.2, kind: 'whistle', label: 'Tactical freeze', gain: 0.3 },
    { id: 'decoy_pass_one', timeSec: 17.8, kind: 'pass-kick', label: 'Midfield link', gain: 0.42 },
    { id: 'decoy_pass_two', timeSec: 22.2, kind: 'pass-kick', label: 'Through ball', gain: 0.46 },
    { id: 'decoy_shot', timeSec: 26.1, kind: 'shot-strike', label: 'Finish', gain: 0.58 },
    { id: 'decoy_crowd', timeSec: 26.3, kind: 'crowd-swell', label: 'Goal atmosphere', gain: 0.32 },
  ];

  return {
    id: EPISODE_ID,
    version: 1,
    createdAtIso: '2026-12-21T00:00:00.000Z',
    sourceScript: beats.map((beat) => language === 'ar' ? beat.narrationAr : beat.narrationEn).join(' '),
    language,
    aspect,
    conceptId: 'viral-7v7-off-ball-decoy-run',
    titleAr: 'أخطر لاعب قد لا يلمس الكرة! ⚽',
    titleEn: 'The Most Dangerous Player May Never Touch the Ball',
    teachingObjectiveAr: 'شرح كيف تسحب الحركة الوهمية المدافع وتفتح ممراً هجومياً لزميل آخر دون أن يلمس صاحب الحركة الكرة.',
    teachingObjectiveEn: 'Show how a decoy run drags a defender away and opens a passing lane for a second attacker without the decoy touching the ball.',
    homeFormation: '3-2-1',
    awayFormation: '2-3-1',
    matchFormat: '7v7',
    pitchBounds: { ...pitch.playableBounds },
    goalDimensions: { ...pitch.goalDimensions },
    enableTeamCooperation: false,
    enableLeadTimeWindup: true,
    durationSec,
    loop: true,
    ballStart: { x: 0, y: 0.115, z: -2.8, ownerActorId: 'home_cm_8' },
    players,
    beats,
    actions,
    cameras,
    overlays,
    tacticalOverlays,
    audioCues,
  };
}
