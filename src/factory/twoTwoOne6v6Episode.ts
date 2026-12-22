import type { ActorTrackSpec } from './types';
import type { ProVaultReelEntry, VaultSceneSpec } from './proVault30s';

type Point = { x: number; y: number };
type TrackChange = Partial<Omit<ActorTrackSpec, 'tokenId' | 'team' | 'label'>>;

const GOLD_ROSTER: Array<{ id: string; label: string; point: Point }> = [
  { id: 'GK', label: '1', point: { x: 0.50, y: 0.90 } },
  { id: 'LB', label: '2', point: { x: 0.37, y: 0.70 } },
  { id: 'RB', label: '3', point: { x: 0.63, y: 0.70 } },
  { id: 'LM', label: '6', point: { x: 0.37, y: 0.48 } },
  { id: 'RM', label: '8', point: { x: 0.63, y: 0.48 } },
  { id: 'ST', label: '9', point: { x: 0.50, y: 0.25 } },
];

const OPPONENT_ROSTER: Array<{ id: string; label: string; point: Point }> = [
  { id: 'O1', label: '1', point: { x: 0.50, y: 0.10 } },
  { id: 'O2', label: '2', point: { x: 0.34, y: 0.27 } },
  { id: 'O3', label: '3', point: { x: 0.66, y: 0.27 } },
  { id: 'O4', label: '6', point: { x: 0.35, y: 0.43 } },
  { id: 'O5', label: '8', point: { x: 0.65, y: 0.43 } },
  { id: 'O6', label: '9', point: { x: 0.50, y: 0.43 } },
];

function createTracks(changes: Record<string, TrackChange> = {}): ActorTrackSpec[] {
  const createTeamTracks = (
    roster: Array<{ id: string; label: string; point: Point }>,
    team: 'gold' | 'opponent'
  ): ActorTrackSpec[] =>
    roster.map((player) => {
      const change = changes[player.id] ?? {};
      const from = change.from ?? player.point;
      const to = change.to ?? from;
      return {
        tokenId: player.id,
        team,
        label: player.label,
        from,
        to,
        ...(change.control ? { control: change.control } : {}),
        ...(change.aboveLabel ? { aboveLabel: change.aboveLabel } : {}),
        ...(change.arrowColor ? { arrowColor: change.arrowColor } : {}),
        ...(change.dashed !== undefined ? { dashed: change.dashed } : {}),
        ...(change.spotlight !== undefined ? { spotlight: change.spotlight } : {}),
        ...(change.danger !== undefined ? { danger: change.danger } : {}),
      };
    });

  return [...createTeamTracks(GOLD_ROSTER, 'gold'), ...createTeamTracks(OPPONENT_ROSTER, 'opponent')];
}

function scene(
  spec: Omit<VaultSceneSpec, 'actorTracks'> & { changes?: Record<string, TrackChange> }
): VaultSceneSpec {
  const { changes, ...rest } = spec;
  return { ...rest, actorTracks: createTracks(changes) };
}

/**
 * MAYDAN 6v6 episode: 2-2-1 (goalkeeper + two defenders + two midfielders + one striker).
 * Every scene contains the complete six-v-six roster; the episode teaches rest-defence,
 * staggered midfield support, and the first reaction after losing possession.
 */
export const TWO_TWO_ONE_6V6_PRESET: ProVaultReelEntry = {
  id: 'maydan-221-6v6-episode',
  category: 'sunday_league',
  episodeNumber: 3,
  seriesTagAr: 'تكتيكات السداسي · الحلقة 03',
  seriesTagEn: '6V6 TACTICS · EPISODE 03',
  titleAr: 'خطة 2-2-1 | لا تطلع لاعبي الوسط سوا',
  titleEn: 'The 2-2-1: Never Send Both Midfielders at Once',
  pitchFormat: '6v6',
  pillar: 'formations',
  cognitiveFormat: 'صدمة خطأ وحل',
  goal: 'مشاركة',
  hookAr: 'إذا لاعبا الوسط طلعوا سوا… الخصم رح يلاقي هالممر فاضي!',
  hookEn: 'If both midfielders go forward together, the opponent gets this lane for free.',
  problemAr: 'في 2-2-1، تقدم لاعبي الوسط معاً يترك فراغاً أمام المدافعين، وأول تمريرة بعد فقدان الكرة قد تحوّل الهجمة لمرتدة.',
  problemEn: 'In a 2-2-1, sending both midfielders forward leaves the space in front of the defenders exposed. One pass after a turnover can start a counter.',
  solutionAr: 'خلّي لاعب وسط يدعم الهجمة، والثاني يبقى خلف الكرة كخيار تمرير وحماية. وعند فقدانها، الأقرب يضغط والثاني يغلق الممر، والمدافعان يضيقان المسافة.',
  solutionEn: 'Let one midfielder support the attack while the other stays behind the ball as a passing outlet and screen. On the turnover, the nearest player presses, the other blocks the lane, and the defenders narrow the space.',
  debateAr: 'وقت الهجمة، مين لازم يبقى خلف الكرة: لاعب الوسط الثاني أم أحد المدافعين؟ وليش؟',
  debateEn: 'During an attack, who should stay behind the ball: the second midfielder or one defender—and why?',
  rule1Ar: 'واحد من لاعبي الوسط يتقدم، والثاني يبقى خلف الكرة؛ لا تطلع الاثنين بنفس اللحظة.',
  rule2Ar: 'عند فقدان الكرة: الأقرب يضغط، والثاني يغلق الممر، والمدافعان يحميان العمق.',
  rule1En: 'One midfielder advances; the other stays behind the ball. Do not send both at once.',
  rule2En: 'On the turnover: nearest player presses, the other screens the lane, and the defenders protect the middle.',
  scenes: [
    scene({
      phaseLabelAr: 'الهوك · المرتدة تبدأ من هنا',
      phaseLabelEn: 'Hook · The Counter Starts Here',
      startSec: 0,
      endSec: 3,
      voiceAr: 'إذا لاعبا الوسط طلعوا سوا… الخصم رح يلاقي هالممر فاضي!',
      voiceEn: 'If both midfielders go forward together, the opponent gets this lane for free.',
      screenAr: 'طلعوا سوا؟ العمق انكشف!',
      screenEn: 'BOTH WENT? THE MIDDLE IS OPEN!',
      tone: 'red',
      sfxCue: 'impact',
      moveId: 'fast_vertical_counter_3v2',
      spotlightIds: ['LM', 'RM', 'O6'],
      changes: {
        LM: { from: { x: 0.37, y: 0.48 }, to: { x: 0.42, y: 0.34 }, arrowColor: 'gold', spotlight: true },
        RM: { from: { x: 0.63, y: 0.48 }, to: { x: 0.59, y: 0.33 }, arrowColor: 'gold', spotlight: true },
        O6: { from: { x: 0.50, y: 0.43 }, to: { x: 0.50, y: 0.65 }, control: { x: 0.50, y: 0.54 }, arrowColor: 'red', danger: true, spotlight: true },
      },
      ballTrajectory: { from: { x: 0.50, y: 0.43 }, to: { x: 0.50, y: 0.65 }, color: 'white', loftZ: 0.004 },
      zoneBoxes: [{ xMin: 0.40, xMax: 0.60, yMin: 0.48, yMax: 0.67, tone: 'red', labelAr: 'فراغ بالعمق', labelEn: 'OPEN CENTRAL LANE' }],
      cameraZoom: 1.16,
      cameraFocus: { x: 0.50, y: 0.53 },
      cameraFollowBall: true,
    }),
    scene({
      phaseLabelAr: 'كشف الخطأ · مين يحمي المساحة؟',
      phaseLabelEn: 'The Mistake · Who Protects the Space?',
      startSec: 3,
      endSec: 8,
      voiceAr: 'المشكلة مو بالخطة؛ المشكلة إنك تركت المساحة أمام المدافعين بلا لاعب يحميها.',
      voiceEn: 'The formation is not the problem. The problem is leaving the space in front of your defenders unprotected.',
      screenAr: 'المشكلة: لا يوجد لاعب خلف الكرة',
      screenEn: 'NO MIDFIELDER BEHIND THE BALL',
      tone: 'red',
      sfxCue: 'whistle',
      moveId: 'central_channel_lock',
      spotlightIds: ['LB', 'RB', 'LM', 'RM'],
      changes: {
        LM: { from: { x: 0.37, y: 0.48 }, to: { x: 0.42, y: 0.34 }, arrowColor: 'red', spotlight: true },
        RM: { from: { x: 0.63, y: 0.48 }, to: { x: 0.59, y: 0.33 }, arrowColor: 'red', spotlight: true },
        O6: { from: { x: 0.50, y: 0.43 }, to: { x: 0.50, y: 0.56 }, arrowColor: 'red', danger: true },
      },
      tacticalLines: [
        { from: { x: 0.37, y: 0.70 }, to: { x: 0.50, y: 0.70 }, color: 'white', dashed: true, width: 1.3 },
        { from: { x: 0.50, y: 0.70 }, to: { x: 0.63, y: 0.70 }, color: 'white', dashed: true, width: 1.3 },
      ],
      cameraZoom: 1.10,
      cameraFocus: { x: 0.50, y: 0.52 },
    }),
    scene({
      phaseLabelAr: 'الحل · وسط متدرّج',
      phaseLabelEn: 'The Fix · Stagger the Midfield',
      startSec: 8,
      endSec: 15,
      voiceAr: 'بالهجمة، واحد من الوسط يتقدم ليساند حامل الكرة، والثاني يبقى خلفها ليحمي العمق ويعطيك تمريرة آمنة.',
      voiceEn: 'In possession, one midfielder moves up to support the ball, while the other stays behind it to protect the middle and offer a safe pass.',
      screenAr: 'واحد يتقدم · واحد يوازن',
      screenEn: 'ONE GOES · ONE BALANCES',
      tone: 'gold',
      sfxCue: 'pass',
      moveId: 'double_pivot_screen',
      spotlightIds: ['LM', 'RM'],
      changes: {
        LM: { from: { x: 0.37, y: 0.48 }, to: { x: 0.42, y: 0.35 }, control: { x: 0.38, y: 0.41 }, arrowColor: 'gold', spotlight: true },
        RM: { from: { x: 0.63, y: 0.48 }, to: { x: 0.61, y: 0.57 }, control: { x: 0.66, y: 0.53 }, arrowColor: 'emerald', spotlight: true },
        ST: { from: { x: 0.50, y: 0.25 }, to: { x: 0.56, y: 0.18 }, arrowColor: 'gold' },
      },
      ballTrajectory: { from: { x: 0.31, y: 0.66 }, to: { x: 0.42, y: 0.35 }, control: { x: 0.36, y: 0.48 }, color: 'gold', loftZ: 0.01 },
      tacticalLines: [
        { from: { x: 0.42, y: 0.35 }, to: { x: 0.56, y: 0.18 }, color: 'gold', width: 2.0 },
        { from: { x: 0.61, y: 0.57 }, to: { x: 0.50, y: 0.70 }, color: 'emerald', dashed: true, width: 2.0 },
      ],
      cameraZoom: 1.12,
      cameraFocus: { x: 0.50, y: 0.43 },
      cameraFollowBall: true,
    }),
    scene({
      phaseLabelAr: 'التحول الدفاعي · ضغط وتغطية',
      phaseLabelEn: 'Defensive Transition · Press and Cover',
      startSec: 15,
      endSec: 23,
      voiceAr: 'ولما تخسر الكرة: الأقرب يضغط فوراً، والوسط الثاني يغلق التمريرة للعمق، والمدافعان يضيقان المسافة خلفهما.',
      voiceEn: 'When possession is lost: the nearest player presses immediately, the other midfielder blocks the central pass, and the defenders narrow behind them.',
      screenAr: 'الأقرب يضغط · الثاني يغلق',
      screenEn: 'NEAREST PRESSES · SECOND SCREENS',
      tone: 'emerald',
      sfxCue: 'whoosh',
      moveId: 'counter_press_5sec',
      spotlightIds: ['LM', 'RM', 'LB', 'RB', 'O6'],
      changes: {
        LM: { from: { x: 0.42, y: 0.35 }, to: { x: 0.48, y: 0.51 }, control: { x: 0.43, y: 0.44 }, arrowColor: 'gold', spotlight: true },
        RM: { from: { x: 0.61, y: 0.57 }, to: { x: 0.56, y: 0.60 }, arrowColor: 'emerald', spotlight: true },
        LB: { from: { x: 0.37, y: 0.70 }, to: { x: 0.43, y: 0.67 }, arrowColor: 'gold' },
        RB: { from: { x: 0.63, y: 0.70 }, to: { x: 0.58, y: 0.67 }, arrowColor: 'gold' },
        O6: { from: { x: 0.50, y: 0.43 }, to: { x: 0.50, y: 0.57 }, control: { x: 0.52, y: 0.50 }, arrowColor: 'red', danger: true, spotlight: true },
      },
      ballTrajectory: { from: { x: 0.50, y: 0.43 }, to: { x: 0.50, y: 0.57 }, color: 'white', loftZ: 0.003 },
      tacticalLines: [
        { from: { x: 0.48, y: 0.51 }, to: { x: 0.50, y: 0.57 }, color: 'gold', width: 2.4 },
        { from: { x: 0.56, y: 0.60 }, to: { x: 0.50, y: 0.67 }, color: 'emerald', dashed: true, width: 2.0 },
      ],
      cameraZoom: 1.14,
      cameraFocus: { x: 0.51, y: 0.56 },
      cameraFollowBall: true,
    }),
    scene({
      phaseLabelAr: 'الخلاصة · سؤال للنقاش',
      phaseLabelEn: 'Takeaway · Debate Prompt',
      startSec: 23,
      endSec: 30,
      voiceAr: 'احفظها: واحد يتقدم، واحد يوازن. برأيك مين لازم يبقى خلف الكرة وقت الهجمة: الوسط الثاني ولا أحد المدافعين؟',
      voiceEn: 'Remember: one advances, one balances. Who should stay behind the ball during an attack: the second midfielder or a defender?',
      screenAr: 'واحد يتقدم · واحد يوازن',
      screenEn: 'ONE GOES · ONE BALANCES',
      tone: 'gold',
      sfxCue: 'impact',
      moveId: 'mid_block_compact_shift',
      spotlightIds: ['LB', 'RB', 'LM', 'RM', 'ST'],
      changes: {
        LB: { to: { x: 0.42, y: 0.68 }, arrowColor: 'gold' },
        RB: { to: { x: 0.58, y: 0.68 }, arrowColor: 'gold' },
        LM: { to: { x: 0.43, y: 0.47 }, arrowColor: 'emerald' },
        RM: { to: { x: 0.57, y: 0.56 }, arrowColor: 'emerald' },
        ST: { to: { x: 0.52, y: 0.25 }, arrowColor: 'gold' },
      },
      tacticalLines: [
        { from: { x: 0.42, y: 0.68 }, to: { x: 0.58, y: 0.68 }, color: 'gold', width: 2.0 },
        { from: { x: 0.43, y: 0.47 }, to: { x: 0.57, y: 0.56 }, color: 'emerald', width: 2.0 },
      ],
      cameraZoom: 1.0,
      cameraFocus: { x: 0.50, y: 0.50 },
    }),
  ],
};
