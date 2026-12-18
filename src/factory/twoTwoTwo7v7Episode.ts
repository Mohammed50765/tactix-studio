import type { ActorTrackSpec } from './types';
import type { ProVaultReelEntry, VaultSceneSpec } from './proVault30s';

type Point = { x: number; y: number };
type TrackChange = Partial<Omit<ActorTrackSpec, 'tokenId' | 'team' | 'label'>>;

const GOLD_ROSTER: Array<{ id: string; label: string; point: Point }> = [
  { id: 'GK', label: '1', point: { x: 0.50, y: 0.88 } },
  { id: 'LB', label: '2', point: { x: 0.34, y: 0.70 } },
  { id: 'RB', label: '3', point: { x: 0.66, y: 0.70 } },
  { id: 'LM', label: '6', point: { x: 0.36, y: 0.48 } },
  { id: 'RM', label: '8', point: { x: 0.64, y: 0.48 } },
  { id: 'CB', label: '10', point: { x: 0.38, y: 0.26 } },
  { id: 'ST', label: '9', point: { x: 0.62, y: 0.26 } },
];

const OPPONENT_ROSTER: Array<{ id: string; label: string; point: Point }> = [
  { id: 'O1', label: '1', point: { x: 0.50, y: 0.12 } },
  { id: 'O2', label: '2', point: { x: 0.28, y: 0.25 } },
  { id: 'O3', label: '4', point: { x: 0.50, y: 0.23 } },
  { id: 'O4', label: '3', point: { x: 0.72, y: 0.25 } },
  { id: 'O5', label: '7', point: { x: 0.22, y: 0.43 } },
  { id: 'O6', label: '6', point: { x: 0.50, y: 0.43 } },
  { id: 'O7', label: '11', point: { x: 0.78, y: 0.43 } },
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
 * MAYDAN 7v7 episode: 2-2-2 (GK + 2 defenders + 2 midfielders + 2 forwards).
 * Every beat carries the complete 7-v-7 roster so the renderer never invents or drops players.
 */
export const TWO_TWO_TWO_7V7_PRESET: ProVaultReelEntry = {
  id: 'maydan-222-7v7-episode',
  category: 'sunday_league',
  episodeNumber: 2,
  seriesTagAr: 'تكتيكات السباعي · الحلقة 02',
  seriesTagEn: '7V7 TACTICS · EPISODE 02',
  titleAr: 'خطة 2-2-2 | التوازن الذي لا يكفي وحده',
  titleEn: 'The 2-2-2: Balance Is Not Enough',
  pitchFormat: '7v7',
  pillar: 'formations',
  cognitiveFormat: 'فخ تكتيكي',
  goal: 'حفظ',
  hookAr: '2-2-2 متوازنة على الورق… لكن طرف واحد ممكن يكشفها بالكامل!',
  hookEn: 'The 2-2-2 looks balanced… but one exposed flank can break it apart.',
  problemAr:
    'توزيع 2-2-2 يمنح الفريق لاعبين في كل خط، لكن الوقوف الثابت أو خروج المدافع بلا تغطية يفتح المساحة على الطرف.',
  problemEn:
    'The 2-2-2 gives the team two players in each outfield line, but static spacing or an uncovered defender stepping out exposes the flank.',
  solutionAr:
    'حافظ على تدرّج لاعبي الوسط، واجعل المهاجمين يتبادلان الاقتراب والانطلاق، وغطِّ المساحة فور خروج المدافع للطرف.',
  solutionEn:
    'Stagger the midfield pair, coordinate one forward checking short with the other running beyond, and cover the space whenever a defender steps out wide.',
  debateAr: 'هل تعتمد 2-2-2 في السباعي، أم تفضّل خطة أخرى؟',
  debateEn: 'Would you use 2-2-2 in 7-a-side, or choose another shape?',
  rule1Ar: 'الوسط متدرّج: لاعب يستلم خلف الكرة، والثاني يقدّم خياراً أمامياً.',
  rule2Ar: 'عند خروج المدافع للطرف، لاعب الوسط الأقرب يغطي المساحة فوراً.',
  rule1En: 'Stagger the midfield: one offers behind the ball, the other stays higher.',
  rule2En: 'When a defender steps wide, the nearest midfielder covers behind immediately.',
  scenes: [
    scene({
      phaseLabelAr: 'الهوك · شكل متوازن وثغرة محتملة',
      phaseLabelEn: 'Hook · Balanced Shape, Possible Weakness',
      startSec: 0,
      endSec: 5,
      voiceAr: 'تشكيلة 2-2-2 متوازنة على الورق… لكن طرف واحد ممكن يكشفها بالكامل!',
      voiceEn: 'The 2-2-2 looks balanced on paper… but one exposed flank can break it apart!',
      screenAr: '2-2-2: توازن أم ثغرة؟',
      screenEn: '2-2-2: BALANCE OR WEAKNESS?',
      tone: 'gold',
      sfxCue: 'whoosh',
      moveId: 'mid_block_compact_shift',
      spotlightIds: ['LB', 'RB', 'LM', 'RM', 'CB', 'ST'],
      cameraZoom: 0.98,
      cameraFocus: { x: 0.50, y: 0.52 },
      cameraPitchDeg: 62,
      tacticalLines: [
        { from: { x: 0.34, y: 0.70 }, to: { x: 0.66, y: 0.70 }, color: 'white', dashed: true, width: 1.2 },
        { from: { x: 0.36, y: 0.48 }, to: { x: 0.64, y: 0.48 }, color: 'gold', dashed: true, width: 1.6 },
        { from: { x: 0.38, y: 0.26 }, to: { x: 0.62, y: 0.26 }, color: 'emerald', dashed: true, width: 1.6 },
      ],
    }),
    scene({
      phaseLabelAr: 'سر الوسط · تدرّج لا اصطفاف',
      phaseLabelEn: 'Midfield Secret · Stagger, Do Not Line Up',
      startSec: 5,
      endSec: 13,
      voiceAr:
        'مدافعان، لاعبا وسط، ومهاجمان. السر أن لاعبي الوسط لا يقفان على خط واحد؛ واحد ينزل للاستلام والثاني يبقى أعلى.',
      voiceEn:
        'Two defenders, two midfielders, and two forwards. The midfield pair must not stand on one line: one drops to receive while the other stays higher.',
      screenAr: 'الوسط المتدرّج',
      screenEn: 'STAGGER THE MIDFIELD',
      tone: 'gold',
      sfxCue: 'pass',
      moveId: 'double_pivot_screen',
      spotlightIds: ['LM', 'RM'],
      changes: {
        LM: {
          from: { x: 0.36, y: 0.48 },
          to: { x: 0.42, y: 0.58 },
          control: { x: 0.37, y: 0.55 },
          arrowColor: 'gold',
          spotlight: true,
        },
        RM: {
          from: { x: 0.64, y: 0.48 },
          to: { x: 0.65, y: 0.37 },
          control: { x: 0.68, y: 0.43 },
          arrowColor: 'emerald',
          spotlight: true,
        },
      },
      ballTrajectory: {
        from: { x: 0.31, y: 0.66 },
        to: { x: 0.42, y: 0.58 },
        color: 'gold',
        loftZ: 0.008,
      },
      tacticalLines: [
        { from: { x: 0.42, y: 0.58 }, to: { x: 0.65, y: 0.37 }, color: 'emerald', width: 2.2 },
        { from: { x: 0.42, y: 0.58 }, to: { x: 0.38, y: 0.26 }, color: 'gold', dashed: true, width: 1.6 },
      ],
      cameraZoom: 1.06,
      cameraFocus: { x: 0.51, y: 0.49 },
    }),
    scene({
      phaseLabelAr: 'سر الهجوم · اقتراب وانطلاق',
      phaseLabelEn: 'Forward Pair · Check Short and Run Beyond',
      startSec: 13,
      endSec: 22,
      voiceAr:
        'أمامياً، لاعب يقترب من الكرة، والثاني ينطلق قطرياً خلف الدفاع. هيك بتفتح خيار تمرير قصير وخيار اختراق بنفس اللحظة.',
      voiceEn:
        'Up front, one forward checks toward the ball while the other runs diagonally behind the defense. That creates a short option and a run in behind at the same time.',
      screenAr: 'واحد يستلم… والثاني ينطلق',
      screenEn: 'ONE CHECKS. ONE RUNS BEYOND.',
      tone: 'emerald',
      sfxCue: 'whoosh',
      moveId: 'blind_side_ghost_run',
      spotlightIds: ['CB', 'ST'],
      changes: {
        LM: { from: { x: 0.36, y: 0.48 }, to: { x: 0.43, y: 0.47 }, arrowColor: 'gold' },
        RM: { from: { x: 0.64, y: 0.48 }, to: { x: 0.63, y: 0.43 }, arrowColor: 'gold' },
        CB: {
          from: { x: 0.38, y: 0.26 },
          to: { x: 0.40, y: 0.37 },
          control: { x: 0.38, y: 0.33 },
          arrowColor: 'gold',
          spotlight: true,
        },
        ST: {
          from: { x: 0.62, y: 0.26 },
          to: { x: 0.75, y: 0.16 },
          control: { x: 0.72, y: 0.22 },
          arrowColor: 'emerald',
          dashed: true,
          spotlight: true,
        },
      },
      ballTrajectory: {
        from: { x: 0.43, y: 0.47 },
        to: { x: 0.40, y: 0.37 },
        color: 'gold',
        loftZ: 0.006,
      },
      tacticalLines: [
        { from: { x: 0.40, y: 0.37 }, to: { x: 0.75, y: 0.16 }, color: 'emerald', dashed: true, width: 2.4 },
      ],
      cameraZoom: 1.09,
      cameraFocus: { x: 0.57, y: 0.37 },
      cameraFollowBall: true,
    }),
    scene({
      phaseLabelAr: 'نقطة الضعف · تغطية الطرف',
      phaseLabelEn: 'Weakness · Cover the Flank',
      startSec: 22,
      endSec: 34,
      voiceAr:
        'انتبه للطرف: إذا خرج المدافع لمواجهة حامل الكرة، لاعب الوسط الأقرب يرجع يغطي المساحة خلفه. من دون هالتغطية ينفتح الممر.',
      voiceEn:
        'Watch the flank: when the defender steps out to challenge the ball carrier, the nearest midfielder drops to cover behind him. Without that cover, the channel opens.',
      screenAr: 'من يغطي خلف المدافع؟',
      screenEn: 'WHO COVERS BEHIND THE DEFENDER?',
      tone: 'red',
      sfxCue: 'impact',
      moveId: 'flank_2v1_overload',
      spotlightIds: ['RB', 'RM', 'O7'],
      changes: {
        LB: { from: { x: 0.34, y: 0.70 }, to: { x: 0.39, y: 0.68 }, arrowColor: 'gold' },
        RB: {
          from: { x: 0.66, y: 0.70 },
          to: { x: 0.84, y: 0.61 },
          control: { x: 0.77, y: 0.66 },
          arrowColor: 'gold',
          spotlight: true,
        },
        LM: { from: { x: 0.36, y: 0.48 }, to: { x: 0.43, y: 0.53 }, arrowColor: 'gold' },
        RM: {
          from: { x: 0.64, y: 0.48 },
          to: { x: 0.74, y: 0.63 },
          control: { x: 0.72, y: 0.55 },
          arrowColor: 'emerald',
          spotlight: true,
        },
        O7: {
          from: { x: 0.78, y: 0.43 },
          to: { x: 0.88, y: 0.65 },
          control: { x: 0.86, y: 0.52 },
          arrowColor: 'red',
          danger: true,
          spotlight: true,
        },
      },
      ballTrajectory: {
        from: { x: 0.78, y: 0.43 },
        to: { x: 0.88, y: 0.65 },
        color: 'white',
        loftZ: 0.004,
      },
      tacticalLines: [
        { from: { x: 0.84, y: 0.61 }, to: { x: 0.74, y: 0.63 }, color: 'emerald', width: 2.6 },
        { from: { x: 0.39, y: 0.68 }, to: { x: 0.74, y: 0.63 }, color: 'gold', dashed: true, width: 1.4 },
      ],
      cameraZoom: 1.08,
      cameraFocus: { x: 0.72, y: 0.57 },
      cameraFollowBall: true,
    }),
    scene({
      phaseLabelAr: 'القاعدة الذهبية · وحدة الخطوط',
      phaseLabelEn: 'Golden Rule · Move as One Unit',
      startSec: 34,
      endSec: 43,
      voiceAr:
        'القاعدة الذهبية: تقارب عند فقدان الكرة، تدرّج بين الخطوط عند البناء، وتغطية فورية عند خروج المدافع. هل تختار 2-2-2؟',
      voiceEn:
        'The golden rule: stay compact when possession is lost, stagger the lines in build-up, and cover immediately when a defender steps out. Would you choose 2-2-2?',
      screenAr: 'تقارب + تدرّج + تغطية',
      screenEn: 'COMPACT. STAGGER. COVER.',
      tone: 'gold',
      sfxCue: 'impact',
      moveId: 'mid_block_compact_shift',
      spotlightIds: ['LB', 'RB', 'LM', 'RM', 'CB', 'ST'],
      changes: {
        LB: { to: { x: 0.39, y: 0.68 }, arrowColor: 'gold' },
        RB: { to: { x: 0.61, y: 0.68 }, arrowColor: 'gold' },
        LM: { to: { x: 0.43, y: 0.49 }, arrowColor: 'emerald' },
        RM: { to: { x: 0.57, y: 0.49 }, arrowColor: 'emerald' },
        CB: { to: { x: 0.43, y: 0.30 }, arrowColor: 'gold' },
        ST: { to: { x: 0.57, y: 0.30 }, arrowColor: 'gold' },
      },
      tacticalLines: [
        { from: { x: 0.39, y: 0.68 }, to: { x: 0.61, y: 0.68 }, color: 'gold', width: 2.0 },
        { from: { x: 0.43, y: 0.49 }, to: { x: 0.57, y: 0.49 }, color: 'emerald', width: 2.0 },
        { from: { x: 0.43, y: 0.30 }, to: { x: 0.57, y: 0.30 }, color: 'gold', width: 2.0 },
      ],
      cameraZoom: 0.98,
      cameraFocus: { x: 0.50, y: 0.51 },
    }),
  ],
};
